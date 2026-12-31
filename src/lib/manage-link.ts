import { createHmac, timingSafeEqual } from "node:crypto";

function sign(bookingId: string) {
  const secret = process.env.APP_SECRET;
  if (!secret || secret.length < 32) throw new Error("APP_SECRET must be at least 32 characters");
  return createHmac("sha256", secret).update(`manage:${bookingId}`).digest("base64url");
}

/** Customers have no account. This signed link is what proves the booking is theirs. */
export function managePath(bookingId: string) {
  return `/manage/${bookingId}.${sign(bookingId)}`;
}

export function readManageToken(token: string): string | null {
  const [bookingId, signature] = token.split(".");
  if (!bookingId || !signature || !/^[0-9a-f-]{36}$/.test(bookingId)) return null;
  const expected = Buffer.from(sign(bookingId));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? bookingId : null;
}

export function appUrl(path = "") {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const base = process.env.APP_URL || (host ? `https://${host}` : "http://localhost:3000");
  return base.replace(/\/$/, "") + path;
}
