import Link from "next/link";

/** A clock face at half past. */
export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 font-display text-lg font-bold">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
        <circle cx="16" cy="16" r="16" className="fill-pine" />
        <path d="M16 16v10" strokeWidth="4" strokeLinecap="round" className="stroke-mark" />
        <path d="M16 16l5.5 3.2" strokeWidth="4" strokeLinecap="round" className="stroke-on-pine" />
      </svg>
      Halfpast
    </Link>
  );
}
