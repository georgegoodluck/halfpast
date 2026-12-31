import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { afterAll, describe, expect, test } from "vitest";
import { bookings, services, timeOff } from "@/db/schema";
import { getAvailability } from "@/lib/availability";
import {
  type BookingRequest,
  cancelBooking,
  createBooking,
  markNoShow,
  rescheduleBooking,
} from "@/lib/booking";
import { at, db, makeBusiness, NOW, pool, request, TUESDAY } from "../helpers";

afterAll(() => pool.end());

async function book(input: BookingRequest) {
  const result = await createBooking(db, input);
  if (!result.ok) throw new Error(`Booking failed: ${result.reason}`);
  return result.value;
}

const active = (businessId: string) =>
  db
    .select()
    .from(bookings)
    .where(and(eq(bookings.businessId, businessId), ne(bookings.status, "cancelled")));

describe("double bookings", () => {
  test("fifty people racing for one time: one gets it", async () => {
    const { business, service, team } = await makeBusiness();
    const results = await Promise.all(
      Array.from({ length: 50 }, () =>
        createBooking(db, request(business, service.id, at("10:00"), { staffId: team[0]!.id })),
      ),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.reason === "taken")).toHaveLength(49);
    expect(await active(business.id)).toHaveLength(1);
  });

  test("racing for times that partly overlap never leaves an overlap", async () => {
    const { business, service } = await makeBusiness({ durationMin: 60, slotStepMin: 15 });
    const times = ["10:00", "10:15", "10:30", "10:45", "11:00", "11:15", "11:30"];
    await Promise.all(
      [...times, ...times, ...times].map((time) =>
        createBooking(db, request(business, service.id, at(time))),
      ),
    );
    const rows = (await active(business.id)).sort((a, b) => +a.startsAt - +b.startsAt);
    expect(rows.length).toBeGreaterThan(0);
    rows.slice(1).forEach((row, i) => {
      expect(+row.startsAt).toBeGreaterThanOrEqual(+rows[i]!.blockedUntil);
    });
  });

  test("the database refuses an overlap even when the app is bypassed", async () => {
    const { business, service } = await makeBusiness();
    const first = await book(request(business, service.id, at("10:00")));
    const { id: _, ...copy } = first;
    await expect(
      db.insert(bookings).values({ ...copy, idempotencyKey: randomUUID() }),
    ).rejects.toMatchObject({ cause: { constraint: "no_double_booking" } });
  });

  test("a double click makes one booking", async () => {
    const { business, service } = await makeBusiness();
    const form = request(business, service.id, at("10:00"));
    const results = await Promise.all([1, 2, 3, 4].map(() => createBooking(db, form)));
    const ids = results.map((result) => (result.ok ? result.value.id : null));
    expect(new Set(ids).size).toBe(1);
    expect(ids[0]).not.toBeNull();
  });
});

describe("anyone available", () => {
  test("fills every person before turning anybody away", async () => {
    const { business, service } = await makeBusiness({ people: 3 });
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        createBooking(db, request(business, service.id, at("10:00"))),
      ),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(3);
    const rows = await active(business.id);
    expect(new Set(rows.map((row) => row.staffId)).size).toBe(3);
  });

  test("prefers whoever is least busy that day", async () => {
    const { business, service, team } = await makeBusiness({ people: 2 });
    await book(request(business, service.id, at("09:00"), { staffId: team[0]!.id }));
    const next = await book(request(business, service.id, at("12:00")));
    expect(next.staffId).toBe(team[1]!.id);
  });
});

