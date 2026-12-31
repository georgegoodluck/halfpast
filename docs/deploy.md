# Hosting on Vercel

Halfpast fits Vercel's free Hobby plan and Neon's free Postgres plan. Hobby is for personal,
non-commercial use, so a real business would need a paid plan.

1. **Import the repository.** In Vercel, choose **Add New, Project** and pick this repository. Don't
   deploy yet.
2. **Add the database.** In the project's **Storage** tab, create a Neon Postgres database and connect
   it. That sets `DATABASE_URL` (pooled, used by the app) and `DATABASE_URL_UNPOOLED` (direct, used by
   migrations).
3. **Add two secrets** under **Settings, Environment Variables**. Make each one with
   `openssl rand -hex 32`.

   | Name          | What it does                                                         |
   | ------------- | -------------------------------------------------------------------- |
   | `APP_SECRET`  | Signs customers' manage links. Changing it breaks links already sent |
   | `CRON_SECRET` | Lets only Vercel's scheduler call `/api/tasks`                       |

4. **Deploy.** The build runs new migrations first, then builds the app.

Every push to `main` then deploys. `vercel.json` schedules `/api/tasks` every 15 minutes, which is the
shortest interval on Hobby. It sends due reminders, retries failed messages and deletes old demos.

## Your own domain

Add it under **Settings, Domains**, then set `APP_URL` to it, for example `https://halfpast.example`.
Links in messages use this address.

## Sending real email

Without email settings the app is in test mode: messages are written and shown in the dashboard, but
nobody receives them. To send, verify a domain with [Resend](https://resend.com) and set
`RESEND_API_KEY` and `EMAIL_FROM`, such as `Halfpast <bookings@halfpast.example>`. Demo salons never
send, whatever the settings.

## Previews

Preview deployments run migrations too. Give them their own database, which Neon's Vercel integration
can do with a branch per preview, or turn previews off.
