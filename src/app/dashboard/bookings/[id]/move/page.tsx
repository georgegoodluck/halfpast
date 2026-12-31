import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { moveAsOwner } from "@/actions/booking";
import { MoveForm } from "@/components/move-form";
import { getDb } from "@/db/client";
import { bookings, staff } from "@/db/schema";
import { bookedLength } from "@/lib/booking";
import { loadPicker } from "@/lib/first-page";
import { formatDayTime } from "@/lib/format";
import { requireBusiness } from "@/lib/session";
import { localDate } from "@/lib/time";

export default async function MovePage({ params }: PageProps<"/dashboard/bookings/[id]/move">) {
  const business = await requireBusiness();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [row] = await getDb()
    .select({ booking: bookings, staffName: staff.name })
    .from(bookings)
    .innerJoin(staff, eq(staff.id, bookings.staffId))
    .where(and(eq(bookings.id, id), eq(bookings.businessId, business.id)));
  if (row?.booking.status !== "confirmed") notFound();
  const { booking, staffName } = row;
  const service = bookedLength(booking);
  const picker = await loadPicker({
    business,
    service,
    staffId: booking.staffId,
    moving: booking,
    asOwner: true,
  });
  const back = `/dashboard?date=${localDate(booking.startsAt, business.timezone)}&booking=${id}`;

  return (
    <div className="max-w-4xl">
      <Link href={back} className="link">
        ← Back to the diary
      </Link>
      <h1 className="mt-4 text-3xl">Move {booking.customerName}</h1>
      <p className="mt-1 mb-8 text-lg text-muted">
        {booking.serviceName} with {staffName}, now{" "}
        {formatDayTime(booking.startsAt, business.timezone)}
      </p>
      <MoveForm picker={{ ...picker, query: `moving=${id}` }} action={moveAsOwner.bind(null, id)} />
    </div>
  );
}
