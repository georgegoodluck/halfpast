import { randomUUID } from "node:crypto";
import { connect } from "@/db/client";
import {
  type Business,
  businesses,
  services,
  staff,
  staffServices,
  users,
  workingHours,
} from "@/db/schema";
import type { BookingRequest } from "@/lib/booking";
import { TEST_URL } from "./setup";

export const { db, pool } = connect(TEST_URL, 30);

/** A Monday morning in winter, when London is on UTC. */
export const NOW = new Date("2027-01-11T08:00:00Z");
export const TUESDAY = "2027-01-12";
export const at = (time: string, date = TUESDAY) => new Date(`${date}T${time}:00Z`);

type Options = Partial<typeof businesses.$inferInsert> & {
  people?: number;
  durationMin?: number;
  bufferMin?: number;
};

/** A business open 09:00 to 17:00 every day, with one service everybody offers. */
export async function makeBusiness(options: Options = {}) {
  const { people = 1, durationMin = 30, bufferMin = 0, ...overrides } = options;
  const [owner] = await db
    .insert(users)
    .values({ email: `${randomUUID()}@example.test`, passwordHash: "x" })
    .returning();
  const [business] = await db
    .insert(businesses)
    .values({
      ownerId: owner!.id,
      name: "Test Studio",
      slug: randomUUID(),
      timezone: "Europe/London",
      slotStepMin: 30,
      ...overrides,
    })
    .returning();
  const businessId = business!.id;
  const [service] = await db
    .insert(services)
    .values({ businessId, name: "Haircut", durationMin, bufferMin, priceMinor: 4000 })
    .returning();
  const team = await db
    .insert(staff)
    .values(Array.from({ length: people }, (_, i) => ({ businessId, name: `Person ${i + 1}` })))
    .returning();
  await db
    .insert(staffServices)
    .values(team.map((person) => ({ businessId, staffId: person.id, serviceId: service!.id })));
  await db.insert(workingHours).values(
    team.flatMap((person) =>
      [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
        staffId: person.id,
        weekday,
        startMin: 540,
        endMin: 1020,
      })),
    ),
  );
  return { business: business!, service: service!, team };
}

export function request(
  business: Business,
  serviceId: string,
  startsAt: Date,
  extra: Partial<BookingRequest> = {},
): BookingRequest {
  return {
    business,
    serviceId,
    startsAt,
    customer: { name: "Ada", email: "ada@example.test", phone: "", note: "" },
    idempotencyKey: randomUUID(),
    now: NOW,
    ...extra,
  };
}
