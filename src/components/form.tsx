"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import type { FormState } from "@/actions/forms";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** A form that keeps what was typed when the server finds a problem, and works before hydration. */
export function ActionForm({
  action,
  submit,
  children,
  className = "grid gap-4",
}: {
  action: Action;
  submit: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const [state, dispatch, pending] = useActionState(action, null);
  return (
    <form
      action={dispatch}
      onSubmit={(event) => {
        // React clears a form after its action runs. Dispatching by hand keeps the answers.
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => dispatch(form));
      }}
      className={className}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-main" disabled={pending}>
          {pending ? "One moment…" : submit}
        </button>
        <Outcome state={pending ? null : state} />
      </div>
    </form>
  );
}

export function Outcome({ state }: { state: FormState }) {
  if (state?.error) {
    return (
      <p role="alert" className="font-medium text-bad">
        {state.error}
      </p>
    );
  }
  return state?.saved ? (
    <p role="status" className="font-medium text-pine">
      Saved
    </p>
  ) : null;
}

/** Asks once more before doing something that can't be undone, without a browser dialog. */
export function ConfirmButton({
  action,
  label,
  question,
  confirm,
  keep = "Keep it",
}: {
  action: () => Promise<FormState>;
  label: string;
  question: string;
  confirm: string;
  keep?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [state, dispatch, pending] = useActionState(action, null);
  if (!asking) {
    return (
      <button type="button" className="btn" onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <form action={dispatch} className="grid w-full gap-3 rounded-lg bg-sunk p-4">
      <p className="font-medium">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn border-bad text-bad" disabled={pending}>
          {pending ? "One moment…" : confirm}
        </button>
        <button type="button" className="btn" onClick={() => setAsking(false)}>
          {keep}
        </button>
      </div>
      <Outcome state={state} />
    </form>
  );
}

/** Sends the visitor's own time zone along with a form. */
export function TimezoneInput() {
  const [zone, setZone] = useState("UTC");
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  return <input type="hidden" name="timezone" value={zone} />;
}

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}
