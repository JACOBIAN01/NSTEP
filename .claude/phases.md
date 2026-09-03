# Implementation Phases

Each phase does exactly one thing and requires explicit go-ahead before code is written. Do not start a phase until the previous one's status is `Done`. Update the `Status` column (`Pending` / `In Progress` / `Done`) as work proceeds — and keep the Progress Tracker below in sync with it on every status change.

## Progress Tracker

**11 / 24 done.** Current: **Phase 12** (Admin UI: hour-template screen) — In Progress.

| Group | Done | In Progress | Pending |
|---|---|---|---|
| Scaffold (1-4) | 1, 2, 3, 4 | — | — |
| Auth (5-8) | 5, 6, 7, 8 | — | — |
| Admin slot management (9-13) | 9, 10, 11 | 12 | 13 |
| Student booking (14-18) | — | — | 14, 15, 16, 17, 18 |
| Google Sheets booking-log sync (19-21) | — | — | 19, 20, 21 |
| Tests (22-24) | — | — | 22, 23, 24 |

## Scaffold

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 1 | Done | Repo & tooling scaffold: `client/` (Vite+React+Tailwind) and `server/` (Express) package.json's, folder structure, `.env.example`, lint/format config | `npm install` succeeds in both, nothing wired yet |
| 2 | Done | MongoDB connection: `server/src/config/db.js` singleton using `MONGODB_URI` | Server boots and logs a successful Mongo connection |
| 3 | Done | Google Sheets client: `server/src/config/sheetsClient.js` singleton using service-account env vars | A one-off script reads a test row from the Credentials sheet |
| 4 | Done | Vercel serverless entrypoint: wrap the Express app for a single Vercel function; `vercel.json` routes to it and the static client build | `vercel dev` serves both the client and a health-check API route |

## Auth

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 5 | Done | Admin login: env-var password check, JWT issuance (`role: admin`), httpOnly cookie | Admin can log in via API and receives a valid cookie |
| 6 | Done | Student login: Sheets credential lookup (`sheetsSyncService.verifyCredentials`), JWT issuance (`role: student`), httpOnly cookie | A student row in the sheet can log in; wrong password is rejected |
| 7 | Done | Auth middleware: `authGuard` (valid JWT required) and `adminGuard` (role check), JWT verify/expiry handling | Protected route returns 401 with no cookie, 403 for wrong role |
| 8 | Done | Logout: clear-cookie endpoint for both roles | Cookie cleared; subsequent protected call is rejected |

## Admin slot management

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 9 | Done | Slot & AdminConfig models: Mongoose schemas for `slots` and `admin_config` with the indexes from data-model.md | Schemas match the doc, indexes confirmed via `db.collection.getIndexes()` |
| 10 | Done | Slot-hour template CRUD: service + routes for admin to define/edit the hour-block template | Admin can GET/PUT the template via API |
| 11 | Done | Weekend/slot release logic: generate slot docs from the template for upcoming weekends, toggle `isOpenByAdmin` per date+hour | Admin can open "the next 4 weekends" and they appear as bookable-eligible |
| 12 | In Progress | Admin UI: hour-template screen (add/remove hour blocks) | Changes persist and reflect in Phase 10's API |
| 13 | Pending | Admin UI: slot grid + bookings view (toggle open/closed, see `bookedCount`/5, bookings list) | Usable end-to-end from the browser |

## Student booking

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 14 | Pending | List-open-slots endpoint: slots where `isOpenByAdmin: true`, grouped by date, with `bookedCount` | Correct output against seeded data |
| 15 | Pending | Atomic booking transaction: `bookingService.bookSlot` — capacity-gated `findOneAndUpdate` + `Booking.create` in a transaction, join-existing-slot behavior, FULL/NOT_OPEN rejection | Manually hitting the same slot from two terminals simultaneously never exceeds 5 |
| 16 | Pending | Booking API route: `POST /api/bookings` wired to Phase 15, typed error responses | Correct status codes/messages for success, full, not-open, already-booked |
| 17 | Pending | Student UI: slot list view with live capacity and FULL state | Renders real data from Phase 14 |
| 18 | Pending | Student UI: book action with success/error feedback | A student can book a slot end-to-end through the browser |

## Google Sheets booking-log sync

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 19 | Pending | Async booking-log append: `sheetsSyncService.appendBookingLog`, fired after transaction commit, never blocking the response | A booking appears in the BookingLog tab within seconds |
| 20 | Pending | `sync_failures` recording: failed appends written to Mongo instead of thrown | A simulated Sheets failure doesn't affect the booking response, and a failure row is recorded |
| 21 | Pending | Retry job: scheduled job (Vercel Cron) draining `sync_failures` | A previously failed sync succeeds on retry and is marked resolved |

## Tests

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 22 | Pending | Unit tests: booking rules (empty slot, join under-capacity, reject full, reject unopened, reject double-booking) | Tests pass in isolation |
| 23 | Pending | Concurrency test: parallel requests hammering one slot, asserting `bookedCount` never exceeds 5 and no duplicate student rows | Passes reliably across multiple runs |
| 24 | Pending | Integration tests: auth, admin, and booking API routes against a test DB | Suite green |
