import "server-only";
import { getDb } from "@/db/client";
import { type AvailabilityQuery, getAvailability } from "./availability";
import { addDays, localDate, mondayOf } from "./time";

/** The picker's first four weeks, loaded with the page so there is no wait to see a time. */
export async function loadPicker(context: Omit<AvailabilityQuery, "from" | "to">) {
  const { business, asOwner } = context;
  const today = localDate(new Date(), business.timezone);
  const from = mondayOf(today);
  const open = await getAvailability(getDb(), { ...context, from, to: addDays(from, 27) });
  return {
    timezone: business.timezone,
    today,
    lastDay: addDays(today, asOwner ? 365 : business.maxDaysAhead),
    firstPage: { from, open },
  };
}
