import { and, count, eq, gte, lt, ne } from "drizzle-orm";
import type { Db, Tx } from "@/db/client";
import { type Booking, type Business, bookings, services, staff } from "@/db/schema";
import { type AvailabilityQuery, getAvailability } from "./availability";
import { queueMessages, replaceMessages } from "./messages";
import { dayBounds, localDate, MINUTE } from "./time";

export type Failure = "taken" | "not_found" | "too_late" | "closed";
export type Result<T> = { ok: true; value: T } | { ok: false; reason: Failure };

const fail = (reason: Failure) => ({ ok: false, reason }) as const;

export type BookingRequest = {
  business: Business;
  serviceId: string;
  /** Leave out for "anyone available". */
  staffId?: string;
  startsAt: Date;
  customer: { name: string; email: string; phone: string; note: string };
  idempotencyKey: string;
  asOwner?: boolean;
  now?: Date;
};

type PgError = { code?: string; constraint?: string };

/** Drizzle wraps driver errors, so the Postgres one can be a level down. */
function pgError(error: unknown): PgError {
  const outer = error as PgError & { cause?: PgError };
  return outer?.cause?.code ? outer.cause : (outer ?? {});
}

/**
 * Runs work that writes to the diary. The exclusion constraint has the last word: whatever the code
 * above it missed, an overlapping appointment lands here as "taken".
 */
async function guardDiary<T>(work: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await work();
  } catch (error) {
    const { code, constraint } = pgError(error);
    if (code === "23P01" && constraint === "no_double_booking") return fail("taken");
    throw error;
  }
}

/**
 * Takes one person's diary for the length of a transaction. The constraint alone would be correct,
 * but racing inserts of overlapping times deadlock, and Postgres needs a second to notice each time.
 * Queueing on this row takes milliseconds instead. Changes to hours and time off take it too, so
 * they cannot slip in between the check and the insert.
 */
export async function lockDiary(tx: Tx, staffId: string) {
  await tx.select({ id: staff.id }).from(staff).where(eq(staff.id, staffId)).for("no key update");
}

async function isOpen(tx: Tx, startsAt: Date, query: Omit<AvailabilityQuery, "from" | "to">) {
  const date = localDate(startsAt, query.business.timezone);
  const open = await getAvailability(tx, { ...query, from: date, to: date });
  return open[date]?.some((slot) => slot.start === +startsAt) ?? false;
}

async function findByKey(db: Db, businessId: string, key: string) {
  const [existing] = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.businessId, businessId), eq(bookings.idempotencyKey, key)));
  return existing;
}

/** People free at this time, the least busy that day first, so work is shared out evenly. */
async function candidates(db: Db, request: BookingRequest, service: AvailabilityQuery["service"]) {
  if (request.staffId) return [request.staffId];
  const { business, startsAt } = request;
  const date = localDate(startsAt, business.timezone);
  const open = await getAvailability(db, { ...request, service, from: date, to: date });
  const free = open[date]?.find((slot) => slot.start === +startsAt)?.staffIds ?? [];
  if (free.length < 2) return free;

  const day = dayBounds(date, business.timezone);
  const loads = await db
    .select({ staffId: bookings.staffId, total: count() })
    .from(bookings)
    .where(
      and(
        eq(bookings.businessId, business.id),
        ne(bookings.status, "cancelled"),
        gte(bookings.startsAt, new Date(day.start)),
        lt(bookings.startsAt, new Date(day.end)),
      ),
    )
    .groupBy(bookings.staffId);
  const load = new Map(loads.map((row) => [row.staffId, row.total]));
  return free.toSorted((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0));
}

