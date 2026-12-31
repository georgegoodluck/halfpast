import type { Metadata } from "next";
import Link from "next/link";
import { logIn } from "@/actions/auth";
import { AuthPage } from "@/components/auth-page";
import { Field } from "@/components/field";
import { ActionForm } from "@/components/form";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <AuthPage
      title="Log in"
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="link">
            Create your booking page
          </Link>
        </>
      }
    >
      <ActionForm action={logIn} submit="Log in">
        <Field label="Email">
          <input name="email" type="email" className="input" autoComplete="email" required />
        </Field>
        <Field label="Password">
          <input
            name="password"
            type="password"
            className="input"
            autoComplete="current-password"
            required
          />
        </Field>
      </ActionForm>
    </AuthPage>
  );
}
