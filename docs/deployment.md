# Deployment

The app deploys as a single Vercel project — one serverless function for the API, one static build for the client (see [ADR 0004](architecture-decision-record/0004-single-vercel-function-deployment.md)). `vercel.json` at the repo root defines both, plus the retry-sync cron job.

## Environment variables

Set these in the Vercel project's Environment Variables settings (never commit them — see `.env.example` for the full list with descriptions):

| Variable | Notes |
|---|---|
| `MONGODB_URI` | Atlas connection string, including the `nstep` database name in the path |
| `JWT_SECRET` | Long random string — generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `ADMIN_PASSWORD` | **No longer gates admin login** — administrators are rows in the `Admin` sheet tab. Kept only as the seed value `scripts/setupSheets.js` writes, so it can be omitted in Vercel entirely. |
| `GOOGLE_SHEETS_CLIENT_EMAIL` | Service account email |
| `GOOGLE_SHEETS_PRIVATE_KEY` | Service account private key (keep the literal `\n` sequences — the app un-escapes them at runtime) |
| `GOOGLE_SHEETS_SPREADSHEET_ID` | The MasterSheet's id |
| `CRON_SECRET` | Shared secret the retry-sync cron job authenticates with — generate the same way as `JWT_SECRET` |

`NODE_ENV=production` is set automatically by Vercel; it's what makes the auth cookie `Secure`.

## Google Sheets prerequisites

The service account (`GOOGLE_SHEETS_CLIENT_EMAIL`) needs **Editor** access on the target spreadsheet — share the sheet with that email directly.

The spreadsheet needs four tabs. Run `node scripts/setupSheets.js` from `server/` to create any that are missing and write every header row; it is safe to re-run and never overwrites existing data. Column lists are in [data-model.md](data-model.md).

| Tab | Purpose |
|---|---|
| `Students` | The student directory (`A:D`, admin-populated) plus VIVA attendance and marks (`E:T`, written by the app) |
| `Credentials` | Generated logins — one row per `User ID`, produced by `scripts/generateCredentials.js` |
| `Admin` | Administrator logins, read live on every admin login |
| `BookingLog` | Async mirror of bookings |

**Sheet access is login access.** Passwords for all students and administrators are stored in plaintext in this spreadsheet, so anyone who can view it can sign in as anyone. Restrict sharing to the people who genuinely need it before generating credentials.

### One-time credential generation

With the `Students` tab populated, run `node scripts/generateCredentials.js` from `server/`. It appends one credential row per `User ID` with a random 8-character password.

It is idempotent: an existing username means that student is already credentialed, so a re-run appends nothing and **rotates no live password**. Run `--dry-run` first to see the count without writing.

## Deploying

1. Push to the branch Vercel is configured to deploy from (a manual `git push`, per this project's convention — see [CLAUDE.md](../CLAUDE.md)).
2. Vercel builds `client/` as a static site and `server/api/index.js` as the serverless function, per `vercel.json`.
3. Verify `GET /api/health` returns `{ "status": "ok" }` on the deployed URL.
4. Verify the cron job registered: Vercel dashboard → Project → Cron Jobs should show `/api/cron/retry-sync` on the schedule in `vercel.json`. The schedule is `0 0 * * *` (once daily, midnight UTC) because Vercel's Hobby plan rejects anything more frequent than once a day — Vercel's own deploy check blocks a build outright if the cron expression would fire more than once daily. This only delays how quickly a failed `BookingLog` mirror write gets retried (see [ADR 0005](architecture-decision-record/0005-async-best-effort-sheets-sync.md)); it never affects booking correctness, since MongoDB is the source of truth. On a plan that supports more frequent crons, this can be tightened (e.g. hourly, `0 * * * *`).

## One-off migrations

Mongoose creates a missing index on its own but never drops one the schema no longer declares, so these are manual, run once against the target database. Each is safe to re-run.

| Script | Why |
|---|---|
| `node server/scripts/migrateSlotStartMinute.js` | Drops the superseded `(date, startHour)` unique index on `slots`. Left in place it rejects a 10:15 slot on a date that already has 10:00, so quarter-hour start times silently fail to release. Slot documents themselves need no backfill — `startMinute` defaults to `0`, which is what every existing slot already meant. |

## Pre-launch checklist

Before pointing real students at the deployed app:

- [ ] Add at least one real administrator row to the `Admin` tab. **Admin login reads only the sheet**, so an empty tab means nobody can sign in.
- [ ] Remove the `testadmin` row from the `Admin` tab, and the `teststudent` rows from both `Credentials` and `Students` (all three are test fixtures written by `setupSheets.js`). Note the integration suite authenticates with them, so remove them only once you are done running tests against this spreadsheet.
- [ ] Confirm the `BookingLog` tab has no leftover test rows, and that no real student row has stray marks in `Students!E:T` from testing.
- [ ] Confirm the `nstep` MongoDB database is empty of test data (`slots`, `bookings`, `adminconfigs`, `syncfailures` collections) — the admin should start from a clean slate.
- [ ] Confirm `CRON_SECRET` in Vercel matches nowhere else but the Vercel project config (it's the only credential this app exposes as a bearer token rather than a cookie).
- [ ] Run any pending one-off migration above against the production database.
- [ ] Confirm every student in `Students` has a `Credentials` row (re-run `generateCredentials.js` — it will report `created 0` when complete).
