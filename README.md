# Halfpast

[![CI](https://github.com/georgegoodluck/halfpast/actions/workflows/ci.yml/badge.svg)](https://github.com/georgegoodluck/halfpast/actions/workflows/ci.yml)

**Appointment booking for small businesses.** Customers book, move and cancel from a link. The team
shares one diary that cannot be double booked, however many people tap the same time at once.

**[Try the live demo](https://halfpast-topaz.vercel.app)**. One click, no sign-up, and you get a salon of your own.

Built with Next.js 16, React 19, TypeScript, Postgres, Drizzle and Tailwind CSS 4.

![The diary: a column per person, with the current time marked](docs/diary.png)

## What it does

**For customers**

- Pick a service, a person or "anyone free", and a time, with no account
- Move or cancel from a private link, and add the visit to a calendar
- If someone else takes the time first, see what is still free without typing anything again

**For the business**

- A live diary with a column per person, and search across all bookings
- Weekly hours, breaks, time off, and clean-up time between appointments
- Phone and walk-in bookings, no-shows, and prices in any currency
- Confirmations and reminders, with a page that shows every message sent and waiting

**For anyone trying it**

- One click opens a private demo salon with a full diary, deleted after a day

![On a phone: the booking page, choosing a time, and the diary](docs/phone.png)

## Run it

You need Node 24, pnpm and Docker.

```sh
cp .env.example .env
docker compose up -d
pnpm install
pnpm db:migrate
pnpm dev
```

Open <http://localhost:3000> and choose **Try the live demo**. No email is sent unless you set it up.

## How it works

```mermaid
flowchart LR
  C[Customer] --> N[Next.js]
  O[Owner] --> N
  N -->|booking + messages,<br/>one transaction| P[(Postgres)]
  S[Scheduler,<br/>every 15 min] --> T[/api/tasks/]
  T -->|claim due messages| P
  T --> E[Email]
```

| Where                     | What                                                         |
| ------------------------- | ------------------------------------------------------------ |
| `src/lib/slots.ts`        | Free times for one person on one day. Pure, no database      |
| `src/lib/availability.ts` | Joins hours, bookings and time off for the whole team        |
| `src/lib/booking.ts`      | Books, moves and cancels                                     |
| `src/lib/messages.ts`     | Outbox: confirmations, reminders, retries                    |
| `src/actions`             | Server actions. Each one checks who is asking                |
| `migrations`              | SQL, including the constraint that rules out double bookings |

## Design decisions

**Postgres decides who gets a time.** Checking for a free slot and then inserting leaves a gap in which
someone else can book. An exclusion constraint closes it: Postgres refuses two overlapping ranges for
one person, whichever server or script tries.

```sql
EXCLUDE USING gist (staff_id WITH =, tstzrange(starts_at, blocked_until, '[)') WITH &&)
  WHERE (status <> 'cancelled')
```

**A row lock in front of it.** The constraint alone is correct but slow under a rush: racing inserts of
overlapping times deadlock, and Postgres takes a second to notice each one. Bookings for one person
queue on that person's row instead, which takes milliseconds. Changes to hours and time off use the
same lock, so a holiday can't be added over a booking being made.

**Opening hours are wall-clock times.** They are stored as minutes after midnight and turned into
instants for each date, so 09:00 stays 09:00 when the clocks change. Bookings are stored as instants.

**Messages are written with the booking.** They go into an outbox in the same transaction, so a crash
can't lose a confirmation. Workers claim rows with `SKIP LOCKED`, a claim runs out after ten minutes,
and a reminder is checked again just before it goes: a cancelled visit is never announced.

**Customers have no account.** The link in their message carries an HMAC signature of the booking id,
so nothing secret is stored and a changed link opens nothing.

**A double click is one booking.** The form carries a key made in the browser, unique per business.

**Businesses are kept apart twice.** Every query filters by the signed-in business, and composite
foreign keys stop the database linking one business's staff to another's bookings.

## Limits

- One owner login per business. Staff don't have their own.
- Prices are shown but payments aren't taken.
- Reminders can be up to about 15 minutes late on Vercel's free plan, plus its start window.
- Email only. No text messages.

## Tests

```sh
docker compose exec postgres createdb -U postgres halfpast_test
pnpm test                          # rules, races, reminders, time zones
pnpm build && pnpm test:e2e        # real browsers against a production build
```

The tests race 50 customers for one time, kill a worker halfway through a message, and check opening
hours on the days the clocks change.

## Hosting

See [docs/deploy.md](docs/deploy.md).

## License

[Apache 2.0](LICENSE)
