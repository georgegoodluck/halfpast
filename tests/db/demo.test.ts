import { and, eq, gt, lt } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { bookings, businesses, messages, users } from "@/db/schema";
import { cleanUp } from "@/lib/cleanup";
import { createDemo } from "@/lib/demo";
import { dayBounds, localDate } from "@/lib/time";
import { db, makeBusiness, pool } from "../helpers";

afterAll(() => pool.end());

test("the demo is busy today, on any day of the week and across clock changes", async () => {
  const starts = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2027, 2, 24 + i, 5 * i, 7)));
  await Promise.all(
    starts.flatMap((now) =>
      ["America/New_York", "Europe/London", "Asia/Tokyo"].map(async (zone) => {
        const business = await createDemo(db, zone, now);
        const day = dayBounds(localDate(now, zone), zone);
        const today = await db
          .select()
          .from(bookings)
          .where(
            and(
              eq(bookings.businessId, business.id),
              gt(bookings.startsAt, new Date(day.start)),
              lt(bookings.startsAt, new Date(day.end)),
            ),
          );
        expect(today.length).toBeGreaterThan(9);
      }),
    ),
  );
});

test("clean-up removes expired demos with everything in them, and nothing else", async () => {
  const now = new Date("2026-06-01T12:00:00Z");
  const old = await createDemo(db, "UTC", new Date(+now - 25 * 3_600_000));
  const fresh = await createDemo(db, "UTC", new Date(+now - 23 * 3_600_000));
  const real = await makeBusiness();

  expect(await cleanUp(db, now)).toEqual({ demosRemoved: 1 });
  const left = async (id: string) =>
    (await db.select().from(businesses).where(eq(businesses.id, id))).length;
  expect([await left(old.id), await left(fresh.id), await left(real.business.id)]).toEqual([
    0, 1, 1,
  ]);
  expect(await db.select().from(users).where(eq(users.id, old.ownerId))).toHaveLength(0);
  expect(await db.select().from(bookings).where(eq(bookings.businessId, old.id))).toHaveLength(0);
  await db.delete(messages);
});
