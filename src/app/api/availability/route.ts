import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { bookings, businesses, services } from "@/db/schema";
import { type AvailabilityQuery, getAvailability } from "@/lib/availability";
import { bookedLength } from "@/lib/booking";
import { readManageToken } from "@/lib/manage-link";
import { currentBusiness } from "@/lib/session";
import { addDays, isLocalDate } from "@/lib/time";

const localDate = z.string().refine(isLocalDate);
const querySchema = z.object({
  from: localDate,
  to: localDate,
  /** Exactly one of these says who is asking and for what. */
  slug: z.string().optional(),
  token: z.string().optional(),
  moving: z.uuid().optional(),
  service: z.uuid().optional(),
});

/** Free times only. It never says who is booked, or that a gap is a booking rather than a break. */
export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success || parsed.data.to > addDays(parsed.data.from, 42)) {
    return Response.json({ error: "Invalid dates" }, { status: 400 });
  }
  const { from, to } = parsed.data;
  const context = await findContext(parsed.data);
  if (!context) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(await getAvailability(getDb(), { ...context, from, to }), {
    headers: { "Cache-Control": "no-store" },
  });
}

type Context = Omit<AvailabilityQuery, "from" | "to">;

async function findContext(query: z.infer<typeof querySchema>): Promise<Context | null> {
  const db = getDb();
  const owner = query.slug || query.token ? null : await currentBusiness();

  const movingId = query.token ? readManageToken(query.token) : owner && query.moving;
  if (movingId) {
    const [row] = await db
      .select({ booking: bookings, business: businesses })
      .from(bookings)
      .innerJoin(businesses, eq(businesses.id, bookings.businessId))
      .where(and(eq(bookings.id, movingId), owner ? eq(bookings.businessId, owner.id) : undefined));
    if (!row) return null;
    const { booking, business } = row;
    return {
      business,
      service: bookedLength(booking),
      staffId: booking.staffId,
      moving: booking,
      asOwner: owner !== null,
    };
  }

  if (!query.service || (!query.slug && !owner)) return null;
  const [row] = await db
    .select({ business: businesses, service: services })
    .from(services)
    .innerJoin(businesses, eq(businesses.id, services.businessId))
    .where(
      and(
        eq(services.id, query.service),
        eq(services.active, true),
        owner ? eq(businesses.id, owner.id) : eq(businesses.slug, query.slug ?? ""),
      ),
    );
  return row ? { ...row, asOwner: owner !== null } : null;
}
