import { and, asc, eq, gt } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addTimeOff, removeTimeOff, saveHours, saveStaff, setStaffActive } from "@/actions/owner";
import { Field } from "@/components/field";
import { ActionForm } from "@/components/form";
import { getDb } from "@/db/client";
import { staff, staffServices, timeOff, workingHours } from "@/db/schema";
import { listServices } from "@/lib/diary";
import { formatMinute, formatShortDay } from "@/lib/format";
import { requireBusiness } from "@/lib/session";
import { localDate, MINUTE } from "@/lib/time";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export default async function PersonPage({ params }: PageProps<"/dashboard/team/[id]">) {
  const business = await requireBusiness();
  const { timezone } = business;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = getDb();
  const [person] = await db
    .select()
    .from(staff)
    .where(and(eq(staff.id, id), eq(staff.businessId, business.id)));
  if (!person) notFound();

  const [menu, offered, hours, away] = await Promise.all([
    listServices(db, business.id),
    db.select().from(staffServices).where(eq(staffServices.staffId, id)),
    db
      .select()
      .from(workingHours)
      .where(eq(workingHours.staffId, id))
      .orderBy(asc(workingHours.startMin)),
    db
      .select()
      .from(timeOff)
      .where(and(eq(timeOff.staffId, id), gt(timeOff.endsAt, new Date())))
      .orderBy(asc(timeOff.startsAt)),
  ]);
  const offers = new Set(offered.map((row) => row.serviceId));
  const today = localDate(new Date(), timezone);

  return (
    <div className="max-w-4xl">
      <Link href="/dashboard/team" className="link">
        ← Team
      </Link>
      <h1 className="mt-4 mb-6 text-3xl">{person.name}</h1>
      <div className="grid gap-6">
        <section className="card p-5">
          <h2 className="mb-4 text-xl">Profile and services</h2>
          <ActionForm action={saveStaff.bind(null, id)} submit="Save profile">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name">
                <input name="name" className="input" defaultValue={person.name} required />
              </Field>
              <Field label="Title">
                <input name="title" className="input" defaultValue={person.title} />
              </Field>
            </div>
            {menu.length > 0 && (
              <fieldset>
                <legend className="mb-2 font-semibold">Offers</legend>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  {menu.map((service) => (
                    <label key={service.id} className="flex min-h-8 items-center gap-2">
                      <input
                        type="checkbox"
                        name="service"
                        value={service.id}
                        defaultChecked={offers.has(service.id)}
                        className="size-5 accent-pine"
                      />
                      {service.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </ActionForm>
        </section>

        <section className="card p-5">
          <h2 className="text-xl">Weekly hours</h2>
          <p className="mb-4 text-muted">
            Existing bookings stay where they are. Leave the break empty if there isn't one.
          </p>
          <ActionForm action={saveHours.bind(null, id)} submit="Save hours">
            <div className="grid divide-y divide-line">
              {DAYS.map((name, i) => {
                const weekday = i + 1;
                const shifts = hours.filter((row) => row.weekday === weekday);
                const [first, second] = shifts;
                const last = shifts.at(-1);
                const time = (key: string, label: string, minute: number | undefined) => (
                  <input
                    type="time"
                    name={`${key}-${weekday}`}
                    aria-label={`${name} ${label}`}
                    className="input w-auto"
                    defaultValue={minute === undefined ? "" : formatMinute(minute % 1440)}
                  />
                );
                return (
                  <div key={name} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
                    <label className="flex w-36 items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        name={`open-${weekday}`}
                        defaultChecked={shifts.length > 0}
                        className="size-5 accent-pine"
                      />
                      {name}
                    </label>
                    <span className="flex items-center gap-2">
                      {time("start", "opens", first?.startMin ?? 540)} to{" "}
                      {time("end", "closes", last?.endMin ?? 1020)}
                    </span>
                    <span className="flex items-center gap-2 text-muted">
                      break {time("break-start", "break starts", second && first?.endMin)} to{" "}
                      {time("break-end", "break ends", second?.startMin)}
                    </span>
                  </div>
                );
              })}
            </div>
          </ActionForm>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 text-xl">Time off</h2>
          {away.length > 0 && (
            <ul className="mb-5 grid gap-2">
              {away.map((row) => {
                const from = formatShortDay(row.startsAt, timezone);
                const to = formatShortDay(+row.endsAt - MINUTE, timezone);
                return (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-4 rounded-lg bg-sunk px-4 py-2"
                  >
                    <span>
                      <span className="font-semibold">
                        {from === to ? from : `${from} to ${to}`}
                      </span>{" "}
                      {row.reason}
                    </span>
                    <form action={removeTimeOff.bind(null, id, row.id)}>
                      <button type="submit" className="link">
                        Remove
                      </button>
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
          <ActionForm key={away.length} action={addTimeOff.bind(null, id)} submit="Add time off">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="First day">
                <input name="from" type="date" min={today} className="input" required />
              </Field>
              <Field label="Last day">
                <input name="to" type="date" min={today} className="input" required />
              </Field>
              <Field label="Reason (optional)">
                <input name="reason" className="input" maxLength={80} />
              </Field>
            </div>
          </ActionForm>
        </section>

        <section className="card p-5">
          <h2 className="text-xl">
            {person.active ? "Stop taking bookings" : "Take bookings again"}
          </h2>
          <p className="mb-4 text-muted">
            {person.active
              ? "Hides them from your booking page. Past bookings are kept."
              : "Puts them back on your booking page with the hours above."}
          </p>
          <ActionForm
            action={async () => {
              "use server";
              return setStaffActive(id, !person.active);
            }}
            submit={person.active ? `Hide ${person.name}` : `Show ${person.name}`}
          />
        </section>
      </div>
    </div>
  );
}
