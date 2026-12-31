"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Booking, bookings, businesses } from "@/db/schema";
import {
  cancelBooking,
  createBooking,
  type Failure,
  markNoShow,
  rescheduleBooking,
} from "@/lib/booking";
import { managePath, readManageToken } from "@/lib/manage-link";
import { dispatchMessages } from "@/lib/messages";
import { allowVisitor, requireBusiness } from "@/lib/session";
import { localDate } from "@/lib/time";
import { type FormState, readForm } from "./forms";

const REASONS: Record<Failure, string> = {
  taken: "Someone just took that time. Pick another one below.",
  not_found: "That is no longer available. Reload the page to see what is.",
  too_late: "It is too close to the appointment to change it online. Please call instead.",
  closed: "This booking can't be changed any more.",
};
const explain = (reason: Failure): FormState => ({
  error: REASONS[reason],
  taken: reason === "taken",
});

const startsAt = z.coerce
  .number()
  .int()
  .positive()
  .transform((ms) => new Date(ms));
const optionalId = z.union([z.literal(""), z.uuid()]).transform((value) => value || undefined);
const optionalEmail = z
  .string()
  .trim()
  .max(200)
  .pipe(z.union([z.literal(""), z.email("Enter an email address like name@example.com.")]));

const bookingSchema = z.object({
  serviceId: z.uuid(),
  staffId: optionalId,
  startsAt,
  idempotencyKey: z.uuid(),
  name: z.string().trim().min(1, "Enter a name.").max(80),
  email: optionalEmail,
  phone: z.string().trim().max(40),
  note: z.string().trim().max(500),
});

/** Sends right away, after the response. If this never runs, the schedule sends it later. */
function sendSoon(booking: Booking) {
  after(() => dispatchMessages(getDb(), { bookingId: booking.id }));
}

function split(data: z.output<typeof bookingSchema>) {
  const { name, email, phone, note, ...rest } = data;
  return { ...rest, customer: { name, email, phone, note } };
}

export async function bookAsCustomer(
  slug: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { data, error } = readForm(bookingSchema, form);
  if (!data) return { error };
  if (!data.email) return { error: "Enter your email address, so you can change your booking." };
  if (!(await allowVisitor("book", 20, 3600))) {
    return { error: "That's a lot of bookings in a short time. Please try again later." };
  }
  const [business] = await getDb().select().from(businesses).where(eq(businesses.slug, slug));
  if (!business) return explain("not_found");

  const result = await createBooking(getDb(), { business, ...split(data) });
  if (!result.ok) return explain(result.reason);
  sendSoon(result.value);
  redirect(`${managePath(result.value.id)}?new=1`);
}

export async function bookAsOwner(_: FormState, form: FormData): Promise<FormState> {
  const business = await requireBusiness();
  const { data, error } = readForm(bookingSchema, form);
  if (!data) return { error };
  const result = await createBooking(getDb(), { business, ...split(data), asOwner: true });
  if (!result.ok) return explain(result.reason);
  sendSoon(result.value);
  redirect(ownerPath(result.value, business.timezone));
}

const ownerPath = (booking: Booking, zone: string) =>
  `/dashboard?date=${localDate(booking.startsAt, zone)}&booking=${booking.id}`;

/** The token in the link is the only thing that lets a customer in, so it is checked every time. */
async function fromToken(token: string) {
  const bookingId = readManageToken(token);
  if (!bookingId) return null;
  const [row] = await getDb()
    .select({ business: businesses })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(eq(bookings.id, bookingId));
  return row ? { bookingId, business: row.business } : null;
}

export async function moveAsCustomer(
  token: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { data, error } = readForm(z.object({ startsAt }), form);
  if (!data) return { error };
  const found = await fromToken(token);
  if (!found) return explain("not_found");
  const result = await rescheduleBooking(getDb(), { ...found, ...data });
  if (!result.ok) return explain(result.reason);
  sendSoon(result.value);
  redirect(`/manage/${token}?moved=1`);
}

export async function cancelAsCustomer(token: string): Promise<FormState> {
  const found = await fromToken(token);
  if (!found) return explain("not_found");
  const result = await cancelBooking(getDb(), found);
  if (!result.ok) return explain(result.reason);
  sendSoon(result.value);
  revalidatePath(`/manage/${token}`);
  return { saved: true };
}

export async function moveAsOwner(
  bookingId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const business = await requireBusiness();
  const { data, error } = readForm(z.object({ startsAt }), form);
  if (!data || !z.uuid().safeParse(bookingId).success) return { error: error ?? undefined };
  const result = await rescheduleBooking(getDb(), { business, bookingId, asOwner: true, ...data });
  if (!result.ok) return explain(result.reason);
  sendSoon(result.value);
  redirect(ownerPath(result.value, business.timezone));
}

export async function closeAsOwner(
  bookingId: string,
  outcome: "cancel" | "no_show",
): Promise<FormState> {
  const business = await requireBusiness();
  if (!z.uuid().safeParse(bookingId).success) return explain("not_found");
  const change = { business, bookingId, asOwner: true };
  const result =
    outcome === "cancel" ? await cancelBooking(getDb(), change) : await markNoShow(getDb(), change);
  if (!result.ok) return explain(result.reason);
  if (outcome === "cancel") sendSoon(result.value);
  revalidatePath("/dashboard", "layout");
  return { saved: true };
}
