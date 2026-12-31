import { and, asc, eq, gt, inArray, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { type Business, bookings, services, staff, timeOff, workingHours } from "@/db/schema";
import { atMinute, dayBounds, type LocalDate, MINUTE, weekdayOf } from "./time";

export function listServices(db: Db, businessId: string) {
  return db
    .select()
    .from(services)
    .where(eq(services.businessId, businessId))
    .orderBy(asc(services.createdAt), asc(services.id));
}

export function listStaff(db: Db, businessId: string) {
  return db
    .select()
    .from(staff)
    .where(eq(staff.businessId, businessId))
    .orderBy(asc(staff.createdAt), asc(staff.id));
}

/** Everything the day view draws, with positions in minutes from the top of the sheet. */
export async function getDay(db: Db, business: Business, date: LocalDate) {
  const { timezone } = business;
  const bounds = dayBounds(date, timezone);
  const [start, end] = [new Date(bounds.start), new Date(bounds.end)];

  const everyone = await listStaff(db, business.id);
  const ids = everyone.map((person) => person.id);
  const [booked, hours, away] = await Promise.all([
    db
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.businessId, business.id),
          inArray(bookings.status, ["confirmed", "no_show"]),
          lt(bookings.startsAt, end),
          gt(bookings.endsAt, start),
        ),
      )
      .orderBy(asc(bookings.startsAt)),
    db
      .select()
      .from(workingHours)
      .where(and(inArray(workingHours.staffId, ids), eq(workingHours.weekday, weekdayOf(date)))),
    db
      .select()
      .from(timeOff)
      .where(
        and(inArray(timeOff.staffId, ids), lt(timeOff.startsAt, end), gt(timeOff.endsAt, start)),
      ),
  ]);

  const shifts = hours.map((row) => ({
    staffId: row.staffId,
    start: atMinute(date, row.startMin, timezone),
    end: atMinute(date, row.endMin, timezone),
  }));
  const HOUR = 60 * MINUTE;
  const edges = [
    ...shifts.flatMap((shift) => [shift.start, shift.end]),
    ...booked.flatMap((booking) => [+booking.startsAt, +booking.endsAt]),
  ];
  if (edges.length === 0) edges.push(bounds.start + 9 * HOUR, bounds.start + 17 * HOUR);
  const from = Math.max(
    bounds.start,
    bounds.start + Math.floor((Math.min(...edges) - bounds.start) / HOUR) * HOUR,
  );
  const to = Math.min(
    bounds.end,
    bounds.start + Math.ceil((Math.max(...edges) - bounds.start) / HOUR) * HOUR,
  );

  const team = everyone.filter(
    (person) => person.active || booked.some((booking) => booking.staffId === person.id),
  );
  return { from, to, team, shifts, booked, away };
}
