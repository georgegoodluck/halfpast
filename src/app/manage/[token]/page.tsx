import type { Metadata } from "next";
import Link from "next/link";
import { cancelAsCustomer, moveAsCustomer } from "@/actions/booking";
import { ConfirmButton } from "@/components/form";
import { MoveForm } from "@/components/move-form";
import { DemoNotice } from "@/components/shop-header";
import { bookedLength, canCustomerChange } from "@/lib/booking";
import { loadPicker } from "@/lib/first-page";
import { formatDay, formatDuration, formatMoney, formatTime, zoneName } from "@/lib/format";
import { getTransport } from "@/lib/messages";
import { findManaged } from "@/lib/public";

export const metadata: Metadata = { title: "Your appointment", robots: { index: false } };

export default async function ManagePage({ params, searchParams }: PageProps<"/manage/[token]">) {
  const { token } = await params;
  const { new: isNew, moved, move } = await searchParams;
  const { booking, business, staffName } = await findManaged(token);
  const { timezone } = business;
  const cancelled = booking.status === "cancelled";
  const canChange = canCustomerChange(business, booking);
  const emailed = getTransport().live && !business.demoExpiresAt;

  const heading = cancelled
    ? "This appointment is cancelled"
    : isNew
      ? "You're booked"
      : moved
        ? "Your new time is booked"
        : "Your appointment";

  return (
    <>
      <DemoNotice business={business} />
      <main className="mx-auto max-w-3xl px-5 py-10">
        <p className="font-display text-xl font-bold">{business.name}</p>
        <h1 className="mt-6 text-3xl sm:text-4xl">{heading}</h1>
        {isNew && !cancelled && (
          <p className="mt-2 text-lg text-muted">
            {emailed
              ? `The details are on their way to ${booking.customerEmail}.`
              : "Keep this page's address. It's how you change or cancel."}
          </p>
        )}

        <section className="card mt-8 grid gap-6 p-6 sm:grid-cols-[auto_1fr] sm:gap-10">
          <div className={cancelled ? "text-muted line-through" : ""}>
            <p className="font-display text-6xl font-bold tracking-tight">
              {formatTime(booking.startsAt, timezone)}
            </p>
            <p className="mt-1 text-lg font-semibold">{formatDay(booking.startsAt, timezone)}</p>
          </div>
          <div className="text-lg">
            <p className="font-semibold">
              {booking.serviceName} with {staffName}
            </p>
            <p className="text-muted">
              {formatDuration(bookedLength(booking).durationMin)},{" "}
              {formatMoney(booking.priceMinor, business.currency)}
            </p>
            {business.address && <p className="mt-2">{business.address}</p>}
            <p className="mt-2 text-base text-muted">Times are in {zoneName(timezone)} time.</p>
          </div>
        </section>

        {cancelled ? (
          <Link href={`/b/${business.slug}`} className="btn btn-main mt-6">
            Book another time
          </Link>
        ) : move && canChange ? (
          <section className="mt-10">
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <h2 className="text-xl">Pick a new time with {staffName}</h2>
              <Link href={`/manage/${token}`} className="link">
                Keep this time
              </Link>
            </div>
            <MoveForm
              picker={{
                ...(await loadPicker({
                  business,
                  service: bookedLength(booking),
                  staffId: booking.staffId,
                  moving: booking,
                })),
                query: `token=${encodeURIComponent(token)}`,
              }}
              action={moveAsCustomer.bind(null, token)}
            />
          </section>
        ) : (
          <div className="mt-6 flex flex-wrap gap-2">
            {+booking.endsAt > Date.now() && (
              <a href={`/manage/${token}/calendar.ics`} className="btn" download>
                Add to calendar
              </a>
            )}
            {canChange ? (
              <>
                <Link href={`/manage/${token}?move=1`} className="btn">
                  Change time
                </Link>
                <ConfirmButton
                  action={cancelAsCustomer.bind(null, token)}
                  label="Cancel appointment"
                  question="Cancel this appointment? Your time goes back to other customers."
                  confirm="Yes, cancel it"
                />
              </>
            ) : (
              +booking.startsAt > Date.now() && (
                <p className="w-full text-muted">
                  It's less than {formatDuration(business.changeCutoffMin)} away, so changes can't
                  be made online. {business.phone && `Please call ${business.phone}.`}
                </p>
              )
            )}
          </div>
        )}
      </main>
    </>
  );
}
