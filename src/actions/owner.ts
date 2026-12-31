"use server";

import { and, count, eq, gt, inArray, lt, ne, notExists } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import {
  bookings,
  businesses,
  services,
  staff,
  staffServices,
  timeOff,
  workingHours,
} from "@/db/schema";
import { lockDiary } from "@/lib/booking";
import { currencyDigits, parseMinute, plural } from "@/lib/format";
import { requireBusiness } from "@/lib/session";
import { atMinute, isLocalDate, isTimezone } from "@/lib/time";
import { type FormState, readForm } from "./forms";

const refresh = () => revalidatePath("/dashboard", "layout");
const text = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters.`);
const whole = (min: number, max: number, message: string) =>
  z.coerce.number(message).int(message).min(min, message).max(max, message);
const isId = (value: string) => z.uuid().safeParse(value).success;

const serviceSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  name: text(80).min(1, "Enter a name for the service."),
  description: text(200),
  durationMin: whole(5, 720, "Enter a length between 5 and 720 minutes."),
  bufferMin: whole(0, 240, "Enter a buffer between 0 and 240 minutes."),
  price: z.coerce.number("Enter a price.").min(0, "Enter a price.").max(1_000_000),
});

export async function saveService(_: FormState, form: FormData): Promise<FormState> {
  const business = await requireBusiness();
  const { data, error } = readForm(serviceSchema, form);
  if (!data) return { error };
  const { id, price, ...rest } = data;
  const values = {
    ...rest,
    priceMinor: Math.round(price * 10 ** currencyDigits(business.currency)),
  };

  await getDb().transaction(async (tx) => {
    if (id) {
      await tx
        .update(services)
        .set(values)
        .where(and(eq(services.id, id), eq(services.businessId, business.id)));
      return;
    }
    const [service] = await tx
      .insert(services)
      .values({ ...values, businessId: business.id })
      .returning();
    const team = await tx.select().from(staff).where(eq(staff.businessId, business.id));
    if (service && team.length > 0) {
      // Everyone offers a new service to begin with, so it can be booked straight away.
      await tx.insert(staffServices).values(
        team.map((person) => ({
          businessId: business.id,
          staffId: person.id,
          serviceId: service.id,
        })),
      );
    }
  });
  refresh();
  redirect("/dashboard/services");
}

export async function setServiceActive(id: string, active: boolean) {
  const business = await requireBusiness();
  if (!isId(id)) return;
  await getDb()
    .update(services)
    .set({ active })
    .where(and(eq(services.id, id), eq(services.businessId, business.id)));
  refresh();
}

export async function addStaff(_: FormState, form: FormData): Promise<FormState> {
  const business = await requireBusiness();
  const { data, error } = readForm(z.object({ name: text(80).min(1, "Enter a name.") }), form);
  if (!data) return { error };
  const id = await getDb().transaction(async (tx) => {
    const team = await tx.select().from(staff).where(eq(staff.businessId, business.id));
    if (team.length >= 50) return null;
    const [person] = await tx
      .insert(staff)
      .values({ businessId: business.id, name: data.name, color: team.length % 6 })
      .returning();
    if (!person) return null;
    await tx.insert(workingHours).values(
      [1, 2, 3, 4, 5].map((weekday) => ({
        staffId: person.id,
        weekday,
        startMin: 540,
        endMin: 1020,
      })),
    );
    const menu = await tx.select().from(services).where(eq(services.businessId, business.id));
    if (menu.length > 0) {
      await tx.insert(staffServices).values(
        menu.map((service) => ({
          businessId: business.id,
          staffId: person.id,
          serviceId: service.id,
        })),
      );
    }
    return person.id;
  });
  if (!id) return { error: "You can have up to 50 people." };
  refresh();
  redirect(`/dashboard/team/${id}`);
}

/** Runs a change to one person's diary, once it is certain they work at this business. */
async function changeDiary<T>(staffId: string, work: (tx: Tx) => Promise<T>) {
  const business = await requireBusiness();
  if (!isId(staffId)) redirect("/dashboard/team");
  const result = await getDb().transaction(async (tx) => {
    const [person] = await tx
      .select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.id, staffId), eq(staff.businessId, business.id)));
    if (!person) return null;
    await lockDiary(tx, staffId);
    return { value: await work(tx) };
  });
  if (!result) redirect("/dashboard/team");
  refresh();
  return result.value;
}

export async function saveStaff(staffId: string, _: FormState, form: FormData): Promise<FormState> {
  const business = await requireBusiness();
  const schema = z.object({ name: text(80).min(1, "Enter a name."), title: text(80) });
  const { data, error } = readForm(schema, form);
  if (!data) return { error };
  const chosen = form.getAll("service").map(String).filter(isId);
  await changeDiary(staffId, async (tx) => {
    await tx.update(staff).set(data).where(eq(staff.id, staffId));
    await tx.delete(staffServices).where(eq(staffServices.staffId, staffId));
    if (chosen.length === 0) return;
    const mine = await tx
      .select({ id: services.id })
      .from(services)
      .where(and(eq(services.businessId, business.id), inArray(services.id, chosen)));
    if (mine.length === 0) return;
    await tx
      .insert(staffServices)
      .values(mine.map((service) => ({ businessId: business.id, staffId, serviceId: service.id })));
  });
  return { saved: true };
}

const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export async function saveHours(staffId: string, _: FormState, form: FormData): Promise<FormState> {
  const rows: (typeof workingHours.$inferInsert)[] = [];
  for (let weekday = 1; weekday <= 7; weekday++) {
    if (!form.get(`open-${weekday}`)) continue;
    const read = (name: string) => {
      const value = String(form.get(`${name}-${weekday}`) ?? "");
      return { given: value !== "", minute: parseMinute(value) };
    };
    const start = read("start").minute;
    // A closing time of 00:00 means the end of the day.
    const end = read("end").minute || 1440;
    if (start === null || !read("end").given || start >= end) {
      return { error: `${DAYS[weekday]}: the closing time must be after the opening time.` };
    }
    const [breakStart, breakEnd] = [read("break-start"), read("break-end")];
    if (!breakStart.given && !breakEnd.given) {
      rows.push({ staffId, weekday, startMin: start, endMin: end });
      continue;
    }
    const [from, to] = [breakStart.minute, breakEnd.minute];
    if (from === null || to === null || from <= start || from >= to || to >= end) {
      return { error: `${DAYS[weekday]}: the break must start and end inside working hours.` };
    }
    rows.push({ staffId, weekday, startMin: start, endMin: from });
    rows.push({ staffId, weekday, startMin: to, endMin: end });
  }
  await changeDiary(staffId, async (tx) => {
    await tx.delete(workingHours).where(eq(workingHours.staffId, staffId));
    if (rows.length > 0) await tx.insert(workingHours).values(rows);
  });
  return { saved: true };
}

const timeOffSchema = z.object({
  from: z.string().refine(isLocalDate, "Choose the first day."),
  to: z.string().refine(isLocalDate, "Choose the last day."),
  reason: text(80),
});

export async function addTimeOff(
  staffId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { timezone } = await requireBusiness();
  const { data, error } = readForm(timeOffSchema, form);
  if (!data) return { error };
  if (data.to < data.from) return { error: "The last day must not be before the first day." };
  const startsAt = new Date(atMinute(data.from, 0, timezone));
  const endsAt = new Date(atMinute(data.to, 1440, timezone));

  const clashes = await changeDiary(staffId, async (tx) => {
    const [row] = await tx
      .select({ total: count() })
      .from(bookings)
      .where(
        and(
          eq(bookings.staffId, staffId),
          eq(bookings.status, "confirmed"),
          lt(bookings.startsAt, endsAt),
          gt(bookings.endsAt, startsAt),
        ),
      );
    if (row?.total) return row.total;
    await tx.insert(timeOff).values({ staffId, startsAt, endsAt, reason: data.reason });
    return 0;
  });
  return clashes
    ? { error: `There are ${plural(clashes, "booking")} on those days. Move or cancel them first.` }
    : { saved: true };
}

export async function removeTimeOff(staffId: string, id: string) {
  if (!isId(id)) return;
  await changeDiary(staffId, (tx) =>
    tx.delete(timeOff).where(and(eq(timeOff.id, id), eq(timeOff.staffId, staffId))),
  );
}

export async function setStaffActive(staffId: string, active: boolean): Promise<FormState> {
  const upcoming = await changeDiary(staffId, async (tx) => {
    const [row] = await tx
      .select({ total: count() })
      .from(bookings)
      .where(
        and(
          eq(bookings.staffId, staffId),
          eq(bookings.status, "confirmed"),
          gt(bookings.startsAt, new Date()),
        ),
      );
    if (!active && row?.total) return row.total;
    await tx.update(staff).set({ active }).where(eq(staff.id, staffId));
    return 0;
  });
  return upcoming
    ? { error: `They have ${plural(upcoming, "upcoming booking")}. Move or cancel those first.` }
    : { saved: true };
}

const others = alias(businesses, "others");

const settingsSchema = z.object({
  name: text(80).min(1, "Enter your business name."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9](?:[a-z0-9-]{1,48})[a-z0-9]$/,
      "Use 3 to 50 letters, numbers and dashes for the page address.",
    ),
  tagline: text(160),
  address: text(160),
  phone: text(40),
  timezone: z.string().refine(isTimezone, "Choose a time zone."),
  currency: z
    .string()
    .refine((code) => Intl.supportedValuesOf("currency").includes(code), "Choose a currency."),
  slotStepMin: whole(5, 120, "Choose how often times are offered."),
  minNoticeMin: whole(0, 20_160, "Choose the shortest notice."),
  maxDaysAhead: whole(1, 365, "Enter between 1 and 365 days."),
  changeCutoffMin: whole(0, 20_160, "Choose the cut-off for changes."),
  reminderLeadMin: whole(15, 10_080, "Choose when reminders go out."),
});

const slugIsFree = (slug: string, businessId: string) =>
  notExists(
    getDb()
      .select({ id: others.id })
      .from(others)
      .where(and(eq(others.slug, slug), ne(others.id, businessId))),
  );

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  const business = await requireBusiness();
  const { data, error } = readForm(settingsSchema, form);
  if (!data) return { error };
  const [saved] = await getDb()
    .update(businesses)
    .set(data)
    .where(and(eq(businesses.id, business.id), slugIsFree(data.slug, business.id)))
    .returning();
  if (!saved) {
    return { error: "Another business already uses that page address. Try a different one." };
  }
  refresh();
  return { saved: true };
}
