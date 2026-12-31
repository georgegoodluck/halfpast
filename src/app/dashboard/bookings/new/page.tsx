import Link from "next/link";
import { bookAsOwner } from "@/actions/booking";
import { BookingFlow } from "@/components/booking-flow";
import { loadPicker } from "@/lib/first-page";
import { formatDuration } from "@/lib/format";
import { bookableServices, peopleFor } from "@/lib/public";
import { requireBusiness } from "@/lib/session";

export default async function NewBookingPage({
  searchParams,
}: PageProps<"/dashboard/bookings/new">) {
  const business = await requireBusiness();
  const menu = await bookableServices(business.id);
  const wanted = (await searchParams).service;
  const service = menu.find((row) => row.id === wanted);

  return (
    <div className="max-w-4xl">
      <h1 className="mb-6 text-3xl">New booking</h1>
      {menu.length === 0 ? (
        <p>
          Add a service first, then you can take bookings.{" "}
          <Link href="/dashboard/services" className="link">
            Go to services
          </Link>
        </p>
      ) : (
        <>
          <h2 className="mb-3 text-xl">What for?</h2>
          <div className="mb-10 flex flex-wrap gap-2">
            {menu.map((row) => (
              <Link
                key={row.id}
                href={`/dashboard/bookings/new?service=${row.id}`}
                scroll={false}
                aria-current={row === service ? "true" : undefined}
                className="btn aria-[current=true]:border-mark aria-[current=true]:bg-mark aria-[current=true]:text-on-mark"
              >
                {row.name}
                <span className="font-normal opacity-75">{formatDuration(row.durationMin)}</span>
              </Link>
            ))}
          </div>
          {service && (
            <BookingFlow
              key={service.id}
              asOwner
              picker={{
                ...(await loadPicker({ business, service, asOwner: true })),
                query: `service=${service.id}`,
              }}
              service={{ id: service.id, name: service.name }}
              people={await peopleFor(business.id, service.id)}
              action={bookAsOwner}
            />
          )}
        </>
      )}
    </div>
  );
}
