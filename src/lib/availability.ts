import { and, asc, eq, gt, inArray, lt, ne } from "drizzle-orm";
import type { Db, Tx } from "@/db/client";
import {
  type Booking,
  type Business,
  bookings,
  staff,
  staffServices,
  timeOff,
  workingHours,
} from "@/db/schema";
import { findSlots, type Interval } from "./slots";
import { addDays, dayBounds, eachDate, type LocalDate, localDate, MINUTE } from "./time";

export type OpenSlot = { start: number; staffIds: string[] };
export type Availability = Record<LocalDate, OpenSlot[]>;

export type AvailabilityQuery = {
  business: Business;
  service: { id: string; durationMin: number; bufferMin: number };
  /** Leave out for "anyone". */
  staffId?: string;
  from: LocalDate;
  to: LocalDate;
  now?: Date;
  /** Owners can book at short notice and far ahead. Customers follow the business's rules. */
  asOwner?: boolean;
  /** When moving a booking, its own old time should not block the new one. */
  moving?: Pick<Booking, "id">;
};

export async function getAvailability(db: Db | Tx, query: AvailabilityQuery) {
  const { business, service, now = new Date(), asOwner = false } = query;
  const { timezone } = business;

  const today = localDate(now, timezone);
  const lastDay = addDays(today, asOwner ? 365 : business.maxDaysAhead);
  const from = query.from < today ? today : query.from;
  const to = query.to > lastDay ? lastDay : query.to;
  if (from > to) return {};

  const people = await db
    .select({ id: staff.id })
    .from(staff)
    .innerJoin(staffServices, eq(staffServices.staffId, staff.id))
    .where(
      and(
        eq(staff.businessId, business.id),
        eq(staff.active, true),
        eq(staffServices.serviceId, service.id),
        query.staffId ? eq(staff.id, query.staffId) : undefined,
      ),
    )
    .orderBy(asc(staff.createdAt), asc(staff.id));
  if (people.length === 0) return {};

  const ids = people.map((person) => person.id);
  const rangeStart = new Date(dayBounds(from, timezone).start);
  // A late appointment's buffer can reach past midnight, so look a little further.
  const rangeEnd = new Date(dayBounds(to, timezone).end + service.bufferMin * MINUTE);

  const hours = await db.select().from(workingHours).where(inArray(workingHours.staffId, ids));
  const booked = await db
    .select({ staffId: bookings.staffId, start: bookings.startsAt, end: bookings.blockedUntil })
    .from(bookings)
    .where(
      and(
        inArray(bookings.staffId, ids),
        ne(bookings.status, "cancelled"),
        lt(bookings.startsAt, rangeEnd),
        gt(bookings.blockedUntil, rangeStart),
        query.moving ? ne(bookings.id, query.moving.id) : undefined,
      ),
    );
  const away = await db
    .select({ staffId: timeOff.staffId, start: timeOff.startsAt, end: timeOff.endsAt })
    .from(timeOff)
    .where(
      and(
        inArray(timeOff.staffId, ids),
        lt(timeOff.startsAt, rangeEnd),
        gt(timeOff.endsAt, rangeStart),
      ),
    );

  const busyByStaff = new Map<string, Interval[]>(ids.map((id) => [id, []]));
  for (const row of [...booked, ...away]) {
    busyByStaff.get(row.staffId)?.push({ start: +row.start, end: +row.end });
  }

  const earliest = +now + (asOwner ? 0 : business.minNoticeMin * MINUTE);
  const result: Availability = {};
  for (const date of eachDate(from, to)) {
    const byStart = new Map<number, string[]>();
    for (const staffId of ids) {
      const starts = findSlots({
        date,
        timezone,
        hours: hours.filter((row) => row.staffId === staffId),
        busy: busyByStaff.get(staffId) ?? [],
        durationMin: service.durationMin,
        bufferMin: service.bufferMin,
        stepMin: business.slotStepMin,
        earliest,
      });
      for (const start of starts) byStart.set(start, [...(byStart.get(start) ?? []), staffId]);
    }
    if (byStart.size > 0) {
      result[date] = [...byStart]
        .sort(([a], [b]) => a - b)
        .map(([start, staffIds]) => ({ start, staffIds }));
    }
  }
  return result;
}