describe("what customers may book", () => {
  test("times outside hours, off the grid, too soon or too far ahead are refused", async () => {
    const { business, service } = await makeBusiness({ maxDaysAhead: 7 });
    const refused = [
      at("08:30"),
      at("17:00"),
      at("10:10"),
      at("08:30", "2027-01-11"),
      at("09:00", "2027-01-11"), // Inside the one hour of notice would be 08:59, 09:00 is fine
      at("10:00", "2027-01-19"),
    ];
    const outcomes = [];
    for (const time of refused) {
      outcomes.push((await createBooking(db, request(business, service.id, time))).ok);
    }
    expect(outcomes).toEqual([false, false, false, false, true, false]);
  });

  test("time off is not offered", async () => {
    const { business, service, team } = await makeBusiness();
    await db
      .insert(timeOff)
      .values({ staffId: team[0]!.id, startsAt: at("09:00"), endsAt: at("16:00") });
    const open = await getAvailability(db, {
      business,
      service,
      from: TUESDAY,
      to: TUESDAY,
      now: NOW,
    });
    expect(open[TUESDAY]?.map((slot) => slot.start)).toEqual([+at("16:00"), +at("16:30")]);
  });

  test("another business's service or staff cannot be booked", async () => {
    const mine = await makeBusiness();
    const theirs = await makeBusiness();
    const service = await createBooking(db, request(mine.business, theirs.service.id, at("10:00")));
    const person = await createBooking(
      db,
      request(mine.business, mine.service.id, at("10:00"), { staffId: theirs.team[0]!.id }),
    );
    expect(service).toEqual({ ok: false, reason: "not_found" });
    expect(person).toEqual({ ok: false, reason: "taken" });
  });
});

describe("changes", () => {
  test("cancelling frees the time", async () => {
    const { business, service } = await makeBusiness();
    const first = await book(request(business, service.id, at("10:00")));
    await cancelBooking(db, { business, bookingId: first.id, now: NOW });
    await book(request(business, service.id, at("10:00")));
    const again = await cancelBooking(db, { business, bookingId: first.id, now: NOW });
    expect(again).toEqual({ ok: false, reason: "closed" });
  });

  test("a booking can move to a time that overlaps its own old one", async () => {
    const { business, service } = await makeBusiness({ durationMin: 60, slotStepMin: 15 });
    const first = await book(request(business, service.id, at("10:00")));
    const moved = await rescheduleBooking(db, {
      business,
      bookingId: first.id,
      startsAt: at("10:30"),
      now: NOW,
    });
    expect(moved.ok && moved.value.startsAt).toEqual(at("10:30"));
    expect(moved.ok && moved.value.blockedUntil).toEqual(at("11:30"));
  });

  test("a booking cannot move onto somebody else, and keeps its time", async () => {
    const { business, service } = await makeBusiness();
    await book(request(business, service.id, at("11:00")));
    const mine = await book(request(business, service.id, at("10:00")));
    const moved = await rescheduleBooking(db, {
      business,
      bookingId: mine.id,
      startsAt: at("11:00"),
      now: NOW,
    });
    expect(moved).toEqual({ ok: false, reason: "taken" });
    const [row] = await db.select().from(bookings).where(eq(bookings.id, mine.id));
    expect(row?.startsAt).toEqual(at("10:00"));
  });

  test("moving keeps the length that was booked, even after the service changes", async () => {
    const { business, service } = await makeBusiness();
    const mine = await book(request(business, service.id, at("10:00")));
    await db.update(services).set({ durationMin: 90 }).where(eq(services.id, service.id));
    const moved = await rescheduleBooking(db, {
      business,
      bookingId: mine.id,
      startsAt: at("12:00"),
      now: NOW,
    });
    expect(moved.ok && moved.value.endsAt).toEqual(at("12:30"));
  });

  test("customers are held to the cut-off, owners are not", async () => {
    const { business, service } = await makeBusiness();
    const mine = await book(request(business, service.id, at("10:00")));
    const change = { business, bookingId: mine.id, now: at("09:00") };
    expect(await cancelBooking(db, change)).toEqual({ ok: false, reason: "too_late" });
    expect((await cancelBooking(db, { ...change, asOwner: true })).ok).toBe(true);
  });

  test("a no-show can be marked only once the visit has started", async () => {
    const { business, service } = await makeBusiness();
    const mine = await book(request(business, service.id, at("10:00")));
    const change = { business, bookingId: mine.id };
    expect((await markNoShow(db, { ...change, now: at("09:59") })).ok).toBe(false);
    expect((await markNoShow(db, { ...change, now: at("10:05") })).ok).toBe(true);
  });

  test("one business cannot touch another's booking", async () => {
    const mine = await makeBusiness();
    const theirs = await makeBusiness();
    const booking = await book(request(theirs.business, theirs.service.id, at("10:00")));
    const change = { business: mine.business, bookingId: booking.id, asOwner: true, now: NOW };
    expect(await cancelBooking(db, change)).toEqual({ ok: false, reason: "not_found" });
  });
});
