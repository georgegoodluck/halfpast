import type { Metadata } from "next";
import Link from "next/link";
import { DemoNotice, ShopHeader } from "@/components/shop-header";
import { formatDuration, formatMoney } from "@/lib/format";
import { bookableServices, findBusiness } from "@/lib/public";

type Props = PageProps<"/b/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const business = await findBusiness((await params).slug);
  return {
    title: { absolute: `Book at ${business.name}` },
    description: business.tagline || `Book an appointment at ${business.name}.`,
    robots: business.demoExpiresAt ? { index: false } : undefined,
  };
}

export default async function ShopPage({ params }: Props) {
  const business = await findBusiness((await params).slug);
  const menu = await bookableServices(business.id);
  return (
    <>
      <DemoNotice business={business} />
      <ShopHeader business={business} />
      <main className="mx-auto max-w-4xl px-5 py-10">
        <h1 className="mb-4 text-2xl">What would you like to book?</h1>
        {menu.length === 0 ? (
          <p>Online booking isn't open yet. Please get in touch directly.</p>
        ) : (
          <ul className="card divide-y divide-line">
            {menu.map((service) => (
              <li key={service.id}>
                <Link
                  href={`/b/${business.slug}/${service.id}`}
                  className="flex items-start justify-between gap-6 px-5 py-4 transition-colors first:rounded-t-xl hover:bg-sunk"
                >
                  <span>
                    <span className="block text-lg font-semibold">{service.name}</span>
                    <span className="block text-muted">{service.description}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-lg font-semibold">
                      {formatMoney(service.priceMinor, business.currency)}
                    </span>
                    <span className="block text-muted">{formatDuration(service.durationMin)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
