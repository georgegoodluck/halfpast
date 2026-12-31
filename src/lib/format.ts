import { DateTime } from "luxon";

type When = Date | number;
const at = (when: When, zone: string) => DateTime.fromMillis(+when, { zone, locale: "en-GB" });

export const formatTime = (when: When, zone: string) => at(when, zone).toFormat("HH:mm");
export const formatDay = (when: When, zone: string) => at(when, zone).toFormat("cccc d LLLL");
export const formatShortDay = (when: When, zone: string) => at(when, zone).toFormat("ccc d LLL");
export const formatDayTime = (when: When, zone: string) =>
  at(when, zone).toFormat("cccc d LLLL 'at' HH:mm");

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
