import Link from "next/link";
import { openDemo } from "@/actions/auth";
import { ActionForm, TimezoneInput } from "@/components/form";
import { Logo } from "@/components/logo";

const HOUR = 84;
type Entry = { at: number; long: number; name: string; what: string; late?: boolean };
const SHEET: { name: string; color: number; entries: Entry[] }[] = [
  {
    name: "Mara",
    color: 0,
    entries: [
      { at: 0, long: 2, name: "Priya Nair", what: "Full colour" },
      { at: 2.5, long: 0.75, name: "Tom Hale", what: "Cut and finish" },
    ],
  },
  {
    name: "Theo",
    color: 1,
    entries: [
      { at: 0.25, long: 0.5, name: "Kofi Mensah", what: "Beard shape" },
      { at: 0.75, long: 0.75, name: "Lucas Weber", what: "Cut and finish" },
      { at: 1.5, long: 0.75, name: "You", what: "10:30, just booked", late: true },
      { at: 2.5, long: 0.5, name: "Dev Patel", what: "Beard shape" },
    ],
  },
];

/** A morning in the diary. The 10:30 gap fills as the page opens. */
function Morning() {
  return (
    <div className="card overflow-hidden text-ink shadow-xl" aria-hidden="true">
      <div className="grid grid-cols-[3.5rem_1fr_1fr] border-b border-line font-semibold">
        <span />
        {SHEET.map((column) => (
          <span key={column.name} className="flex items-center gap-2 border-l border-line p-3">
            <span
              className="size-3 rounded-full"
              style={{ background: `var(--p${column.color})` }}
            />
            {column.name}
          </span>
        ))}
      </div>
      <div className="my-3 grid grid-cols-[3.5rem_1fr_1fr]" style={{ height: HOUR * 3.4 }}>
        <div className="relative text-sm text-muted">
          {["09:00", "10:00", "11:00", "12:00"].map((label, i) => (
            <span
              key={label}
              className="absolute right-2 -translate-y-1/2"
              style={{ top: i * HOUR }}
            >
              {label}
            </span>
          ))}
        </div>
        {SHEET.map((column) => (
          <div key={column.name} className="relative border-l border-line">
            {[0, 1, 2, 3].map((hour) => (
              <div
                key={hour}
                className="absolute inset-x-0 border-t border-line"
                style={{ top: hour * HOUR }}
              />
            ))}
            {column.entries.map((entry) => (
              <div
                key={entry.at}
                className={`absolute inset-x-1 overflow-hidden rounded-md px-2 py-0.5 text-sm leading-tight ${entry.late ? "settle bg-mark text-on-mark" : "appointment"}`}
                style={
                  {
                    top: entry.at * HOUR,
                    height: entry.long * HOUR - 2,
                    "--person": `var(--p${column.color})`,
                  } as React.CSSProperties
                }
              >
                <span className="block truncate font-semibold">{entry.name}</span>
                <span className="block truncate">{entry.what}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const POINTS = [
  {
    title: "No double bookings",
    text: "Two people can tap the same time at the same moment. One gets it, the other is shown what's still free.",
  },
  {
    title: "Customers sort themselves out",
    text: "They book, move and cancel from a link. No account, no password, no phone call in the middle of a haircut.",
  },
  {
    title: "Everyone's day on one page",
    text: "Hours, breaks, holidays and clean-up time are all respected, and new bookings appear while you watch.",
  },
];

export default function HomePage() {
  return (
    <>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <Link href="/login" className="link">
          Log in
        </Link>
      </header>
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-8 pb-20 lg:grid-cols-[1.1fr_1fr] lg:pt-16">
          <div>
            <h1 className="text-5xl leading-[1.02] font-bold sm:text-6xl">
              Your half ten is booked. You didn't lift a finger.
            </h1>
            <p className="mt-6 max-w-prose text-xl text-muted">
              Halfpast gives a small business its own booking page and one clear diary for the whole
              team.
            </p>
            <div className="mt-8 flex flex-wrap items-start gap-3">
              <ActionForm action={openDemo} submit="Try the live demo">
                <TimezoneInput />
              </ActionForm>
              <Link href="/signup" className="btn">
                Create your booking page
              </Link>
            </div>
            <p className="mt-3 text-muted">
              The demo needs no sign-up. You get a salon of your own.
            </p>
          </div>
          <Morning />
        </section>
        <section className="border-t border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-3">
            {POINTS.map((point) => (
              <div key={point.title}>
                <h2 className="text-xl">{point.title}</h2>
                <p className="mt-2 text-muted">{point.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
