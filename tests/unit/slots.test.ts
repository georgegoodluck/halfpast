import { describe, expect, test } from "vitest";
import { findSlots, type SlotQuery } from "@/lib/slots";

const base: SlotQuery = {
  date: "2027-01-12", // Tuesday
  timezone: "Europe/London",
  hours: [{ weekday: 2, startMin: 540, endMin: 720 }], // 09:00 to 12:00
  busy: [],
  durationMin: 60,
  bufferMin: 0,
  stepMin: 30,
  earliest: 0,
};
const utc = (time: string, date = base.date) => Date.parse(`${date}T${time}:00Z`);
const slots = (change: Partial<SlotQuery> = {}) =>
  findSlots({ ...base, ...change }).map((start) => new Date(start).toISOString().slice(11, 16));

describe("findSlots", () => {
  test("offers only starts that finish before closing", () => {
    expect(slots()).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
  });

  test("is empty on a day off", () => {
    expect(slots({ date: "2027-01-13" })).toEqual([]);
  });

  test("lets appointments touch but not overlap", () => {
    expect(slots({ busy: [{ start: utc("10:00"), end: utc("11:00") }] })).toEqual([
      "09:00",
      "11:00",
    ]);
  });

  test("keeps the buffer free before the next appointment", () => {
    const busy = [{ start: utc("10:00"), end: utc("10:30") }];
    expect(slots({ busy, bufferMin: 15 })).toEqual(["10:30", "11:00"]);
  });

  test("lets the last buffer run past closing", () => {
    expect(slots({ bufferMin: 30 }).at(-1)).toBe("11:00");
  });

  test("respects the earliest start", () => {
    expect(slots({ earliest: utc("10:01") })).toEqual(["10:30", "11:00"]);
  });

  test("handles a lunch break and overlapping shifts", () => {
    const hours = [
      { weekday: 2, startMin: 540, endMin: 600 },
      { weekday: 2, startMin: 540, endMin: 660 },
      { weekday: 2, startMin: 780, endMin: 840 },
    ];
    expect(slots({ hours })).toEqual(["09:00", "09:30", "10:00", "13:00"]);
  });

  test("works in the business's time zone", () => {
    expect(slots({ timezone: "Africa/Lagos" })[0]).toBe("08:00");
    expect(slots({ timezone: "Asia/Kolkata" })[0]).toBe("03:30");
  });

  test("keeps opening at 09:00 on the wall when the clocks change", () => {
    const hours = [{ weekday: 7, startMin: 540, endMin: 720 }];
    expect(slots({ hours, date: "2027-03-21" })[0]).toBe("09:00"); // GMT
    expect(slots({ hours, date: "2027-03-28" })[0]).toBe("08:00"); // first day of BST
  });

  test("a night shift is an hour shorter when the clocks go forward, and longer when back", () => {
    const night = { hours: [{ weekday: 7, startMin: 0, endMin: 240 }], stepMin: 60 };
    expect(slots({ ...night, date: "2027-03-21" })).toHaveLength(4);
    expect(slots({ ...night, date: "2027-03-28" })).toHaveLength(3);
    expect(slots({ ...night, date: "2027-10-31" })).toHaveLength(5);
  });

  test("can work until midnight", () => {
    const hours = [{ weekday: 2, startMin: 1320, endMin: 1440 }];
    expect(slots({ hours })).toEqual(["22:00", "22:30", "23:00"]);
  });
});
