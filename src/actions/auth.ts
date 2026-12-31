"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { staff, users, workingHours } from "@/db/schema";
import { createAccount } from "@/lib/accounts";
import { createDemo } from "@/lib/demo";
import { hashPassword, verifyPassword } from "@/lib/password";
import { allowVisitor, currentBusiness, endSession, startSession } from "@/lib/session";
import { isTimezone } from "@/lib/time";
import { type FormState, readForm } from "./forms";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter an email address like name@example.com."));
const zone = z.string().transform((value) => (isTimezone(value) ? value : "UTC"));
const TOO_MANY = "Too many tries. Wait a few minutes, then try again.";

const signupSchema = z.object({
  businessName: z.string().trim().min(1, "Enter your business name.").max(80),
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email,
  password: z.string().min(10, "Use at least 10 characters for the password.").max(200),
  timezone: zone,
});

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const { data, error } = readForm(signupSchema, form);
  if (!data) return { error };
  if (!(await allowVisitor("signup", 10, 3600))) return { error: TOO_MANY };

  const passwordHash = await hashPassword(data.password);
  const business = await getDb().transaction(async (tx) => {
    const created = await createAccount(
      tx,
      { email: data.email, passwordHash },
      { name: data.businessName, timezone: data.timezone },
    );
    if (!created) return null;
    const [person] = await tx
      .insert(staff)
      .values({ businessId: created.id, name: data.name })
      .returning();
    if (person) {
      await tx.insert(workingHours).values(
        [1, 2, 3, 4, 5].map((weekday) => ({
          staffId: person.id,
          weekday,
          startMin: 540,
          endMin: 1020,
        })),
      );
    }
    return created;
  });
  if (!business) return { error: "That email already has an account. Log in instead." };

  await startSession(business.ownerId);
  redirect("/dashboard/services");
}

export async function logIn(_: FormState, form: FormData): Promise<FormState> {
  const { data, error } = readForm(z.object({ email, password: z.string().max(200) }), form);
  if (!data) return { error };
  if (!(await allowVisitor("login", 10, 600))) return { error: TOO_MANY };

  const [user] = await getDb().select().from(users).where(eq(users.email, data.email));
  if (!(await verifyPassword(data.password, user?.passwordHash)) || !user) {
    return { error: "That email and password don't match an account." };
  }
  await startSession(user.id);
  redirect("/dashboard");
}

export async function logOut() {
  await endSession();
  redirect("/");
}

export async function openDemo(_: FormState, form: FormData): Promise<FormState> {
  const existing = await currentBusiness();
  if (!existing?.demoExpiresAt || existing.demoExpiresAt < new Date()) {
    if (!(await allowVisitor("demo", 10, 3600))) return { error: TOO_MANY };
    const demo = await createDemo(getDb(), zone.parse(form.get("timezone") ?? ""));
    await startSession(demo.ownerId);
  }
  redirect("/dashboard");
}
