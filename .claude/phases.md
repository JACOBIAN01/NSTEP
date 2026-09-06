# Implementation Phases

Each phase does exactly one thing and requires explicit go-ahead before code is written. Do not start a phase until the previous one's status is `Done`. Update the `Status` column (`Pending` / `In Progress` / `Done`) as work proceeds — and keep the Progress Tracker below in sync with it on every status change.

## Progress Tracker

**28 / 28 done.** All phases complete.

Phase 13 originally bundled a bookings list into the slot grid, but no `Booking` model/data exists until Phase 16 — split into Phase 13 (slot grid only, buildable now) and a new Phase 17 (bookings view, once real booking data can exist). Everything from the old Phase 17 onward shifted up by one; total phase count became 25, then 27 once Phases 26-27 were added below (found during a pre-deploy readiness check: the `/auth/logout` and `/bookings/me` endpoints were built and tested, but no UI ever called them), then 28 once Phase 28 was added (a full security audit, whose fixes were implemented before the phase entry was written — recorded here retroactively per the Top Priority Rule that all work stays tracked).

| Group | Done | In Progress | Pending |
|---|---|---|---|
| Scaffold (1-4) | 1, 2, 3, 4 | — | — |
| Auth (5-8) | 5, 6, 7, 8 | — | — |
| Admin slot management (9-13) | 9, 10, 11, 12, 13 | — | — |
| Student booking (14-19) | 14, 15, 16, 17, 18, 19 | — | — |
| Google Sheets booking-log sync (20-22) | 20, 21, 22 | — | — |
| Tests (23-25) | 23, 24, 25 | — | — |
| Post-launch UX gaps (26-27) | 26, 27 | — | — |
| Security hardening (28) | 28 | — | — |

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
| 12 | Done | Admin UI: hour-template screen (add/remove hour blocks) | Changes persist and reflect in Phase 10's API |
| 13 | Done | Admin UI: slot grid (new `GET /api/admin/slots` list endpoint + a screen to toggle open/closed and see `bookedCount`/5 per slot) | Usable end-to-end from the browser |

## Student booking

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 14 | Done | List-open-slots endpoint: slots where `isOpenByAdmin: true`, grouped by date, with `bookedCount` | Correct output against seeded data |
| 15 | Done | Atomic booking transaction: `bookingService.bookSlot` — capacity-gated `findOneAndUpdate` + `Booking.create` in a transaction, join-existing-slot behavior, FULL/NOT_OPEN rejection | Manually hitting the same slot from two terminals simultaneously never exceeds 5 |
| 16 | Done | Booking API route: `POST /api/bookings` wired to Phase 15, typed error responses | Correct status codes/messages for success, full, not-open, already-booked |
| 17 | Done | Admin UI: bookings view (`GET /api/admin/bookings` + a list screen — student, slot date/hour, booked-at) | Shows real bookings created via Phase 16, end-to-end from the browser |
| 18 | Done | Student UI: slot list view with live capacity and FULL state | Renders real data from Phase 14 |
| 19 | Done | Student UI: book action with success/error feedback | A student can book a slot end-to-end through the browser |

## Google Sheets booking-log sync

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 20 | Done | Async booking-log append: `sheetsSyncService.appendBookingLog`, fired after transaction commit, never blocking the response | A booking appears in the BookingLog tab within seconds |
| 21 | Done | `sync_failures` recording: failed appends written to Mongo instead of thrown | A simulated Sheets failure doesn't affect the booking response, and a failure row is recorded |
| 22 | Done | Retry job: scheduled job (Vercel Cron) draining `sync_failures` | A previously failed sync succeeds on retry and is marked resolved |

## Tests

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 23 | Done | Unit tests: booking rules (empty slot, join under-capacity, reject full, reject unopened, reject double-booking) | Tests pass in isolation |
| 24 | Done | Concurrency test: parallel requests hammering one slot, asserting `bookedCount` never exceeds 5 and no duplicate student rows | Passes reliably across multiple runs |
| 25 | Done | Integration tests: auth, admin, and booking API routes against a test DB | Suite green |

## Post-launch UX gaps

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 26 | Done | Logout UI: a Logout action in both the admin nav and a new student nav, calling the already-built `/auth/logout` endpoints | Clicking Logout clears the session and redirects to the matching login page; a subsequent protected call is rejected |
| 27 | Done | Student UI: My Bookings view (`GET /bookings/me`, already built) — a new page + route + nav link | A student can navigate to My Bookings and see their own booked slots (date, hour, booked-at), with loading/empty/error states |

## Security hardening

Found during a full manual security audit (auth, authorization, input validation, secrets handling, error handling) requested ahead of deploy.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 28 | Done | Four fixes: (1) validate `:id` as an ObjectId in `setSlotOpenState` instead of letting a malformed id throw an uncaught Mongoose `CastError`; (2) return a clean `{id, date, startHour, endHour, isOpenByAdmin, bookedCount}` shape from `GET /admin/slots` and the toggle response instead of raw Mongoose documents; (3) compare `ADMIN_PASSWORD` and `CRON_SECRET` with a new constant-time `secureCompare` utility instead of plain `!==`; (4) format `bookedAt` timestamps in `Asia/Kolkata` instead of the viewer's local browser timezone | A malformed slot id returns 400, not 500; the slot response shape has no raw Mongo fields and the client/docs match it; `secureCompare` has its own unit tests; booked-at times render in IST regardless of viewer timezone. Full suite green (33/33), both lints clean, client build succeeds |
