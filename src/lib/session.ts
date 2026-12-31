import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import { businesses, sessions } from "@/db/schema";
import { allowHit } from "./rate-limit";

const COOKIE = "halfpast_session";
const DAYS = 30;

// Only the hash is stored, so a leaked database does not hand out working sessions.
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + DAYS * 86_400_000);
  await getDb()
    .insert(sessions)
    .values({ tokenHash: hash(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    // Off only for plain http on localhost.
    secure: process.env.NODE_ENV === "production" && !process.env.APP_URL?.startsWith("http://"),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token)
    await getDb()
      .delete(sessions)
      .where(eq(sessions.tokenHash, hash(token)));
  jar.delete(COOKIE);
}

/** The signed-in owner's business. Cached for the length of one request. */
export const currentBusiness = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await getDb()
    .select({ business: businesses })
    .from(sessions)
    .innerJoin(businesses, eq(businesses.ownerId, sessions.userId))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date())));
  return row?.business ?? null;
});

/** Every dashboard page and owner action starts here, and queries only this business's rows. */
export async function requireBusiness() {
  return (await currentBusiness()) ?? redirect("/login");
}

export async function visitorIp() {
  // Vercel overwrites this header, so visitors cannot forge it there.
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export async function allowVisitor(action: string, max: number, windowSec: number) {
  return allowHit(getDb(), `${action}:${await visitorIp()}`, max, windowSec);
}
