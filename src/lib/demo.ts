import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import {
  type Business,
  bookings,
  messages,
  services,
  staff,
  staffServices,
  timeOff,
  workingHours,
} from "@/db/schema";
import { createAccount } from "./accounts";
import { writeEmail } from "./messages";
import { addDays, atMinute, eachDate, localDate, MINUTE, weekdayOf } from "./time";

const HOURS_ALIVE = 24;

const SERVICES = [
  { name: "Cut and finish", durationMin: 45, bufferMin: 0, price: 58, by: [0, 1, 2] },
  { name: "Fringe trim", durationMin: 15, bufferMin: 0, price: 15, by: [0, 1, 2] },
  { name: "Full colour", durationMin: 120, bufferMin: 15, price: 145, by: [0, 2] },
  { name: "Root touch-up", durationMin: 75, bufferMin: 15, price: 82, by: [0, 2] },
  { name: "Beard shape and hot towel", durationMin: 30, bufferMin: 0, price: 34, by: [1] },
];
const DESCRIPTIONS = [
  "Consultation, wash, cut and blow-dry.",
  "A quick tidy between cuts.",
  "One shade, root to tip. Includes a gloss.",
  "Blend new growth into your colour.",
  "Line-up, trim and a proper hot towel.",
];
const PEOPLE = [
  { name: "Mara Quist", title: "Colour specialist", startMin: 540, endMin: 1020 },
  { name: "Theo Adeyemi", title: "Barber", startMin: 600, endMin: 1140 },
  { name: "Ines Rocha", title: "Senior stylist", startMin: 570, endMin: 1080 },
];
const CUSTOMERS = [
  "Priya Nair",
  "Tom Hale",
  "Amara Obi",
  "Lucas Weber",
  "Sofia Marin",
  "Dev Patel",
  "Hannah Cole",
  "Kofi Mensah",
  "Yuki Tanaka",
  "Elena Petrova",
  "Marcus Reid",
  "Zainab Bello",
  "Oliver Grant",
  "Freya Lund",
  "Mateo Silva",
  "Grace Kim",
];
const NOTES = ["", "", "", "First visit", "", "Allergic to ammonia, patch test done", "", ""];
const GAPS = [0, 15, 0, 30, 0, 45, 15, 0, 60, 15];

