"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Keeps the diary current while it is on screen, so new bookings simply appear. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(refresh, seconds * 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, seconds]);
  return null;
}

/** The line across the diary that shows the current time. */
export function NowLine({ from, to, perMinute }: { from: number; to: number; perMinute: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  if (now === null || now < from || now > to) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-ink"
      style={{ top: ((now - from) / 60_000) * perMinute }}
    >
      <span className="absolute -top-1.5 -left-1 size-2.5 rounded-full bg-mark ring-2 ring-ink" />
    </div>
  );
}
