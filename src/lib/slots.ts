import { atMinute, type LocalDate, MINUTE, weekdayOf } from "./time";

export type Interval = { start: number; end: number };
export type WeeklyHours = { weekday: number; startMin: number; endMin: number };

export type SlotQuery = {
  date: LocalDate;
  timezone: string;
  hours: WeeklyHours[];
  /** Existing appointments (with their buffers) and time off, in any order. */
  busy: Interval[];
  durationMin: number;
  bufferMin: number;
  stepMin: number;
  /** No slot may start before this. */
  earliest: number;
};

/**
 * Start times one person can offer on one day. Pure, so every rule is tested without a database.
 *
 * The appointment has to finish inside working hours. The buffer may run past closing, but it must
 * not run into the next appointment.
 */
export function findSlots(query: SlotQuery): number[] {
  const { date, timezone, busy, durationMin, bufferMin, stepMin, earliest } = query;
  const weekday = weekdayOf(date);
  const starts = new Set<number>();

  for (const shift of query.hours) {
    if (shift.weekday !== weekday) continue;
    const open = atMinute(date, shift.startMin, timezone);
    const close = atMinute(date, shift.endMin, timezone);

    for (let start = open; start + durationMin * MINUTE <= close; start += stepMin * MINUTE) {
      if (start < earliest) continue;
      const blockedUntil = start + (durationMin + bufferMin) * MINUTE;
      if (busy.some((other) => start < other.end && other.start < blockedUntil)) continue;
      starts.add(start);
    }
  }
  return [...starts].sort((a, b) => a - b);
}
