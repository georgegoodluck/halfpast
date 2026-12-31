import { and, asc, eq, inArray, lte } from "drizzle-orm";
import type { Db, Tx } from "@/db/client";
import {
  type Booking,
  type Business,
  bookings,
  businesses,
  type Message,
  messages,
  staff,
} from "@/db/schema";
import { formatDayTime, formatMoney } from "./format";
import { appUrl, managePath } from "./manage-link";
import { MINUTE } from "./time";

type ImmediateKind = Exclude<Message["kind"], "reminder">;
export type Email = { id: string; to: string; subject: string; body: string };
export type Transport = { live: boolean; send: (email: Email) => Promise<void> };

/** Queues the message for this change, plus a reminder if there is still time for one. */
export async function queueMessages(
  tx: Tx,
  business: Business,
  booking: Booking,
  kind: ImmediateKind,
  now = new Date(),
) {
  if (!booking.customerEmail) return;
  const rows: (typeof messages.$inferInsert)[] = [{ bookingId: booking.id, kind, sendAt: now }];
  const remindAt = new Date(+booking.startsAt - business.reminderLeadMin * MINUTE);
  if (booking.status === "confirmed" && remindAt > now) {
    rows.push({ bookingId: booking.id, kind: "reminder", sendAt: remindAt });
  }
  await tx.insert(messages).values(rows);
}

/** Withdraws whatever has not gone out yet, so nobody is reminded of a time that has moved. */
export async function replaceMessages(
  tx: Tx,
  business: Business,
  booking: Booking,
  kind: ImmediateKind,
  now = new Date(),
) {
  await tx
    .update(messages)
    .set({ status: "skipped" })
    .where(and(eq(messages.bookingId, booking.id), eq(messages.status, "pending")));
  await queueMessages(tx, business, booking, kind, now);
}

export function writeEmail(
  kind: Message["kind"],
  { booking, business, staffName }: { booking: Booking; business: Business; staffName: string },
) {
  const when = formatDayTime(booking.startsAt, business.timezone);
  const headline = {
    confirmation: { subject: `Booked: ${when}`, intro: "Your appointment is booked." },
    reminder: { subject: `Reminder: ${when}`, intro: "Your appointment is coming up." },
    rescheduled: { subject: `New time: ${when}`, intro: "Your appointment has moved." },
    cancelled: { subject: `Cancelled: ${when}`, intro: "Your appointment has been cancelled." },
  }[kind];

  const lines = [
    `Hello ${booking.customerName},`,
    "",
    headline.intro,
    "",
    `${booking.serviceName} with ${staffName}`,
    `${when} (${business.timezone.replaceAll("_", " ")} time)`,
  ];
  if (kind !== "cancelled") {
    lines.push(formatMoney(booking.priceMinor, business.currency));
    if (business.address) lines.push(business.address);
    lines.push("", "Change or cancel:", appUrl(managePath(booking.id)));
  } else {
    lines.push("", "Book another time:", appUrl(`/b/${business.slug}`));
  }
  lines.push("", business.name);
  if (business.phone) lines.push(business.phone);
  return { subject: `${headline.subject} at ${business.name}`, body: lines.join("\n") };
}

export function getTransport(): Transport {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return { live: false, send: async () => {} };
  return {
    live: true,
    async send(email) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          // If we crash after sending but before recording it, the retry is not a second email.
          "Idempotency-Key": email.id,
        },
        body: JSON.stringify({ from, to: email.to, subject: email.subject, text: email.body }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`Resend answered ${response.status}`);
    },
  };
}

const LEASE = 10 * MINUTE;
const MAX_ATTEMPTS = 5;

/**
 * Sends everything that is due. Safe to run many times at once: each worker claims its own rows, and
 * a claim runs out after ten minutes, so messages held by a crashed worker are picked up again.
 */
export async function dispatchMessages(
  db: Db,
  { transport = getTransport(), now = () => new Date(), limit = 200, bookingId = "" } = {},
) {
  const totals = { sent: 0, skipped: 0, failed: 0 };

  for (let handled = 0; handled < limit; ) {
    const claimed = await claim(db, now(), Math.min(20, limit - handled), bookingId);
    if (claimed.length === 0) break;
    handled += claimed.length;

    const details = await db
      .select({ booking: bookings, business: businesses, staffName: staff.name })
      .from(bookings)
      .innerJoin(businesses, eq(businesses.id, bookings.businessId))
      .innerJoin(staff, eq(staff.id, bookings.staffId))
      .where(
        inArray(
          bookings.id,
          claimed.map((message) => message.bookingId),
        ),
      );
    const byBooking = new Map(details.map((row) => [row.booking.id, row]));

    await Promise.all(
      claimed.map(async (message) => {
        const row = byBooking.get(message.bookingId);
        if (!row) return;
        const outcome = await deliver(message, row, transport, now());
        totals[outcome.status === "pending" ? "failed" : outcome.status]++;
        await db
          .update(messages)
          .set(outcome)
          .where(and(eq(messages.id, message.id), eq(messages.status, "pending")));
      }),
    );
  }
  return totals;
}

function claim(db: Db, now: Date, size: number, bookingId: string) {
  return db.transaction(async (tx) => {
    const due = await tx
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.status, "pending"),
          lte(messages.sendAt, now),
          bookingId ? eq(messages.bookingId, bookingId) : undefined,
        ),
      )
      .orderBy(asc(messages.sendAt))
      .limit(size)
      .for("update", { skipLocked: true });
    if (due.length === 0) return [];
    await tx
      .update(messages)
      .set({ sendAt: new Date(+now + LEASE) })
      .where(
        inArray(
          messages.id,
          due.map((message) => message.id),
        ),
      );
    return due;
  });
}

async function deliver(
  message: Message,
  row: { booking: Booking; business: Business; staffName: string },
  transport: Transport,
  now: Date,
): Promise<Partial<Message> & { status: Message["status"] }> {
  const { booking, business } = row;
  // Checked at the last moment: a reminder is worse than useless once the visit is off or over.
  const stale = booking.status !== "confirmed" || booking.startsAt <= now;
  if (message.kind === "reminder" && stale) return { status: "skipped" };

  const { subject, body } = writeEmail(message.kind, row);
  const recipient = booking.customerEmail;
  const testMode = !transport.live || business.demoExpiresAt !== null;
  const attempts = message.attempts + 1;
  try {
    if (!testMode) {
      await transport.send({ id: message.id, to: recipient, subject, body });
    }
    return { status: "sent", attempts, recipient, subject, body, testMode, sentAt: now };
  } catch (error) {
    const lastError = error instanceof Error ? error.message : "Unknown error";
    if (attempts >= MAX_ATTEMPTS) return { status: "failed", attempts, lastError };
    // 1, 4, 16, then 64 minutes.
    const sendAt = new Date(+now + 4 ** (attempts - 1) * MINUTE);
    return { status: "pending", attempts, lastError, sendAt };
  }
}
