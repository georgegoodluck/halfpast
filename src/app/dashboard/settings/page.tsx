import { saveSettings } from "@/actions/owner";
import { Field } from "@/components/field";
import { ActionForm, CopyButton } from "@/components/form";
import { formatDuration } from "@/lib/format";
import { appUrl } from "@/lib/manage-link";
import { requireBusiness } from "@/lib/session";

const names = new Intl.DisplayNames("en", { type: "currency" });

function Choices({
  name,
  value,
  options,
}: {
  name: string;
  value: number;
  options: [number, string][];
}) {
  const known = options.some(([minutes]) => minutes === value);
  return (
    <select name={name} className="input" defaultValue={value}>
      {!known && <option value={value}>{formatDuration(value)}</option>}
      {options.map(([minutes, label]) => (
        <option key={minutes} value={minutes}>
          {label}
        </option>
      ))}
    </select>
  );
}

export default async function SettingsPage() {
  const business = await requireBusiness();
  const link = appUrl(`/b/${business.slug}`);
  // The list leaves out some valid names, so keep the current one in it.
  const zones = [...new Set([...Intl.supportedValuesOf("timeZone"), "UTC", business.timezone])];

  return (
    <div className="max-w-4xl">
      <h1 className="mb-6 text-3xl">Settings</h1>
      <section className="card mb-6 flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="min-w-0">
          <h2 className="text-xl">Your booking page</h2>
          <a href={link} className="link break-all">
            {link}
          </a>
        </div>
        <CopyButton text={link} />
      </section>
      <ActionForm action={saveSettings} submit="Save settings" className="grid gap-6">
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Business</h2>
          <Field label="Name">
            <input name="name" className="input" defaultValue={business.name} required />
          </Field>
          <Field label="Page address" hint="Changing it breaks links you have already shared.">
            <input name="slug" className="input" defaultValue={business.slug} required />
          </Field>
          <Field label="Tagline">
            <input
              name="tagline"
              className="input"
              defaultValue={business.tagline}
              maxLength={160}
            />
          </Field>
          <Field label="Address">
            <input
              name="address"
              className="input"
              defaultValue={business.address}
              maxLength={160}
            />
          </Field>
          <Field label="Phone">
            <input name="phone" className="input" defaultValue={business.phone} maxLength={40} />
          </Field>
          <Field label="Currency" hint="Prices keep their numbers when you change this.">
            <select name="currency" className="input" defaultValue={business.currency}>
              {Intl.supportedValuesOf("currency").map((code) => (
                <option key={code} value={code}>
                  {code}, {names.of(code)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Time zone">
            <select name="timezone" className="input" defaultValue={business.timezone}>
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </Field>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Booking rules</h2>
          <Field label="Offer a start time every">
            <Choices
              name="slotStepMin"
              value={business.slotStepMin}
              options={[10, 15, 20, 30, 60].map((minutes) => [minutes, formatDuration(minutes)])}
            />
          </Field>
          <Field label="Shortest notice for a booking">
            <Choices
              name="minNoticeMin"
              value={business.minNoticeMin}
              options={[
                [0, "None"],
                [60, "1 hour"],
                [240, "4 hours"],
                [1440, "1 day"],
                [2880, "2 days"],
              ]}
            />
          </Field>
          <Field label="How many days ahead customers can book">
            <input
              name="maxDaysAhead"
              type="number"
              min="1"
              max="365"
              className="input"
              defaultValue={business.maxDaysAhead}
              required
            />
          </Field>
          <Field label="Customers can change or cancel until">
            <Choices
              name="changeCutoffMin"
              value={business.changeCutoffMin}
              options={[
                [0, "The start"],
                [120, "2 hours before"],
                [720, "12 hours before"],
                [1440, "1 day before"],
                [2880, "2 days before"],
              ]}
            />
          </Field>
          <Field label="Send reminders" hint="Applies to bookings made or moved from now on.">
            <Choices
              name="reminderLeadMin"
              value={business.reminderLeadMin}
              options={[
                [120, "2 hours before"],
                [1440, "1 day before"],
                [2880, "2 days before"],
              ]}
            />
          </Field>
        </section>
      </ActionForm>
    </div>
  );
}
