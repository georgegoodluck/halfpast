import { randomBytes } from "node:crypto";
import type { Tx } from "@/db/client";
import { businesses, users } from "@/db/schema";

export function slugify(name: string) {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
  return slug.length >= 3 ? slug : `studio-${slug || "one"}`;
}

type NewBusiness = Omit<typeof businesses.$inferInsert, "ownerId" | "slug">;

/** Returns null when the email already has an account. */
export async function createAccount(
  tx: Tx,
  account: { email: string; passwordHash: string },
  details: NewBusiness,
) {
  const [user] = await tx.insert(users).values(account).onConflictDoNothing().returning();
  if (!user) return null;

  const base = slugify(details.name);
  // The plain name if it is free, otherwise the name with a short random ending.
  for (const slug of [base, `${base}-${randomBytes(3).toString("hex")}`]) {
    const [business] = await tx
      .insert(businesses)
      .values({ ...details, ownerId: user.id, slug })
      .onConflictDoNothing({ target: businesses.slug })
      .returning();
    if (business) return business;
  }
  throw new Error("Could not find a free address for this business");
}
