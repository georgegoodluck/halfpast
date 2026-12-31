import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { BookingPanel } from "@/components/booking-panel";
import { DaySheet } from "@/components/day-sheet";
import { AutoRefresh } from "@/components/live";
import { getDb } from "@/db/client";
import { bookings, staff } from "@/db/schema";
import { getDay } from "@/lib/diary";
import { formatDay, formatMoney, formatTime, plural } from "@/lib/format";
import { requireBusiness } from "@/lib/session";
import { addDays, dayBounds, isLocalDate, localDate } from "@/lib/time";

const UUID = /^[0-9a-f-]{36}$/;

export default async function DiaryPage({ searchParams }: PageProps<"/dashboard">) {
  const business = await requireBusiness();
  const { timezone, currency } = business;
  const query = await searchParams;
  const now = Date.now();
  const today = localDate(now, timezone);
  const date = typeof query.date === "string" && isLocalDate(query.date) ? query.date : today;

  const day = await getDay(getDb(), business, date);
  const selectedId = typeof query.booking === "string" && UUID.test(query.booking) && query.booking;
  const [selected] = selectedId
    ? await getDb()
        .select({ booking: bookings, person: staff })
        .from(bookings)
        .innerJoin(staff, eq(staff.id, bookings.staffId))
        .where(and(eq(bookings.id, selectedId), eq(bookings.businessId, business.id)))
    : [];

  const kept = day.booked.filter((booking) => booking.status === "confirmed");
  const worth = kept.reduce((sum, booking) => sum + booking.priceMinor, 0);
  const next = date === today ? kept.find((booking) => +booking.startsAt > now) : undefined;

  return (
    <>
      <AutoRefresh seconds={30} />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">{formatDay(dayBounds(date, timezone).start, timezone)}</h1>
          <p className="mt-1 text-lg text-muted">
            {kept.length === 0
              ? "Nothing booked yet."
              : `${plural(kept.length, "appointment")}, worth ${formatMoney(worth, currency)}.`}
            {next && ` Next is ${next.customerName} at ${formatTime(next.startsAt, timezone)}.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/dashboard?date=${addDays(date, -1)}`}
            className="btn"
            aria-label="Day before"
          >
            ←
          </Link>
          {date !== today && (
            <Link href="/dashboard" className="btn">
              Today
            </Link>
          )}
          <Link href={`/dashboard?date=${addDays(date, 1)}`} className="btn" aria-label="Day after">
            →
          </Link>
          <Link href="/dashboard/bookings/new" className="btn btn-main">
            New booking
          </Link>
        </div>
      </div>
      <div className={selected ? "grid gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]" : ""}>
        {selected && (
          <div className="lg:order-last">
            <BookingPanel {...selected} business={business} closeHref={`/dashboard?date=${date}`} />
          </div>
        )}
        <DaySheet day={day} timezone={timezone} date={date} selected={selected?.booking.id} />
      </div>
    </>
  );
}
