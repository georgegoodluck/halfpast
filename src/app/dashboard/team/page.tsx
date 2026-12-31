import { inArray } from "drizzle-orm";
import Link from "next/link";
import { addStaff } from "@/actions/owner";
import { Field } from "@/components/field";
import { ActionForm } from "@/components/form";
import { getDb } from "@/db/client";
import { workingHours } from "@/db/schema";
import { listStaff } from "@/lib/diary";
import { requireBusiness } from "@/lib/session";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function TeamPage() {
  const business = await requireBusiness();
  const team = await listStaff(getDb(), business.id);
  const hours = await getDb()
    .select()
    .from(workingHours)
    .where(
      inArray(
        workingHours.staffId,
        team.map((person) => person.id),
      ),
    );

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div>
        <h1 className="mb-6 text-3xl">Team</h1>
        <ul className="card divide-y divide-line">
          {team.map((person) => {
            const days = new Set(
              hours.filter((row) => row.staffId === person.id).map((row) => row.weekday),
            );
            return (
              <li key={person.id}>
                <Link
                  href={`/dashboard/team/${person.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-sunk"
                >
                  <span className="flex items-center gap-3">
                    <span
                      className="size-4 rounded-full"
                      style={{ background: `var(--p${person.color})` }}
                    />
                    <span>
                      <span className="block text-lg font-semibold">
                        {person.name}
                        {!person.active && " (not taking bookings)"}
                      </span>
                      <span className="block text-muted">{person.title}</span>
                    </span>
                  </span>
                  <span className="flex gap-1 text-sm">
                    {DAYS.map((name, i) => (
                      <span
                        key={name}
                        className={`rounded px-1.5 py-0.5 ${days.has(i + 1) ? "bg-sunk font-semibold" : "text-muted line-through"}`}
                      >
                        {name}
                      </span>
                    ))}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <section className="card h-fit p-5">
        <h2 className="mb-4 text-xl">Add a person</h2>
        <ActionForm action={addStaff} submit="Add person">
          <Field label="Name" hint="They start with Monday to Friday, 09:00 to 17:00.">
            <input name="name" className="input" required maxLength={80} />
          </Field>
        </ActionForm>
      </section>
    </div>
  );
}
