import type { z } from "zod";

export type FormState = { error?: string; saved?: boolean; taken?: boolean } | null;

/** Reads a form with a schema, or returns the first problem in words the person can act on. */
export function readForm<T extends z.ZodType>(schema: T, form: FormData) {
  const result = schema.safeParse(Object.fromEntries(form));
  if (result.success) return { data: result.data as z.output<T>, error: null };
  return { data: null, error: result.error.issues[0]?.message ?? "Check the form and try again." };
}
