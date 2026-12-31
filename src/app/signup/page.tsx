import type { Metadata } from "next";
import Link from "next/link";
import { signUp } from "@/actions/auth";
import { AuthPage } from "@/components/auth-page";
import { Field } from "@/components/field";
import { ActionForm, TimezoneInput } from "@/components/form";

export const metadata: Metadata = { title: "Create your booking page" };

export default function SignupPage() {
  return (
    <AuthPage
      title="Create your booking page"
      footer={
        <>
          Already have one?{" "}
          <Link href="/login" className="link">
            Log in
          </Link>
        </>
      }
    >
      <ActionForm action={signUp} submit="Create booking page">
        <TimezoneInput />
        <Field label="Business name">
          <input
            name="businessName"
            className="input"
            autoComplete="organization"
            required
            maxLength={80}
          />
        </Field>
        <Field label="Your name">
          <input name="name" className="input" autoComplete="name" required maxLength={80} />
        </Field>
        <Field label="Email">
          <input name="email" type="email" className="input" autoComplete="email" required />
        </Field>
        <Field label="Password" hint="At least 10 characters.">
          <input
            name="password"
            type="password"
            className="input"
            autoComplete="new-password"
            minLength={10}
            required
          />
        </Field>
      </ActionForm>
    </AuthPage>
  );
}
