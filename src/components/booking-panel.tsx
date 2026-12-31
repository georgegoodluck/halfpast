import Link from "next/link";
import { closeAsOwner } from "@/actions/booking";
import type { Booking, Business, Staff } from "@/db/schema";
import { bookedLength } from "@/lib/booking";
import { formatDay, formatDuration, formatMoney, formatTime } from "@/lib/format";
import { ConfirmButton } from "./form";

export function BookingPanel({
  booking,
  business,
  person,
  closeHref,
}: {
  booking: Booking;
  business: Business;
  person: Staff;
  closeHref: string;
}) {
  const { timezone, currency } = business;
  const started = +booking.startsAt <= Date.now();
  return (
    <aside className="card h-fit p-5" aria-label="Appointment">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-2xl">{booking.customerName}</h2>
        <Link href={closeHref} scroll={false} className="link shrink-0">
          Close
        </Link>
      </div>
      <p className="mt-3 font-semibold">
        {formatDay(booking.startsAt, timezone)}, {formatTime(booking.startsAt, timezone)} to{" "}
        {formatTime(booking.endsAt, timezone)}
      </p>
      <p>
        {booking.serviceName} with {person.name}
      </p>
      <p className="text-muted">
        {formatDuration(bookedLength(booking).durationMin)},{" "}
        {formatMoney(booking.priceMinor, currency)}
      </p>
      {(booking.customerPhone || booking.customerEmail) && (
        <p className="mt-4 grid justify-items-start gap-1 break-all">
          {booking.customerPhone && (
            <a className="link" href={`tel:${booking.customerPhone.replaceAll(" ", "")}`}>
              {booking.customerPhone}
            </a>
          )}
          {booking.customerEmail && (
            <a className="link" href={`mailto:${booking.customerEmail}`}>
              {booking.customerEmail}
            </a>
          )}
        </p>
      )}
      {booking.note && <p className="mt-4 rounded-lg bg-sunk p-3">{booking.note}</p>}

      {booking.status === "confirmed" ? (
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href={`/dashboard/bookings/${booking.id}/move`} className="btn">
            Move
          </Link>
          {started && (
            <ConfirmButton
              key={`missed-${booking.id}`}
              action={closeAsOwner.bind(null, booking.id, "no_show")}
              label="Didn't come"
              question={`Mark that ${booking.customerName} didn't come?`}
              confirm="Yes, mark it"
              keep="Go back"
            />
          )}
          <ConfirmButton
            key={`cancel-${booking.id}`}
            action={closeAsOwner.bind(null, booking.id, "cancel")}
            label="Cancel"
            question={`Cancel this appointment? ${booking.customerEmail ? "The customer gets a message." : "There is no email address, so let them know yourself."}`}
            confirm="Yes, cancel it"
          />
        </div>
      ) : (
        <p className="mt-5 font-semibold">
          {booking.status === "cancelled" ? "Cancelled" : "Didn't come"}
        </p>
      )}
    </aside>
  );
}
