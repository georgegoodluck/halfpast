import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid().primaryKey().defaultRandom();
const instant = () => timestamp({ withTimezone: true });
const createdAt = () => instant().notNull().defaultNow();

export const bookingStatus = pgEnum("booking_status", ["confirmed", "cancelled", "no_show"]);
export const messageKind = pgEnum("message_kind", [
  "confirmation",
  "reminder",
  "rescheduled",
  "cancelled",
]);
export const messageStatus = pgEnum("message_status", ["pending", "sent", "skipped", "failed"]);

export const users = pgTable("users", {
  id: id(),
  email: text().notNull().unique(),
  passwordHash: text().notNull(),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: instant().notNull(),
  },
  (t) => [index().on(t.userId)],
);

export const businesses = pgTable(
  "businesses",
  {
    id: id(),
    ownerId: uuid()
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text().notNull(),
    slug: text().notNull().unique(),
    tagline: text().notNull().default(""),
    address: text().notNull().default(""),
    phone: text().notNull().default(""),
    timezone: text().notNull(),
    currency: text().notNull().default("USD"),
    slotStepMin: integer().notNull().default(15),
    minNoticeMin: integer().notNull().default(60),
    maxDaysAhead: integer().notNull().default(60),
    changeCutoffMin: integer().notNull().default(120),
    reminderLeadMin: integer().notNull().default(1440),
    /** Set on demo sandboxes. They are deleted after this and never send email. */
    demoExpiresAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    check("slot_step_valid", sql`${t.slotStepMin} between 5 and 120`),
    check("max_days_valid", sql`${t.maxDaysAhead} between 1 and 365`),
  ],
);

const businessId = () =>
  uuid()
    .notNull()
    .references(() => businesses.id, { onDelete: "cascade" });

export const staff = pgTable(
  "staff",
  {
    id: id(),
    businessId: businessId(),
    name: text().notNull(),
    title: text().notNull().default(""),
    color: integer().notNull().default(0),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.id, t.businessId), index().on(t.businessId)],
);

export const services = pgTable(
  "services",
  {
    id: id(),
    businessId: businessId(),
    name: text().notNull(),
    description: text().notNull().default(""),
    durationMin: integer().notNull(),
    /** Clean-up time after the appointment. It blocks the diary but customers never see it. */
    bufferMin: integer().notNull().default(0),
    priceMinor: integer().notNull().default(0),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.id, t.businessId),
    index().on(t.businessId),
    check("duration_valid", sql`${t.durationMin} between 5 and 720`),
    check("buffer_valid", sql`${t.bufferMin} between 0 and 240`),
    check("price_valid", sql`${t.priceMinor} >= 0`),
  ],
);

// The composite keys below carry the business id, so the database itself refuses to link one
// business's staff to another business's services or bookings.
export const staffServices = pgTable(
  "staff_services",
  {
    businessId: uuid().notNull(),
    staffId: uuid().notNull(),
    serviceId: uuid().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.staffId, t.serviceId] }),
    index().on(t.serviceId),
    foreignKey({
      columns: [t.staffId, t.businessId],
      foreignColumns: [staff.id, staff.businessId],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.serviceId, t.businessId],
      foreignColumns: [services.id, services.businessId],
    }).onDelete("cascade"),
  ],
);

/** Weekly hours as minutes after local midnight, so 9:00 stays 9:00 when the clocks change. */
export const workingHours = pgTable(
  "working_hours",
  {
    id: id(),
    staffId: uuid()
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    /** ISO weekday: 1 is Monday, 7 is Sunday. */
    weekday: integer().notNull(),
    startMin: integer().notNull(),
    endMin: integer().notNull(),
  },
  (t) => [
    index().on(t.staffId),
    check("weekday_valid", sql`${t.weekday} between 1 and 7`),
    check(
      "hours_valid",
      sql`${t.startMin} >= 0 and ${t.startMin} < ${t.endMin} and ${t.endMin} <= 1440`,
    ),
  ],
);

export const timeOff = pgTable(
  "time_off",
  {
    id: id(),
    staffId: uuid()
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    startsAt: instant().notNull(),
    endsAt: instant().notNull(),
    reason: text().notNull().default(""),
  },
  (t) => [
    index().on(t.staffId, t.endsAt),
    check("time_off_valid", sql`${t.startsAt} < ${t.endsAt}`),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    businessId: businessId(),
    staffId: uuid().notNull(),
    serviceId: uuid().notNull(),
    /** Name and price are copied, so editing a service never rewrites past bookings. */
    serviceName: text().notNull(),
    priceMinor: integer().notNull(),
    startsAt: instant().notNull(),
    endsAt: instant().notNull(),
    /** End plus buffer. The no_double_booking constraint covers startsAt up to here. */
    blockedUntil: instant().notNull(),
    status: bookingStatus().notNull().default("confirmed"),
    customerName: text().notNull(),
    customerEmail: text().notNull().default(""),
    customerPhone: text().notNull().default(""),
    note: text().notNull().default(""),
    /** Chosen by the browser once per form, so a double click makes one booking. */
    idempotencyKey: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("booking_idempotency").on(t.businessId, t.idempotencyKey),
    index().on(t.businessId, t.startsAt),
    foreignKey({
      columns: [t.staffId, t.businessId],
      foreignColumns: [staff.id, staff.businessId],
    }),
    foreignKey({
      columns: [t.serviceId, t.businessId],
      foreignColumns: [services.id, services.businessId],
    }),
    check(
      "booking_times_valid",
      sql`${t.startsAt} < ${t.endsAt} and ${t.endsAt} <= ${t.blockedUntil}`,
    ),
  ],
);

/** Outbox. Rows are written in the same transaction as the booking change they describe. */
export const messages = pgTable(
  "messages",
  {
    id: id(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    kind: messageKind().notNull(),
    status: messageStatus().notNull().default("pending"),
    sendAt: instant().notNull(),
    attempts: integer().notNull().default(0),
    /** Filled in when the message goes out. */
    recipient: text(),
    subject: text(),
    body: text(),
    testMode: boolean().notNull().default(false),
    lastError: text(),
    sentAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.bookingId),
    index("messages_due").on(t.sendAt).where(sql`${t.status} = 'pending'`),
  ],
);

export const rateLimits = pgTable("rate_limits", {
  key: text().primaryKey(),
  hits: integer().notNull(),
  resetsAt: instant().notNull(),
});

export type Business = typeof businesses.$inferSelect;
export type Staff = typeof staff.$inferSelect;
export type Service = typeof services.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type Message = typeof messages.$inferSelect;
