import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { bookAsCustomer } from "@/actions/booking";
import { BookingFlow } from "@/components/booking-flow";
import { DemoNotice } from "@/components/shop-header";
import { loadPicker } from "@/lib/first-page";
import { formatDuration, formatMoney } from "@/lib/format";
import { bookableServices, findBusiness, peopleFor } from "@/lib/public";

type Props = PageProps<"/b/[slug]/[serviceId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const business = await findBusiness((await params).slug);
  return { title: { absolute: `Choose a time at ${business.name}` }, robots: { index: false } };
}

export default async function BookPage({ params }: Props) {
  const { slug, serviceId } = await params;
  const business = await findBusiness(slug);
  const service = (await bookableServices(business.id)).find((row) => row.id === serviceId);
  if (!service) notFound();
  const [people, picker] = await Promise.all([
    peopleFor(business.id, service.id),
    loadPicker({ business, service }),
  ]);

  return (
    <>
      <DemoNotice business={business} />
      <main className="mx-auto max-w-4xl px-5 py-8">
        <Link href={`/b/${slug}`} className="link">
          ← {business.name}
        </Link>
        <h1 className="mt-6 text-3xl sm:text-4xl">{service.name}</h1>
        <p className="mt-2 mb-10 text-lg text-muted">
          {formatDuration(service.durationMin)},{" "}
          {formatMoney(service.priceMinor, business.currency)}
        </p>
        <BookingFlow
          picker={{ ...picker, query: `slug=${slug}&service=${service.id}` }}
          service={{ id: service.id, name: service.name }}
          people={people}
          action={bookAsCustomer.bind(null, slug)}
        />
      </main>
    </>
  );
}
