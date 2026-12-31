import { and, asc, desc, eq, gte, ilike, lt, or, sql } from "drizzle-orm";
import Link from "next/link";
import { getDb } from "@/db/client";
import { bookings, staff } from "@/db/schema";
import { formatShortDay, formatTime } from "@/lib/format";
import { requireBusiness } from "@/lib/session";
import { localDate } from "@/lib/time";

const SIZE = 25;
const STATUS = { confirmed: "", cancelled: "Cancelled", no_show: "Didn't come" };

export default async function BookingsPage({ searchParams }: PageProps<"/dashboard/bookings">) {
  const business = await requireBusiness();
  const { timezone } = business;
  const query = await searchParams;
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 80) : "";
  const past = query.show === "past";
  const page = Math.min(1000, Math.max(1, Math.trunc(Number(query.page)) || 1));

  const now = new Date();
  // % and _ are wildcards, so typing them should look for the characters themselves.
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await getDb()
    .select({ booking: bookings, staffName: staff.name })
    .from(bookings)
    .innerJoin(staff, eq(staff.id, bookings.staffId))
    .where(
      and(
        eq(bookings.businessId, business.id),
        past ? lt(bookings.endsAt, now) : gte(bookings.endsAt, now),
        search
          ? or(
              ilike(bookings.customerName, pattern),
              ilike(bookings.customerEmail, pattern),
              ilike(bookings.customerPhone, pattern),
              ilike(bookings.serviceName, pattern),
            )
          : undefined,
      ),
    )
    .orderBy(past ? desc(bookings.startsAt) : asc(bookings.startsAt), sql`${bookings.id}`)
    .limit(SIZE + 1)
    .offset((page - 1) * SIZE);

  const link = (change: Record<string, string>) => {
    const params = new URLSearchParams({
      ...(search && { q: search }),
      ...(past && { show: "past" }),
    });
    for (const [key, value] of Object.entries(change)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    return `/dashboard/bookings?${params}`;
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl">Bookings</h1>
        <Link href="/dashboard/bookings/new" className="btn btn-main">
          New booking
        </Link>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1">
          {(["", "past"] as const).map((show) => (
            <Link
              key={show}
              href={link({ show })}
              aria-current={past === (show === "past") ? "page" : undefined}
              className="btn aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-page"
            >
              {show === "past" ? "Past" : "Upcoming"}
            </Link>
          ))}
        </div>
        <form className="flex grow gap-2 sm:max-w-md">
          {past && <input type="hidden" name="show" value="past" />}
          <input
            type="search"
            name="q"
            defaultValue={search}
            aria-label="Search bookings"
            placeholder="Name, phone, email or service"
            className="input"
          />
          <button type="submit" className="btn">
            Search
          </button>
        </form>
      </div>

      {rows.length === 0 ? (
        <p className="card p-6">
          {search
            ? `No bookings match "${search}".`
            : past
              ? "No past bookings yet."
              : "Nothing coming up. Share your booking page to get the first one."}
        </p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b border-line text-sm text-muted">
              <tr>
                {["When", "Customer", "Service", "With", ""].map((name) => (
                  <th key={name} className="px-4 py-3 font-medium">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.slice(0, SIZE).map(({ booking, staffName }) => (
                <tr key={booking.id} className={booking.status === "confirmed" ? "" : "text-muted"}>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatShortDay(booking.startsAt, timezone)}{" "}
                    <span className="font-semibold">{formatTime(booking.startsAt, timezone)}</span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Link
                      href={`/dashboard?date=${localDate(booking.startsAt, timezone)}&booking=${booking.id}`}
                      className="link"
                    >
                      {booking.customerName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{booking.serviceName}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{staffName}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{STATUS[booking.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4 flex gap-2">
        {page > 1 && (
          <Link href={link({ page: String(page - 1) })} className="btn">
            Previous
          </Link>
        )}
        {rows.length > SIZE && (
          <Link href={link({ page: String(page + 1) })} className="btn">
            Next
          </Link>
        )}
      </div>
    </>
  );
}
