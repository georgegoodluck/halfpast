import type { Business } from "@/db/schema";

export function ShopHeader({ business }: { business: Business }) {
  const { name, tagline, address, phone } = business;
  return (
    <header className="bg-pine text-on-pine">
      <div className="mx-auto max-w-4xl px-5 py-8 sm:py-12">
        <p className="font-display text-3xl font-bold tracking-tight sm:text-5xl">{name}</p>
        {tagline && <p className="mt-2 max-w-prose text-lg">{tagline}</p>}
        {(address || phone) && (
          <p className="mt-4 flex flex-wrap gap-x-6 gap-y-1">
            {address && <span>{address}</span>}
            {phone && (
              <a href={`tel:${phone.replaceAll(" ", "")}`} className="underline underline-offset-4">
                {phone}
              </a>
            )}
          </p>
        )}
      </div>
    </header>
  );
}

export function DemoNotice({ business }: { business: Business }) {
  if (!business.demoExpiresAt) return null;
  return (
    <p className="bg-mark px-5 py-2 text-center text-sm font-medium text-on-mark">
      This is a demo salon. Nothing is really booked and no email is sent.
    </p>
  );
}