/** A private salon with a lived-in diary. Every visitor gets their own, deleted after a day. */
export async function createDemo(db: Db, timezone: string, now = new Date()): Promise<Business> {
  return db.transaction(async (tx) => {
    const business = await createAccount(
      tx,
      // No password matches this hash, so the account can only be used from the visitor's session.
      { email: `demo-${randomUUID()}@demo.invalid`, passwordHash: "." },
      {
        name: "Copper Lane",
        tagline: "Hair, colour and beards. Walk in curious, leave sorted.",
        address: "14 Copper Lane",
        phone: "555 0142",
        timezone,
        demoExpiresAt: new Date(+now + HOURS_ALIVE * 60 * MINUTE),
      },
    );
    if (!business) throw new Error("Could not create the demo");
    const businessId = business.id;
    // Set apart by milliseconds, because lists are shown in the order things were created.
    const created = (i: number) => new Date(+now + i);

    const menu = await tx
      .insert(services)
      .values(
        SERVICES.map(({ by: _, price, ...service }, i) => ({
          ...service,
          businessId,
          description: DESCRIPTIONS[i] ?? "",
          priceMinor: price * 100,
          createdAt: created(i),
        })),
      )
      .returning();
    const team = await tx
      .insert(staff)
      .values(
        PEOPLE.map(({ name, title }, color) => ({
          businessId,
          name,
          title,
          color,
          createdAt: created(color),
        })),
      )
      .returning();
    await tx.insert(staffServices).values(
      SERVICES.flatMap(({ by }, s) =>
        by.map((p) => ({
          businessId,
          staffId: team[p]?.id ?? "",
          serviceId: menu[s]?.id ?? "",
        })),
      ),
    );

    const today = localDate(now, timezone);
    // Days off fall later in the week, so whenever someone opens the demo, today is busy.
    const daysOff = PEOPLE.map((_, p) => weekdayOf(addDays(today, 3 + p)));
    await tx.insert(workingHours).values(
      team.flatMap((person, p) =>
        [1, 2, 3, 4, 5, 6, 7]
          .filter((weekday) => weekday !== daysOff[p])
          .flatMap((weekday) => [
            { staffId: person.id, weekday, startMin: PEOPLE[p]?.startMin ?? 0, endMin: 780 },
            { staffId: person.id, weekday, startMin: 825, endMin: PEOPLE[p]?.endMin ?? 0 },
          ]),
      ),
    );
    await tx.insert(timeOff).values({
      staffId: team[1]?.id ?? "",
      startsAt: new Date(atMinute(addDays(today, 9), 0, timezone)),
      endsAt: new Date(atMinute(addDays(today, 11), 1440, timezone)),
      reason: "Holiday",
    });

    const rows: (typeof bookings.$inferInsert)[] = [];
    let turn = 0;
    for (const date of eachDate(addDays(today, -5), addDays(today, 8))) {
      const daysAhead = eachDate(today, date).length;
      team.forEach((person, p) => {
        if (weekdayOf(date) === daysOff[p]) return;
        const offered = menu.filter((_, s) => SERVICES[s]?.by.includes(p));
        for (const [open, close] of [
          [PEOPLE[p]?.startMin ?? 0, 780],
          [825, PEOPLE[p]?.endMin ?? 0],
        ] as const) {
          let minute = open;
          while (true) {
            turn++;
            // Fuller today, emptier further ahead, like a real diary.
            minute += (GAPS[turn % GAPS.length] ?? 0) + Math.max(0, daysAhead - 1) * 15;
            const service = offered[(turn * 7 + p) % offered.length];
            if (!service || minute + service.durationMin > close) break;
            const startsAt = new Date(atMinute(date, minute, timezone));
            const endsAt = new Date(+startsAt + service.durationMin * MINUTE);
            const name = CUSTOMERS[(turn * 5) % CUSTOMERS.length] ?? "";
            rows.push({
              businessId,
              staffId: person.id,
              serviceId: service.id,
              serviceName: service.name,
              priceMinor: service.priceMinor,
              startsAt,
              endsAt,
              blockedUntil: new Date(+endsAt + service.bufferMin * MINUTE),
              status: endsAt < now && turn % 17 === 0 ? "no_show" : "confirmed",
              customerName: name,
              customerEmail: `${name.toLowerCase().replace(" ", ".")}@example.com`,
              customerPhone: `555 01${String(10 + (turn % 90))}`,
              note: NOTES[turn % NOTES.length] ?? "",
              idempotencyKey: randomUUID(),
              createdAt: new Date(+startsAt - (3 + (turn % 5)) * 1440 * MINUTE),
            });
            minute += service.durationMin + service.bufferMin;
          }
        }
      });
    }
    const booked = await tx.insert(bookings).values(rows).returning();

    const names = new Map(team.map((person) => [person.id, person.name]));
    await tx.insert(messages).values(
      booked
        .filter((booking) => booking.startsAt > now)
        .map((booking): typeof messages.$inferInsert => {
          const sendAt = new Date(+booking.startsAt - business.reminderLeadMin * MINUTE);
          if (sendAt > now) return { bookingId: booking.id, kind: "reminder", sendAt };
          const staffName = names.get(booking.staffId) ?? "";
          return {
            bookingId: booking.id,
            kind: "reminder",
            status: "sent",
            sendAt,
            sentAt: sendAt,
            attempts: 1,
            testMode: true,
            recipient: booking.customerEmail,
            ...writeEmail("reminder", { booking, business, staffName }),
          };
        }),
    );
    return business;
  });
}
