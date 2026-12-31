import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center justify-items-start gap-4 px-5">
      <Logo />
      <h1 className="text-3xl">There's nothing at this address</h1>
      <p className="text-lg text-muted">
        Check the link for missing characters. If it came in a message, open it from there again.
      </p>
    </main>
  );
}
