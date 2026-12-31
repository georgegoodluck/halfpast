import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { bookings, messages } from "@/db/schema";
import { cancelBooking, createBooking, rescheduleBooking } from "@/lib/booking";
import { dispatchMessages, type Email, type Transport } from "@/lib/messages";
import { allowHit } from "@/lib/rate-limit";
import { at, db, makeBusiness, NOW, pool, request } from "../helpers";

beforeEach(() => db.delete(messages));
afterAll(() => pool.end());

function recorder(fail = false) {
  const sent: Email[] = [];
  const transport: Transport = {
    live: true,
    send: async (email) => {
      if (fail) throw new Error("Mail server is down");
      sent.push(email);
    },
  };
  return { sent, transport };
}

async function setup(overrides = {}, time = at("12:00", "2027-01-14")) {
  const made = await makeBusiness(overrides);
  const result = await createBooking(db, request(made.business, made.service.id, time));
  if (!result.ok) throw new Error(result.reason);
  return { ...made, booking: result.value };
}

const queue = (bookingId: string) =>
  db.select().from(messages).where(eq(messages.bookingId, bookingId)).orderBy(asc(messages.sendAt));

const run = (transport: Transport, when: Date) =>
  dispatchMessages(db, { transport, now: () => when });

describe("reminders", () => {
  test("the confirmation goes now and the reminder a day before", async () => {
    await setup();
    const { sent, transport } = recorder();
    await run(transport, NOW);
    expect(sent.map((email) => email.subject)).toEqual([
      "Booked: Thursday 14 January at 12:00 at Test Studio",
    ]);
    await run(transport, at("11:59", "2027-01-13"));
    expect(sent).toHaveLength(1);
    await run(transport, at("12:00", "2027-01-13"));
    expect(sent[1]?.subject).toContain("Reminder");
    expect(sent[1]?.body).toContain("https://halfpast.test/manage/");
  });

  test("many workers at once send each message once", async () => {
    await Promise.all(Array.from({ length: 12 }, () => setup()));
    const { sent, transport } = recorder();
    await Promise.all(Array.from({ length: 8 }, () => run(transport, NOW)));
    expect(sent).toHaveLength(12);
    expect(new Set(sent.map((email) => email.id)).size).toBe(12);
  });

  test("no reminder when the booking is made inside the reminder window", async () => {
    const { booking } = await setup({}, at("10:00"));
    // 10:00 tomorrow is 26 hours away, so shorten the gap by booking the same day instead.
    expect(await queue(booking.id)).toHaveLength(2);
    const sameDay = await setup({}, at("12:00", "2027-01-11"));
    expect((await queue(sameDay.booking.id)).map((row) => row.kind)).toEqual(["confirmation"]);
  });

  test("moving a booking moves its reminder", async () => {
    const { business, booking } = await setup();
    await rescheduleBooking(db, {
      business,
      bookingId: booking.id,
      startsAt: at("09:00", "2027-01-15"),
      now: NOW,
    });
    const pending = (await queue(booking.id)).filter((row) => row.status === "pending");
    expect(pending.map((row) => [row.kind, row.sendAt])).toEqual([
      ["rescheduled", NOW],
      ["reminder", at("09:00", "2027-01-14")],
    ]);
  });

  test("a cancelled booking sends no reminder", async () => {
    const { business, booking } = await setup();
    await cancelBooking(db, { business, bookingId: booking.id, now: NOW });
    const { sent, transport } = recorder();
    await run(transport, at("12:00", "2027-01-13"));
    expect(sent.map((email) => email.subject.split(":")[0])).toEqual(["Cancelled"]);
  });

  test("a reminder that is badly late is dropped, not sent after the visit", async () => {
    const { booking } = await setup();
    const { sent, transport } = recorder();
    await run(transport, at("13:00", "2027-01-14"));
    expect(sent.map((email) => email.subject.split(":")[0])).toEqual(["Booked"]);
    expect((await queue(booking.id)).map((row) => row.status).sort()).toEqual(["sent", "skipped"]);
  });
});

describe("failures", () => {
  test("a failing message waits longer each time, then gives up", async () => {
    const { booking } = await setup({}, at("12:00", "2027-01-11"));
    const { transport } = recorder(true);
    let when = NOW;
    const waits: number[] = [];
    for (let attempt = 1; attempt <= 5; attempt++) {
      await run(transport, when);
      const [row] = await queue(booking.id);
      expect(row?.attempts).toBe(attempt);
      if (row?.status === "pending") waits.push((+row.sendAt - +when) / 60_000);
      when = row!.sendAt;
    }
    expect(waits).toEqual([1, 4, 16, 64]);
    const [row] = await queue(booking.id);
    expect(row).toMatchObject({ status: "failed", lastError: "Mail server is down" });
  });

  test("a message held by a crashed worker is picked up again", async () => {
    await setup({}, at("12:00", "2027-01-11"));
    // Claims the message, then never finishes.
    const stuck: Transport = { live: true, send: () => new Promise(() => {}) };
    void run(stuck, NOW);
    await expect
      .poll(async () => (await db.select().from(messages))[0]?.sendAt)
      .toEqual(new Date(+NOW + 600_000));
    const { sent, transport } = recorder();
    await run(transport, new Date(+NOW + 599_000));
    expect(sent).toHaveLength(0);
    await run(transport, new Date(+NOW + 600_000));
    expect(sent).toHaveLength(1);
  });
});

test("demo businesses never send, but show what they would have sent", async () => {
  const { booking } = await setup({ demoExpiresAt: at("12:00", "2027-02-01") });
  const { sent, transport } = recorder();
  await run(transport, NOW);
  expect(sent).toHaveLength(0);
  const [first] = await queue(booking.id);
  expect(first).toMatchObject({ status: "sent", testMode: true, recipient: "ada@example.test" });
});

test("no email address, no messages", async () => {
  const { business, service } = await makeBusiness();
  await createBooking(
    db,
    request(business, service.id, at("10:00"), {
      customer: { name: "Walk-in", email: "", phone: "", note: "" },
    }),
  );
  expect(await db.select().from(messages)).toHaveLength(0);
  expect(await db.select().from(bookings).where(eq(bookings.businessId, business.id))).toHaveLength(
    1,
  );
});

test("rate limits count exactly under concurrency and reset", async () => {
  const key = `test:${Math.random()}`;
  const hits = await Promise.all(Array.from({ length: 10 }, () => allowHit(db, key, 4, 60)));
  expect(hits.filter(Boolean)).toHaveLength(4);
  const short = `${key}:short`;
  expect(await allowHit(db, short, 1, 0.05)).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(await allowHit(db, short, 1, 0.05)).toBe(true);
});
