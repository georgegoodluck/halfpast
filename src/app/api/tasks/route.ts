import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { cleanUp } from "@/lib/cleanup";
import { dispatchMessages } from "@/lib/messages";

export const maxDuration = 60;

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Called by Vercel every 15 minutes. Running it twice, or late, does no harm. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const messages = await dispatchMessages(getDb());
  return Response.json({ messages, ...(await cleanUp(getDb())) });
}
