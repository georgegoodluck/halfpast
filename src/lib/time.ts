import { DateTime } from "luxon";
import type { LocalDate } from "./calendar";

export * from "./calendar";

export const MINUTE = 60_000;

export function isTimezone(zone: string) {
  return zone.length > 0 && DateTime.local({ zone }).isValid;
}

export function localDate(instant: Date | number, zone: string): LocalDate {
  return DateTime.fromMillis(+instant, { zone }).toFormat("yyyy-MM-dd");
}

/** The instant at which the clock on the wall shows this many minutes after midnight. */
export function atMinute(date: LocalDate, minute: number, zone: string): number {
  const day = DateTime.fromISO(date, { zone });
  // Setting the clock, not adding minutes: adding would be an hour out when the clocks change.
  return minute === 1440
    ? day.plus({ days: 1 }).startOf("day").toMillis()
    : day.set({ hour: Math.floor(minute / 60), minute: minute % 60 }).toMillis();
}

export function dayBounds(date: LocalDate, zone: string) {
  return { start: atMinute(date, 0, zone), end: atMinute(date, 1440, zone) };
}