export async function createBooking(db: Db, request: BookingRequest): Promise<Result<Booking>> {
  const { business, startsAt, customer, idempotencyKey } = request;

  const repeat = await findByKey(db, business.id, idempotencyKey);
  if (repeat) return { ok: true, value: repeat };

  const [service] = await db
    .select()
    .from(services)
    .where(
      and(
        eq(services.id, request.serviceId),
        eq(services.businessId, business.id),
        eq(services.active, true),
      ),
    );
  if (!service) return fail("not_found");

  for (const staffId of await candidates(db, request, service)) {
    const result = await guardDiary(() =>
      db.transaction(async (tx): Promise<Result<Booking>> => {
        await lockDiary(tx, staffId);
        // Never trust the time sent by the browser: check it against the diary again.
        if (!(await isOpen(tx, startsAt, { ...request, service, staffId }))) return fail("taken");

        const endsAt = new Date(+startsAt + service.durationMin * MINUTE);
        const [booking] = await tx
          .insert(bookings)
          .values({
            businessId: business.id,
            staffId,
            serviceId: service.id,
            serviceName: service.name,
            priceMinor: service.priceMinor,
            startsAt,
            endsAt,
            blockedUntil: new Date(+endsAt + service.bufferMin * MINUTE),
            customerName: customer.name,
            customerEmail: customer.email,
            customerPhone: customer.phone,
            note: customer.note,
            idempotencyKey,
          })
          .onConflictDoNothing({ target: [bookings.businessId, bookings.idempotencyKey] })
          .returning();
        if (!booking) return fail("taken");
        await queueMessages(tx, business, booking, "confirmation", request.now);
        return { ok: true, value: booking };
      }),
    );
    if (result.ok) return result;
  }

  // The same form sent twice at once: the other copy won, and that is this customer's booking.
  const twin = await findByKey(db, business.id, idempotencyKey);
  return twin ? { ok: true, value: twin } : fail("taken");
}

type Change = { business: Business; bookingId: string; asOwner?: boolean; now?: Date };

async function loadForChange(tx: Tx, change: Change): Promise<Result<Booking>> {
  const { business, bookingId, asOwner, now = new Date() } = change;
  const [booking] = await tx
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, bookingId), eq(bookings.businessId, business.id)))
    .for("update");
  if (!booking) return fail("not_found");
  if (booking.status !== "confirmed") return fail("closed");
  if (!asOwner && !canCustomerChange(business, booking, now)) return fail("too_late");
  return { ok: true, value: booking };
}

export function canCustomerChange(business: Business, booking: Booking, now = new Date()) {
  return (
    booking.status === "confirmed" &&
    +booking.startsAt - +now >= business.changeCutoffMin * MINUTE &&
    +booking.startsAt > +now
  );
}

export function rescheduleBooking(
  db: Db,
  change: Change & { startsAt: Date },
): Promise<Result<Booking>> {
  const { business, startsAt } = change;
  return guardDiary(() =>
    db.transaction(async (tx) => {
      const found = await loadForChange(tx, change);
      if (!found.ok) return found;
      const booking = found.value;
      if (+booking.startsAt === +startsAt) return found;

      await lockDiary(tx, booking.staffId);
      const service = bookedLength(booking);
      const open = await isOpen(tx, startsAt, {
        ...change,
        service,
        staffId: booking.staffId,
        moving: booking,
      });
      if (!open) return fail("taken");

      const endsAt = new Date(+startsAt + service.durationMin * MINUTE);
      const [moved] = await tx
        .update(bookings)
        .set({ startsAt, endsAt, blockedUntil: new Date(+endsAt + service.bufferMin * MINUTE) })
        .where(eq(bookings.id, booking.id))
        .returning();
      if (!moved) return fail("not_found");
      await replaceMessages(tx, business, moved, "rescheduled", change.now);
      return { ok: true, value: moved };
    }),
  );
}

/** What the customer was promised, even if the service has been edited since. */
export function bookedLength(booking: Booking) {
  return {
    id: booking.serviceId,
    durationMin: (+booking.endsAt - +booking.startsAt) / MINUTE,
    bufferMin: (+booking.blockedUntil - +booking.endsAt) / MINUTE,
  };
}

export function cancelBooking(db: Db, change: Change): Promise<Result<Booking>> {
  return db.transaction(async (tx) => {
    const found = await loadForChange(tx, change);
    if (!found.ok) return found;
    const [cancelled] = await tx
      .update(bookings)
      .set({ status: "cancelled" })
      .where(eq(bookings.id, change.bookingId))
      .returning();
    if (!cancelled) return fail("not_found");
    await replaceMessages(tx, change.business, cancelled, "cancelled", change.now);
    return { ok: true, value: cancelled };
  });
}

/** Only once the appointment has started. The time stays blocked, since it was not free. */
export function markNoShow(db: Db, change: Omit<Change, "asOwner">): Promise<Result<Booking>> {
  return db.transaction(async (tx) => {
    const found = await loadForChange(tx, { ...change, asOwner: true });
    if (!found.ok) return found;
    if (+found.value.startsAt > +(change.now ?? new Date())) return fail("closed");
    const [updated] = await tx
      .update(bookings)
      .set({ status: "no_show" })
      .where(eq(bookings.id, change.bookingId))
      .returning();
    return updated ? { ok: true, value: updated } : fail("not_found");
  });
}
