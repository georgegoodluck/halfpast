import { DateTime } from "luxon";

/** A calendar day in the business's own time zone, as YYYY-MM-DD. */
export type LocalDate = string;

export const MINUTE = 60_000;

export function isTimezone(zone: string) {
  return zone.length > 0 && DateTime.local({ zone }).isValid;
}

export function isLocalDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && DateTime.fromISO(value, { zone: "utc" }).isValid;
}

export function localDate(instant: Date | number, zone: string): LocalDate {
  return DateTime.fromMillis(+instant, { zone }).toFormat("yyyy-MM-dd");
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return DateTime.fromISO(date, { zone: "utc" }).plus({ days }).toFormat("yyyy-MM-dd");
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

export function weekdayOf(date: LocalDate): number {
  return DateTime.fromISO(date, { zone: "utc" }).weekday;
}

export function eachDate(from: LocalDate, to: LocalDate): LocalDate[] {
  const dates: LocalDate[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  return dates;
}
