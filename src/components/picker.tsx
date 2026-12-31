"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Availability } from "@/lib/availability";
import { addDays, type LocalDate } from "@/lib/calendar";
import { formatDay, formatShortDay, formatTime, zoneName } from "@/lib/format";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PAGE_DAYS = 28;

const noon = (date: LocalDate) => Date.parse(`${date}T12:00:00Z`);

export type PickerProps = {
  timezone: string;
  today: LocalDate;
  lastDay: LocalDate;
  /** The Monday the first page starts on, with the free times for that page. */
  firstPage: { from: LocalDate; open: Availability };
  /** Query for /api/availability, without the dates. */
  query: string;
};

/** Four weeks of days, then the free times on the chosen day. */
export function Picker({
  timezone,
  today,
  lastDay,
  firstPage,
  query,
  staffId = "",
  value,
  onChange,
  refreshKey = 0,
}: PickerProps & {
  staffId?: string;
  value: number | null;
  onChange: (start: number | null) => void;
  /** Change this to load the free times again. */
  refreshKey?: number;
}) {
  const [from, setFrom] = useState(firstPage.from);
  const [open, setOpen] = useState<Availability | null>(firstPage.open);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<LocalDate | null>(null);

  // Answers can arrive out of order. Only the latest request may update the page.
  const latest = useRef(0);

  const load = useCallback(
    async (start: LocalDate) => {
      const request = ++latest.current;
      setFailed(false);
      const to = addDays(start, PAGE_DAYS - 1);
      try {
        const response = await fetch(`/api/availability?${query}&from=${start}&to=${to}`);
        if (!response.ok) throw new Error();
        const next: Availability = await response.json();
        if (request === latest.current) setOpen(next);
      } catch {
        if (request === latest.current) setFailed(true);
      }
    },
    [query],
  );

  useEffect(() => {
    if (refreshKey > 0) void load(from);
  }, [refreshKey]);

  const slots = useMemo(() => {
    const result: Record<LocalDate, number[]> = {};
    for (const [date, times] of Object.entries(open ?? {})) {
      const starts = times
        .filter((slot) => !staffId || slot.staffIds.includes(staffId))
        .map((slot) => slot.start);
      if (starts.length > 0) result[date] = starts;
    }
    return result;
  }, [open, staffId]);

  const days = Array.from({ length: PAGE_DAYS }, (_, i) => addDays(from, i));
  // Until someone picks a day, show the first one with a free time.
  const day = picked && slots[picked] ? picked : (days.find((date) => slots[date]) ?? null);
  const times = day ? (slots[day] ?? []) : [];

  function turn(pages: number) {
    const next = addDays(from, pages * PAGE_DAYS);
    setFrom(next);
    setOpen(null);
    setPicked(null);
    onChange(null);
    void load(next);
  }

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:gap-10">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="font-semibold" aria-live="polite">
            {formatShortDay(noon(from), "UTC")} to{" "}
            {formatShortDay(noon(addDays(from, PAGE_DAYS - 1)), "UTC")}
          </p>
          <div className="flex gap-1">
            <button
              type="button"
              className="btn size-11 px-0"
              aria-label="Earlier weeks"
              disabled={from <= today}
              onClick={() => turn(-1)}
            >
              ←
            </button>
            <button
              type="button"
              className="btn size-11 px-0"
              aria-label="Later weeks"
              disabled={addDays(from, PAGE_DAYS) > lastDay}
              onClick={() => turn(1)}
            >
              →
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((name) => (
            <span key={name} className="pb-1 text-sm text-muted">
              {name}
            </span>
          ))}
          {days.map((date) => {
            const free = slots[date]?.length ?? 0;
            return (
              <button
                key={date}
                type="button"
                disabled={free === 0}
                aria-pressed={date === day}
                aria-label={`${formatDay(noon(date), "UTC")}, ${free === 0 ? "no times" : `${free} times`}`}
                onClick={() => {
                  setPicked(date);
                  onChange(null);
                }}
                className={
                  free > 0
                    ? "choice h-11"
                    : "h-11 rounded-lg text-muted opacity-60 disabled:cursor-default"
                }
              >
                {Number(date.slice(8))}
              </button>
            );
          })}
        </div>
      </div>

      <div aria-live="polite">
        {failed ? (
          <p>
            Free times could not be loaded.{" "}
            <button type="button" className="link" onClick={() => load(from)}>
              Try again
            </button>
          </p>
        ) : open === null ? (
          <p className="text-muted">Looking for free times…</p>
        ) : !day ? (
          <p>Nothing is free in these four weeks. Try later weeks or another person.</p>
        ) : (
          <>
            <h3 className="text-lg">{formatDay(noon(day), "UTC")}</h3>
            <p className="mb-3 text-sm text-muted">Times are in {zoneName(timezone)} time.</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-2">
              {times.map((start) => (
                <button
                  key={start}
                  type="button"
                  aria-pressed={start === value}
                  onClick={() => onChange(start)}
                  className="choice h-11"
                >
                  {formatTime(start, timezone)}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
