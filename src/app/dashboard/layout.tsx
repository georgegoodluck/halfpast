import type { Metadata } from "next";
import Link from "next/link";
import { logOut } from "@/actions/auth";
import { Logo } from "@/components/logo";
import { Nav } from "@/components/nav";
import { requireBusiness } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const business = await requireBusiness();
  return (
    <>
      {business.demoExpiresAt && (
        <p className="bg-mark px-5 py-2 text-center text-sm font-medium text-on-mark">
          This salon is yours to play with. It's private, sends no email and is deleted after a day.
        </p>
      )}
      <header className="border-b border-line bg-surface">
        <div className="mx-auto max-w-7xl px-5 pt-4 pb-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <Logo href="/dashboard" />
            <div className="flex items-center gap-4">
              <Link href={`/b/${business.slug}`} className="link" target="_blank">
                See booking page
              </Link>
              <form action={logOut}>
                <button type="submit" className="link">
                  Log out
                </button>
              </form>
            </div>
          </div>
          <Nav />
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8">{children}</main>
    </>
  );
}
