"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import type { FormState } from "@/actions/forms";
import { formatDayTime } from "@/lib/format";
import { Field } from "./field";
import { Picker, type PickerProps } from "./picker";

type Props = {
  picker: PickerProps;
  service: { id: string; name: string };
  people: { id: string; name: string; title: string }[];
  action: (state: FormState, form: FormData) => Promise<FormState>;
  /** Owners can leave out contact details, for example for a walk-in. */
  asOwner?: boolean;
};

export function BookingFlow({ picker, service, people, action, asOwner = false }: Props) {
  const [staffId, setStaffId] = useState("");
  const [start, setStart] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [key, setKey] = useState("");
  const [state, dispatch, pending] = useActionState(action, null);
  const details = useRef<HTMLHeadingElement>(null);

  // One key per visit to this form. Sending the form twice then makes one booking.
  useEffect(() => setKey(crypto.randomUUID()), []);

  useEffect(() => {
    if (!state?.taken) return;
    setStart(null);
    setRefreshKey((count) => count + 1);
  }, [state]);

  function choose(next: number | null) {
    const first = start === null && next !== null;
    setStart(next);
    if (first) {
      requestAnimationFrame(() =>
        details.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
      );
    }
  }

  return (
    <div className="grid gap-10">
      {people.length > 1 && (
        <section>
          <h2 className="mb-3 text-xl">Who with?</h2>
          <div className="flex flex-wrap gap-2">
            {[{ id: "", name: "Anyone free", title: "" }, ...people].map((person) => (
              <button
                key={person.id}
                type="button"
                aria-pressed={staffId === person.id}
                onClick={() => {
                  setStaffId(person.id);
                  setStart(null);
                }}
                className="choice min-h-11 px-4 py-2 text-left"
              >
                {person.name}
                {person.title && (
                  <span className="block text-sm font-normal opacity-75">{person.title}</span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-xl">When?</h2>
        {state?.taken && start === null && (
          <p role="alert" className="mb-4 rounded-lg bg-mark px-4 py-3 font-medium text-on-mark">
            {state.error}
          </p>
        )}
        <Picker
          {...picker}
          staffId={staffId}
          value={start}
          onChange={choose}
          refreshKey={refreshKey}
        />
      </section>

      {/* Kept on the page while hidden, so losing a time never loses what was typed. */}
      <section hidden={start === null}>
        <h2 ref={details} className="mb-1 text-xl">
          {asOwner ? "Who is it for?" : "Your details"}
        </h2>
        <p className="mb-4 text-muted">
          {service.name}
          {start !== null && `, ${formatDayTime(start, picker.timezone)}`}
        </p>
        <form
          className="grid max-w-xl gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            startTransition(() => dispatch(form));
          }}
        >
          <input type="hidden" name="serviceId" value={service.id} />
          <input type="hidden" name="staffId" value={staffId} />
          <input type="hidden" name="startsAt" value={start ?? ""} />
          <input type="hidden" name="idempotencyKey" value={key} />
          <Field label="Name">
            <input name="name" className="input" autoComplete={asOwner ? "off" : "name"} required />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={asOwner ? "Email (optional)" : "Email"}>
              <input
                name="email"
                type="email"
                className="input"
                autoComplete={asOwner ? "off" : "email"}
                required={!asOwner}
              />
            </Field>
            <Field label="Phone (optional)">
              <input
                name="phone"
                type="tel"
                className="input"
                autoComplete={asOwner ? "off" : "tel"}
              />
            </Field>
          </div>
          <Field label="Note (optional)">
            <textarea name="note" rows={2} maxLength={500} className="input" />
          </Field>
          {state?.error && !state.taken && (
            <p role="alert" className="font-medium text-bad">
              {state.error}
            </p>
          )}
          <button
            type="submit"
            className="btn btn-main justify-self-start"
            disabled={pending || key === ""}
          >
            {pending ? "Booking…" : "Book appointment"}
          </button>
        </form>
      </section>
    </div>
  );
}
