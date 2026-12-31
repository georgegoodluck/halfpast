import { Logo } from "./logo";

export function AuthPage({
  title,
  children,
  footer,
}: {
  title: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <Logo />
      <h1 className="mt-10 mb-6 text-3xl">{title}</h1>
      <div className="card p-6">{children}</div>
      <p className="mt-6">{footer}</p>
    </main>
  );
}
