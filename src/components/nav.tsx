"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/dashboard", label: "Diary" },
  { href: "/dashboard/bookings", label: "Bookings" },
  { href: "/dashboard/services", label: "Services" },
  { href: "/dashboard/team", label: "Team" },
  { href: "/dashboard/messages", label: "Messages" },
  { href: "/dashboard/settings", label: "Settings" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Dashboard" className="-mx-1 flex gap-1 overflow-x-auto">
      {LINKS.map(({ href, label }) => {
        const active = href === "/dashboard" ? path === href : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className="rounded-lg px-3 py-2 font-semibold text-muted hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-page"
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
