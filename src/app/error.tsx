"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center justify-items-start gap-4 px-5">
      <h1 className="text-3xl">Something went wrong on our side</h1>
      <p className="text-lg text-muted">Try again. If it keeps happening, wait a minute first.</p>
      <button type="button" className="btn btn-main" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
