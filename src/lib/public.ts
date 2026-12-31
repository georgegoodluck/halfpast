import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import { bookings, businesses, services, staff, staffServices } from "@/db/schema";
import { readManageToken } from "./manage-link";

export const findBusiness = cache(async (slug: string) => {
  const [business] = await getDb().select().from(businesses).where(eq(businesses.slug, slug));
  return business ?? notFound();
});

/** Services with at least one person who can do them. */
export function bookableServices(businessId: string) {
  return getDb()
    .select()
    .from(services)
    .where(
      and(
        eq(services.businessId, businessId),
        eq(services.active, true),
        sql`exists (select 1 from ${staffServices} join ${staff} on ${staff.id} = ${staffServices.staffId}
          where ${staffServices.serviceId} = ${services.id} and ${staff.active})`,
      ),
    )
    .orderBy(asc(services.createdAt), asc(services.id));
}

export function peopleFor(businessId: string, serviceId: string) {
  return getDb()
    .select({ id: staff.id, name: staff.name, title: staff.title })
    .from(staff)
    .innerJoin(staffServices, eq(staffServices.staffId, staff.id))
    .where(
      and(
        eq(staff.businessId, businessId),
        eq(staff.active, true),
        eq(staffServices.serviceId, serviceId),
      ),
    )
    .orderBy(asc(staff.createdAt), asc(staff.id));
}

export const findManaged = cache(async (token: string) => {
  const id = readManageToken(token);
  if (!id) notFound();
  const [row] = await getDb()
    .select({ booking: bookings, business: businesses, staffName: staff.name })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .innerJoin(staff, eq(staff.id, bookings.staffId))
    .where(eq(bookings.id, id));
  return row ?? notFound();
});
