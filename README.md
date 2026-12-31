# Halfpast

[![CI](https://github.com/georgegoodluck/appointment-booking/actions/workflows/ci.yml/badge.svg)](https://github.com/georgegoodluck/appointment-booking/actions/workflows/ci.yml)

Appointment booking for small businesses. Customers book, move and cancel from a link, and the team
shares one diary that cannot be double booked.

![The diary](docs/diary.png)

## Run it

You need Node 22, pnpm and Docker.

```sh
cp .env.example .env
docker compose up -d
pnpm install
pnpm db:migrate
pnpm dev
```

Open <http://localhost:3000> and choose **Try the live demo**. Every visitor gets a private salon with
a full diary, deleted after a day.

![Choosing a time](docs/book.png)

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
