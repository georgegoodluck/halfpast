import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings, businesses, type Message, messages, staff } from "@/db/schema";
import { formatShortDay, formatTime, plural } from "@/lib/format";
import { getTransport, writeEmail } from "@/lib/messages";
import { requireBusiness } from "@/lib/session";

const KIND: Record<Message["kind"], string> = {
  confirmation: "Confirmation",
  reminder: "Reminder",
  rescheduled: "New time",
  cancelled: "Cancellation",
};

function find(businessId: string, statuses: Message["status"][], newestFirst: boolean) {
  return getDb()
    .select({ message: messages, booking: bookings, business: businesses, staffName: staff.name })
    .from(messages)
    .innerJoin(bookings, eq(bookings.id, messages.bookingId))
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .innerJoin(staff, eq(staff.id, bookings.staffId))
    .where(and(eq(bookings.businessId, businessId), inArray(messages.status, statuses)))
    .orderBy(newestFirst ? desc(messages.sendAt) : asc(messages.sendAt))
    .limit(20);
}

export default async function MessagesPage() {
  const business = await requireBusiness();
  const [done, waiting] = await Promise.all([
    find(business.id, ["sent", "failed"], true),
    find(business.id, ["pending"], false),
  ]);
  const testMode = !getTransport().live || business.demoExpiresAt !== null;

  const list = (rows: typeof done, empty: string) =>
    rows.length === 0 ? (
      <p className="card p-5 text-muted">{empty}</p>
    ) : (
      <ul className="card divide-y divide-line">
        {rows.map(({ message, ...context }) => {
          const text = message.body
            ? { subject: message.subject, body: message.body }
            : writeEmail(message.kind, context);
          const when = message.sentAt ?? message.sendAt;
          return (
            <li key={message.id}>
              <details className="group">
                <summary className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 py-3 hover:bg-sunk">
                  <span>
                    <span className="font-semibold">{KIND[message.kind]}</span> to{" "}
                    {context.booking.customerName}
                  </span>
                  <span className="text-sm text-muted">
                    {message.status === "failed" && (
                      <span className="font-semibold text-bad">
                        Failed after {plural(message.attempts, "try", "tries")}.{" "}
                      </span>
                    )}
                    {formatShortDay(when, business.timezone)} {formatTime(when, business.timezone)}
                  </span>
                </summary>
                <div className="bg-sunk px-5 py-4">
                  <p className="font-semibold">{text.subject}</p>
                  <p className="mt-2 break-words whitespace-pre-wrap">{text.body}</p>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    );

  return (
    <>
      <h1 className="text-3xl">Messages</h1>
      <p className="mt-1 mb-6 text-lg text-muted">
        {testMode
          ? "Test mode: messages are written and timed as usual, but nobody receives them."
          : "Confirmations go out at once, reminders before each appointment."}
      </p>
      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 text-xl">Going out next</h2>
          {list(waiting, "Nothing is waiting to be sent.")}
        </section>
        <section>
          <h2 className="mb-3 text-xl">{testMode ? "Written" : "Sent"}</h2>
          {list(done, "Messages appear here after the first booking.")}
        </section>
      </div>
    </>
  );
}
