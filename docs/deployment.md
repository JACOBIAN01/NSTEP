# Deployment

The app deploys as a single Vercel project — one serverless function for the API, one static build for the client (see [ADR 0004](architecture-decision-record/0004-single-vercel-function-deployment.md)). `vercel.json` at the repo root defines both, plus the retry-sync cron job.

## Environment variables

Set these in the Vercel project's Environment Variables settings (never commit them — see `.env.example` for the full list with descriptions):

| Variable | Notes |
|---|---|
| `MONGODB_URI` | Atlas connection string, including the `nstep` database name in the path |
| `JWT_SECRET` | Long random string — generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `ADMIN_PASSWORD` | The single admin's login password |
| `GOOGLE_SHEETS_CLIENT_EMAIL` | Service account email |
| `GOOGLE_SHEETS_PRIVATE_KEY` | Service account private key (keep the literal `\n` sequences — the app un-escapes them at runtime) |
| `GOOGLE_SHEETS_SPREADSHEET_ID` | The MasterSheet's id |
| `CRON_SECRET` | Shared secret the retry-sync cron job authenticates with — generate the same way as `JWT_SECRET` |

`NODE_ENV=production` is set automatically by Vercel; it's what makes the auth cookie `Secure`.

## Google Sheets prerequisites

The service account (`GOOGLE_SHEETS_CLIENT_EMAIL`) needs **Editor** access on the target spreadsheet — share the sheet with that email directly. The spreadsheet needs two tabs already created with header rows: `Credentials` (`username`, `password`, `studentName`) and `BookingLog` (`bookingId`, `date`, `startHour`, `studentUsername`, `bookedAt`, `source`) — see [data-model.md](data-model.md).

## Deploying

1. Push to the branch Vercel is configured to deploy from (a manual `git push`, per this project's convention — see [CLAUDE.md](../CLAUDE.md)).
2. Vercel builds `client/` as a static site and `server/api/index.js` as the serverless function, per `vercel.json`.
3. Verify `GET /api/health` returns `{ "status": "ok" }` on the deployed URL.
4. Verify the cron job registered: Vercel dashboard → Project → Cron Jobs should show `/api/cron/retry-sync` on the schedule in `vercel.json`. Note: Vercel's Hobby plan restricts cron jobs to once per day regardless of the schedule string — the hourly schedule in `vercel.json` assumes a plan that supports it; adjust if needed.

## Pre-launch checklist

Before pointing real students at the deployed app:

- [ ] Remove the `teststudent` row from the `Credentials` tab (used throughout development/testing — see the "NSTEP MasterSheet reference" note) and confirm the `BookingLog` tab has no leftover test rows.
- [ ] Confirm the `nstep` MongoDB database is empty of test data (`slots`, `bookings`, `adminconfigs`, `syncfailures` collections) — the admin should start from a clean slate.
- [ ] Admin sets the real slot-hour template (`PUT /api/admin/slot-template`) before releasing any weekends.
- [ ] Confirm `CRON_SECRET` in Vercel matches nowhere else but the Vercel project config (it's the only credential this app exposes as a bearer token rather than a cookie).
- [ ] Populate the `Credentials` tab with real student rows.
