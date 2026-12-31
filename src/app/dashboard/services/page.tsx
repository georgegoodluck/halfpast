import Link from "next/link";
import { saveService, setServiceActive } from "@/actions/owner";
import { Field } from "@/components/field";
import { ActionForm } from "@/components/form";
import { getDb } from "@/db/client";
import { listServices } from "@/lib/diary";
import { currencyDigits, formatDuration, formatMoney } from "@/lib/format";
import { requireBusiness } from "@/lib/session";

export default async function ServicesPage({ searchParams }: PageProps<"/dashboard/services">) {
  const business = await requireBusiness();
  const { currency } = business;
  const menu = await listServices(getDb(), business.id);
  const wanted = (await searchParams).edit;
  const editing = menu.find((service) => service.id === wanted);
  const digits = currencyDigits(currency);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div>
        <h1 className="mb-6 text-3xl">Services</h1>
        {menu.length === 0 ? (
          <p className="card p-6">
            Add the first thing people can book. Your booking page opens as soon as it's saved.
          </p>
        ) : (
          <ul className="card divide-y divide-line">
            {menu.map((service) => (
              <li
                key={service.id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4"
              >
                <div className={service.active ? "" : "text-muted"}>
                  <p className="text-lg font-semibold">
                    {service.name}
                    {!service.active && " (hidden)"}
                  </p>
                  <p className="text-muted">
                    {formatDuration(service.durationMin)}
                    {service.bufferMin > 0 && ` plus ${service.bufferMin} min after`},{" "}
                    {formatMoney(service.priceMinor, currency)}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <Link
                    href={`/dashboard/services?edit=${service.id}`}
                    className="link"
                    aria-label={`Edit ${service.name}`}
                  >
                    Edit
                  </Link>
                  <form action={setServiceActive.bind(null, service.id, !service.active)}>
                    <button type="submit" className="link">
                      {service.active ? "Hide" : "Show"}
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <section className="card h-fit p-5">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-xl">{editing ? "Edit service" : "Add a service"}</h2>
          {editing && (
            <Link href="/dashboard/services" className="link">
              Close
            </Link>
          )}
        </div>
        <ActionForm
          key={`${editing?.id ?? "new"}-${menu.length}`}
          action={saveService}
          submit={editing ? "Save service" : "Add service"}
        >
          <input type="hidden" name="id" value={editing?.id ?? ""} />
          <Field label="Name">
            <input
              name="name"
              className="input"
              defaultValue={editing?.name}
              required
              maxLength={80}
            />
          </Field>
          <Field label="Description">
            <input
              name="description"
              className="input"
              defaultValue={editing?.description}
              maxLength={200}
            />
          </Field>
          <Field label={`Price (${currency})`}>
            <input
              name="price"
              type="number"
              min="0"
              step={10 ** -digits}
              className="input"
              defaultValue={editing ? editing.priceMinor / 10 ** digits : ""}
              required
            />
          </Field>
          <Field label="Length in minutes">
            <input
              name="durationMin"
              type="number"
              min="5"
              max="720"
              className="input"
              defaultValue={editing?.durationMin ?? 30}
              required
            />
          </Field>
          <Field
            label="Buffer after, in minutes"
            hint="Time to clean up or reset. Customers don't see it."
          >
            <input
              name="bufferMin"
              type="number"
              min="0"
              max="240"
              className="input"
              defaultValue={editing?.bufferMin ?? 0}
              required
            />
          </Field>
        </ActionForm>
      </section>
    </div>
  );
}
