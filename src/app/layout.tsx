import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/figtree";
import "./globals.css";
import type { Metadata } from "next";
import { appUrl } from "@/lib/manage-link";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: {
    default: "Halfpast: appointment booking for small businesses",
    template: "%s · Halfpast",
  },
  description:
    "A booking page for your customers and one clear diary for your team, with no double bookings.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
