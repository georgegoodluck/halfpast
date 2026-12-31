import { expect, test } from "vitest";
import { calendarFile } from "@/lib/calendar-file";
import {
  formatDayTime,
  formatDuration,
  formatMoney,
  formatShortDay,
  parseMinute,
} from "@/lib/format";
import { managePath, readManageToken } from "@/lib/manage-link";
import { hashPassword, verifyPassword } from "@/lib/password";
import { isLocalDate, isTimezone } from "@/lib/time";

const ID = "3f0e8f5e-6f0a-4a43-9d5f-0d7f3f1b2c4d";

test("a manage link opens its own booking and nothing else", () => {
  const token = managePath(ID).replace("/manage/", "");
  expect(readManageToken(token)).toBe(ID);
  expect(readManageToken(token.replace("3f0e", "3f0f"))).toBeNull();
  expect(readManageToken(`${ID}.wrong`)).toBeNull();
  expect(readManageToken(ID)).toBeNull();
});

test("passwords verify, and a missing account never does", async () => {
  const stored = await hashPassword("correct horse");
  expect(stored).not.toContain("correct");
  expect(await verifyPassword("correct horse", stored)).toBe(true);
  expect(await verifyPassword("wrong horse", stored)).toBe(false);
  expect(await verifyPassword("anything", undefined)).toBe(false);
});

test("money follows the currency's decimal places", () => {
  expect(formatMoney(4000, "USD")).toBe("$40");
  expect(formatMoney(4050, "USD")).toBe("$40.50");
  expect(formatMoney(4000, "JPY")).toBe("¥4,000");
});

test("dates read the same on every machine", () => {
  const when = Date.parse("2027-01-01T08:05:00Z");
  expect(formatDayTime(when, "Africa/Lagos")).toBe("Friday 1 January at 09:05");
  expect(formatShortDay(when, "Pacific/Auckland")).toBe("Fri 1 Jan");
  expect(formatDayTime(Date.parse("2027-01-01T23:30:00Z"), "Africa/Lagos")).toBe(
    "Saturday 2 January at 00:30",
  );
});

test("durations and clock times", () => {
  expect(formatDuration(45)).toBe("45 min");
  expect(formatDuration(90)).toBe("1 hr 30 min");
  expect(parseMinute("09:30")).toBe(570);
  expect(parseMinute("24:00")).toBe(1440);
  expect(parseMinute("24:01")).toBeNull();
  expect(parseMinute("9:30")).toBeNull();
});

test("dates and zones from the browser are checked", () => {
  expect(isLocalDate("2027-02-29")).toBe(false);
  expect(isLocalDate("2028-02-29")).toBe(true);
  expect(isTimezone("Africa/Lagos")).toBe(true);
  expect(isTimezone("Mars/Olympus")).toBe(false);
});

test("calendar files escape text and fold long lines", () => {
  const file = calendarFile({
    id: ID,
    start: new Date("2027-01-12T09:00:00Z"),
    end: new Date("2027-01-12T09:30:00Z"),
    title: "Cut, wash; dry",
    location: "é".repeat(80),
    description: "Line one\nLine two",
  });
  expect(file).toContain("DTSTART:20270112T090000Z\r\n");
  expect(file).toContain("SUMMARY:Cut\\, wash\\; dry");
  expect(file).toContain("Line one\\nLine two");
  for (const line of file.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
});
