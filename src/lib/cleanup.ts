import { inArray, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { businesses, rateLimits, sessions, users } from "@/db/schema";

/** Deleting the owner takes the business and everything in it along. */
export async function cleanUp(db: Db, now = new Date()) {
  const expired = db
    .select({ id: businesses.ownerId })
    .from(businesses)
    .where(lt(businesses.demoExpiresAt, now));
  const demos = await db.delete(users).where(inArray(users.id, expired));
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.delete(rateLimits).where(lt(rateLimits.resetsAt, now));
  return { demosRemoved: demos.rowCount ?? 0 };
}
