"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import type { FormState } from "@/actions/forms";
import { formatDayTime } from "@/lib/format";
import { Picker, type PickerProps } from "./picker";

export function MoveForm({
  picker,
  action,
}: {
  picker: PickerProps;
  action: (state: FormState, form: FormData) => Promise<FormState>;
}) {
  const [start, setStart] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [state, dispatch, pending] = useActionState(action, null);

  useEffect(() => {
    if (!state?.taken) return;
    setStart(null);
    setRefreshKey((count) => count + 1);
  }, [state]);

  return (
    <div className="grid gap-6">
      {state?.error && start === null && (
        <p role="alert" className="rounded-lg bg-mark px-4 py-3 font-medium text-on-mark">
          {state.error}
        </p>
      )}
      <Picker {...picker} value={start} onChange={setStart} refreshKey={refreshKey} />
      {start !== null && (
        <button
          type="button"
          className="btn btn-main justify-self-start"
          disabled={pending}
          onClick={() => {
            const form = new FormData();
            form.set("startsAt", String(start));
            startTransition(() => dispatch(form));
          }}
        >
          {pending ? "Moving…" : `Move to ${formatDayTime(start, picker.timezone)}`}
        </button>
      )}
    </div>
  );
}
