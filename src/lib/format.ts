// Uses only Intl, so the same code runs on the server and in the browser.
type When = Date | number;

function parts(when: When, timeZone: string, options: Intl.DateTimeFormatOptions) {
  const list = new Intl.DateTimeFormat("en-GB", { ...options, timeZone }).formatToParts(+when);
  // Assembled by hand: punctuation differs between browsers and Node, which breaks hydration.
  return (type: Intl.DateTimeFormatPartTypes) =>
    list.find((part) => part.type === type)?.value ?? "";
}

export function formatTime(when: When, zone: string) {
  const part = parts(when, zone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${part("hour")}:${part("minute")}`;
}

export function formatDay(when: When, zone: string) {
  const part = parts(when, zone, { weekday: "long", day: "numeric", month: "long" });
  return `${part("weekday")} ${part("day")} ${part("month")}`;
}

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

export function formatShortDay(when: When, zone: string) {
  const part = parts(when, zone, { weekday: "short", day: "numeric", month: "numeric" });
  return `${part("weekday")} ${Number(part("day"))} ${MONTHS[Number(part("month")) - 1]}`;
}

export const formatDayTime = (when: When, zone: string) =>
  `${formatDay(when, zone)} at ${formatTime(when, zone)}`;

/** "Africa/Lagos" becomes "Lagos". */
export const zoneName = (zone: string) => (zone.split("/").at(-1) ?? zone).replaceAll("_", " ");

export function formatMinute(minute: number) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

export function parseMinute(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const minute = Number(match[1]) * 60 + Number(match[2]);
  return minute <= 1440 && Number(match[2]) < 60 ? minute : null;
}

export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/** Decimal places differ by currency: 2 for dollars, 0 for yen. */
export function currencyDigits(currency: string) {
  return (
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  );
}

export function formatMoney(minor: number, currency: string) {
  const digits = currencyDigits(currency);
  const amount = minor / 10 ** digits;
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : digits,
  }).format(amount);
}

export function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}
