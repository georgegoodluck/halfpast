import Link from "next/link";
import type { getDay } from "@/lib/diary";
import { formatTime } from "@/lib/format";
import { NowLine } from "./live";

const PER_MINUTE = 1.4;
const MINUTE = 60_000;

type Day = Awaited<ReturnType<typeof getDay>>;

/** The day as a paper appointment book: a column per person, time running down. */
export function DaySheet({
  day,
  timezone,
  date,
  selected,
}: {
  day: Day;
  timezone: string;
  date: string;
  selected?: string;
}) {
  const { from, to, team, shifts, booked, away } = day;
  const place = (start: number, end: number) => {
    const top = Math.max(start, from);
    return {
      top: ((top - from) / MINUTE) * PER_MINUTE,
      height: ((Math.min(end, to) - top) / MINUTE) * PER_MINUTE,
    };
  };
  const hours: number[] = [];
  for (let hour = from; hour <= to; hour += 60 * MINUTE) hours.push(hour);
  const columns = { gridTemplateColumns: `3.5rem repeat(${team.length}, minmax(9.5rem, 1fr))` };

  return (
    <div className="card overflow-x-auto">
      <div className="min-w-fit">
        <div className="grid border-b border-line" style={columns}>
          <span />
          {team.map((person) => (
            <div key={person.id} className="flex items-center gap-2 border-l border-line px-3 py-3">
              <span
                className="size-3 shrink-0 rounded-full"
                style={{ background: `var(--p${person.color})` }}
              />
              <span className="truncate font-semibold">{person.name}</span>
            </div>
          ))}
        </div>

        <div className="relative my-3 grid" style={columns}>
          <div className="relative" style={{ height: ((to - from) / MINUTE) * PER_MINUTE }}>
            {hours.map((hour) => (
              <span
                key={hour}
                className="absolute right-2 -translate-y-1/2 text-sm text-muted"
                style={{ top: ((hour - from) / MINUTE) * PER_MINUTE }}
              >
                {formatTime(hour, timezone)}
              </span>
            ))}
          </div>

          {team.map((person) => (
            <div key={person.id} className="closed relative border-l border-line">
              {shifts
                .filter((shift) => shift.staffId === person.id)
                .map((shift) => (
                  <div
                    key={shift.start}
                    className="absolute inset-x-0 bg-surface"
                    style={place(shift.start, shift.end)}
                  />
                ))}
              {hours.map((hour) => (
                <div
                  key={hour}
                  className="absolute inset-x-0 border-t border-line"
                  style={{ top: ((hour - from) / MINUTE) * PER_MINUTE }}
                />
              ))}
              {away
                .filter((row) => row.staffId === person.id)
                .map((row) => (
                  <div
                    key={row.id}
                    className="closed absolute inset-x-0 p-3 font-semibold text-muted"
                    style={place(+row.startsAt, +row.endsAt)}
                  >
                    Away{row.reason && `: ${row.reason}`}
                  </div>
                ))}
              {booked
                .filter((booking) => booking.staffId === person.id)
                .map((booking) => {
                  const box = place(+booking.startsAt, +booking.endsAt);
                  const missed = booking.status === "no_show";
                  return (
                    <Link
                      key={booking.id}
                      href={`/dashboard?date=${date}&booking=${booking.id}`}
                      scroll={false}
                      aria-current={booking.id === selected ? "true" : undefined}
                      className="appointment absolute inset-x-1 overflow-hidden rounded-md px-2 text-sm leading-tight hover:brightness-95 aria-[current=true]:ring-2 aria-[current=true]:ring-ink"
                      style={
                        {
                          ...box,
                          height: box.height - 2,
                          paddingBlock: box.height < 24 ? 0 : box.height < 50 ? 2 : 4,
                          "--person": `var(--p${person.color})`,
                        } as React.CSSProperties
                      }
                    >
                      <span className={`block truncate ${missed ? "line-through" : ""}`}>
                        <span className="font-semibold">{booking.customerName}</span>{" "}
                        {formatTime(booking.startsAt, timezone)}
                      </span>
                      {box.height >= 38 && (
                        <span className="block truncate">
                          {missed ? "Didn't come" : booking.serviceName}
                        </span>
                      )}
                    </Link>
                  );
                })}
            </div>
          ))}
          <div className="pointer-events-none absolute inset-y-0 right-0 left-14">
            <NowLine from={from} to={to} perMinute={PER_MINUTE} />
          </div>
        </div>
      </div>
    </div>
  );
}
