# Implementation Phases

Each phase does exactly one thing and requires explicit go-ahead before code is written. Do not start a phase until the previous one's status is `Done`. Update the `Status` column (`Pending` / `In Progress` / `Done`) as work proceeds — and keep the Progress Tracker below in sync with it on every status change.

## Progress Tracker

**56 / 57 done.** Phase 57 (reconciling `ui-ux.md` with the delivered system) is being handled by the user.

Phase 13 originally bundled a bookings list into the slot grid, but no `Booking` model/data exists until Phase 16 — split into Phase 13 (slot grid only, buildable now) and a new Phase 17 (bookings view, once real booking data can exist). Everything from the old Phase 17 onward shifted up by one; total phase count became 25, then 27 once Phases 26-27 were added below (found during a pre-deploy readiness check: the `/auth/logout` and `/bookings/me` endpoints were built and tested, but no UI ever called them), then 28 once Phase 28 was added (a full security audit, whose fixes were implemented before the phase entry was written — recorded here retroactively per the Top Priority Rule that all work stays tracked), then 38 once Phases 29-38 were added below (a full admin slot-management redesign: an arbitrary-date-range "Calendly-style" release flow replacing the rigid weekend/weekNumber model, plus a batch-scoped one-booking-per-release limit and matching student UI, approved via plan mode), then 44 once Phases 39-44 were added below (admin deletion of a released slot, cascading to its bookings), then 47 once Phases 45-47 were added below (extending that cascade to the BookingLog sheet, reversing Phase 44's decision to leave the mirror untouched — requested directly after the stale rows were seen in the sheet), then 57 once Phases 48-57 were added below (a visual system pass over the whole client: design tokens, a shared component kit, and an app shell, then applied to all six pages).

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
| Slot release redesign (29-38) | 29, 30, 31, 32, 33, 34, 35, 36, 37, 38 | — | — |
| Admin slot deletion (39-44) | 39, 40, 41, 42, 43, 44 | — | — |
| Booking-log cleanup on deletion (45-47) | 45, 46, 47 | — | — |
| Visual system (48-57) | 48, 49, 50, 51, 52, 53, 54, 55, 56 | — | 57 (user-owned) |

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

## Slot release redesign

Replaces the rigid "weekend-only, weekNumber-counted, next-N-weekends" admin flow with an arbitrary-date-range, Calendly-style release, and scopes the one-booking-per-student rule to a single release ("batch") instead of a per-slot rule — a student can book again in a future, different release. Full design in the approved plan; see the new ADR (Phase 38) once written.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 29 | Done | Data model: `Slot` gains `batchId` (drops `weekNumber`), `Booking` gains `batchId` with its unique index moved to `(batchId, studentUsername)`, `AdminConfig.type` enum becomes `['slot_release']` | Schemas match the plan; no other code changed yet, so nothing should break that didn't already depend on the old fields |
| 30 | Done | `slotService.js`: remove anchor/weekend/template logic (`ANCHOR_SATURDAY`, `addDays`, `weekendDatesFor`, `getSlotHourTemplate`, `setSlotHourTemplate`, `releaseNextWeekends`, module-level `validateHourBlocks`); add `todayIST`, `validateDay`, `createSlots` (with the E11000-retry safety net for overlapping concurrent releases) | `createSlots({days, changedBy})` creates the right `Slot` docs sharing one `batchId`, rejects bad input before writing anything, and survives two concurrent overlapping calls without an uncaught error or a duplicate slot |
| 31 | Done | `slotService.listOpenSlots` becomes student-aware: adds the `status` field (`bookedByMe` / `blockedByOtherBooking` / `full` / `open`), keeping `batchId` internal | Correct `status` per slot for a student with no booking, one booking in the batch, and no relation to the batch at all |
| 32 | Done | `bookingService.bookSlot`: stamp `batchId` onto the created `Booking`; reword the duplicate-key error message | A new booking's `batchId` matches its slot's; the reworded message still uses `409 ALREADY_BOOKED` |
| 33 | Done | Routes: remove `GET`/`PUT /admin/slot-template`, rewrite `POST /admin/slots/release` for the new `{days}` contract, wire `req.user.username` into `GET /slots` | The old template routes 404; a `{days}` release call returns `{batchId, slotCount}`; `GET /slots` responses carry `status` |
| 34 | Done | Client: retire the old flow — delete `AdminSlotTemplate.jsx`, its route, its nav link, and fix `AdminLogin`'s post-login redirect | The old page/route/link are gone; admin login lands on `/admin/slots` |
| 35 | Done | Client: `AdminSlotGrid.jsx`'s new Calendly-style date-range + bulk/per-day hour-block form | Admin can pick a start/end date, choose bulk or per-day hours, submit, and see the resulting slots in the table below |
| 36 | Done | Client: `BookSlot.jsx`'s four-state status rendering (open/full/bookedByMe/blockedByOtherBooking) | A student sees "Booked" on their own slot (no button) and "Unavailable" (disabled) on any other same-batch slot |
| 37 | Done | Tests: new and updated unit + integration coverage for everything above | Full suite green, including new batch-scoping and status-field cases |
| 38 | Done | Documentation: `CLAUDE.md`, product-requirements, data-model, api-spec, architecture, new ADR 0006, ADR 0003's update, `.claude/rules/*`, README, deployment.md | Docs describe only the new model; no stale weekNumber/Saturday-Sunday/slot-template references remain |

## Admin slot deletion

Gives the admin a way to remove a slot that has already been released, cascading to every booking on it. Today the only per-slot control is the `isOpenByAdmin` toggle, which hides a slot from students but leaves its bookings — and the students holding them — stuck: a booking still occupies that student's one-per-batch allowance, so they cannot rebook elsewhere in the same release.

Deletion is the one place `database.md` rule 19 permits removing booking records, and only as an explicit, audited admin action. The design consequences that shape the phases below:

- **Cascade is transactional.** `Booking.deleteMany({ slotId })` and `Slot.deleteOne` must commit or abort together, in one session — the same rule that governs the booking write (`database.md` rule 17). A half-applied delete would leave orphan bookings pointing at a missing slot.
- **The audit record replaces the evidence.** Once the bookings are gone, nothing else records who held them, so the deletion writes an `admin_config` doc capturing the removed rows before they are destroyed.
- **Deleting frees the batch.** Removing a booking releases that student's `(batchId, studentUsername)` unique key, so they can immediately book a different slot in the same release. That is the intended outcome, not a side effect, and is asserted in the tests.
- ~~**The `BookingLog` sheet is not rewritten.**~~ **Superseded by Phases 45-47.** The original decision was to leave the mirror alone, since it is non-authoritative. In practice the stale rows were the thing the admin actually read, so the deletion now prunes them too — best-effort, after the transaction commits.
- **Batch-level deletion is out of scope.** This is per-slot only. Removing a whole release is a separate decision.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 39 | Done | `AdminConfig.type` enum gains `'slot_deletion'`; document its `data` shape (`{ slotId, date, startHour, endHour, removedBookings: [{ studentUsername, bookedAt }] }`) alongside the existing `'slot_release'` shape | The enum accepts both types; an existing `slot_release` doc still validates; no other code changed |
| 40 | Done | `slotService.deleteSlot(slotId, changedBy)`: validate the id, load the slot (404 if missing), then in one transaction write the `slot_deletion` audit doc, `Booking.deleteMany({ slotId })`, and `Slot.deleteOne` | Deleting a slot with bookings removes the slot and exactly its own bookings; an induced mid-transaction failure leaves the slot and every booking intact; the audit doc lists the removed students |
| 41 | Done | `DELETE /api/admin/slots/:id` behind `authGuard` + `adminGuard`, returning `{ success: true, removedBookings: n }`; typed errors for an invalid id (400) and an unknown slot (404) | A student's or unauthenticated call is rejected (403/401); a malformed id returns 400, not 500; a valid call returns the removed-booking count |
| 42 | Done | Admin UI: a Delete action per row in `AdminSlotGrid.jsx`, with a confirmation modal that names the slot and its booking count before destroying anything, plus loading/error handling and a table refresh on success | Admin can delete a slot from the browser; the modal states how many bookings will be removed; cancelling changes nothing; a failed call surfaces a readable error and leaves the row in place |
| 43 | Done | Tests: unit coverage for `deleteSlot` (cascade, audit contents, 404, invalid id, transaction rollback) and integration coverage for the route (authorization, status codes), plus a case asserting a student freed by a deletion can rebook in the same batch | Full suite green, including the rebook-after-delete case |
| 44 | Done | Documentation: `docs/data-model.md` (the new `admin_config` type), `docs/api-spec.md` (the `DELETE` endpoint), and any `.claude/rules/database.md` wording that currently implies bookings are never deleted | Docs describe the deletion path accurately; no stale "bookings are never removed" phrasing remains |

## Booking-log cleanup on deletion

Phases 39-44 deliberately left the `BookingLog` sheet untouched by a slot deletion, on the grounds that it is an append-only, non-authoritative mirror. In practice that leaves rows in the sheet for bookings that no longer exist, which is what the admin actually reads. Reversing that decision: a deletion now removes the mirrored rows too.

Constraints this inherits from the existing design:

- **Sheets work stays off the transaction.** The Mongo delete commits first; the sheet cleanup is best-effort afterwards and can never fail, delay, or roll back the deletion (`backend.md` rule 17). A failed cleanup is logged, not surfaced.
- **Pending retries must be dropped too.** An unresolved `sync_failures` row for a deleted booking would let the retry job re-append its line to the sheet after the cleanup ran. Those rows are removed inside the delete transaction.
- **`bookingId` stays the key.** Rows are matched by column A, the same dedupe key the append path uses — never by row number.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 45 | Done | `sheetsSyncService.deleteBookingLogRows(bookingIds)`: look up the BookingLog tab, match column A against the given ids, delete those rows highest-index-first; `tests/helpers.js`'s existing copy of this logic delegates to it instead of duplicating it | Deleting a known set of ids removes exactly those rows; unknown ids are a no-op; the integration suite's BookingLog cleanup still works through the shared implementation |
| 46 | Done | `deleteSlot` collects the removed bookings' ids, deletes their unresolved `sync_failures` rows inside the transaction, and fires the sheet cleanup best-effort after commit | A deletion removes the slot's rows from the sheet; a simulated Sheets failure logs and still returns a successful deletion; no `sync_failures` row survives for a deleted booking |
| 47 | Done | Documentation: reverse Phase 44's "the mirror is deliberately not reconciled" wording in `docs/api-spec.md` and `.claude/rules/database.md`, and describe the new cleanup | No doc still claims deleted bookings keep their sheet rows |

## Visual system

The client was built correctly but never designed: `index.css` is a bare `@import "tailwindcss"`, there are **99 raw hex literals** spread across 13 files, **zero** transition utilities, one shadow in the entire app, and no shared UI components — `Button`, `Card`, `Badge` and table markup are re-inlined on every page. The result reads flat and unfinished.

Direction agreed with the user: a restrained, Apple-influenced treatment — typographic hierarchy, generous spacing, grouped inset lists, hairline separators, soft elevation, and fast (150-250ms) ease-out motion. This is compatible with, not a departure from, [ui-ux.md](rules/ui-ux.md)'s "academic, professional, mature" mandate; Apple's language is restraint, not decoration.

Scope decisions:

- **All six pages**, foundation first. Repainting page by page would re-scatter the same problem.
- **The navy stays.** `#174473` / `#2B78BC` remain the brand and the primary action. The change comes from type, spacing, depth and motion — not new hues.
- **Light mode only.** No dark-mode tokens; it doubles the surface for little benefit on a tool students open occasionally.

Constraints:

- No new dependencies — Tailwind v4 `@theme` provides the token layer, so no UI framework, no animation library (`ui-ux.md` rule 32).
- Status must never be conveyed by color alone (`ui-ux.md` rule 15) — the current text+color pairing is already correct and must survive.
- Motion must honour `prefers-reduced-motion`.
- No behaviour changes. These phases move markup and classes only; no API calls, state shape, or business logic change.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 48 | Done | Token layer in `client/src/index.css` via Tailwind v4 `@theme`: semantic color names for the existing 6 hexes plus surface/canvas roles, a type scale, radii, soft shadows, motion durations/easings, and an explicit system font stack | Tokens resolve in a built stylesheet and are usable as utilities; no component consumes them yet, so the app renders exactly as before |
| 49 | Done | `Button` (primary/secondary/destructive/ghost variants, sizes, disabled and loading states) and `Badge` (Open/Full/Closed/Booked, text + color, never color alone) | Both render every variant; keyboard focus is clearly visible; no page uses them yet |
| 50 | Done | `Card`, `PageHeader`, `EmptyState`, `LoadingState` | Each renders standalone with the token styles |
| 51 | Done | `Field` — label, input, description, error and focus states, wrapping the pattern both login forms currently duplicate | Renders valid and error states with an accessible label association |
| 52 | Done | `AppShell` plus reworked `StudentNav`/`AdminNav`: identity ("signed in as …", from the existing `GET /auth/me`), clear active-page treatment, responsive behaviour | Both roles get a shell that names the signed-in user; student and admin navigation stay visually distinct; no backend change needed |
| 53 | Done | Apply to `StudentLogin` and `AdminLogin` using `Field`, `Button`, `Card` | Both logins work exactly as before, with no raw hex literals left in either file |
| 54 | Done | Apply to `BookSlot` — the centrepiece: dates as grouped inset lists, capacity and status as `Badge`, `Book` as `Button`, real empty/loading states | All four slot states still render correctly; booking still works end-to-end |
| 55 | Done | Apply to `MyBookings` and `AdminBookings` | Both lists render with the new system, including empty and loading states |
| 56 | Done | Apply to `AdminSlotGrid` — widen the layout off `max-w-3xl` (per `ui-ux.md` rule 6, data-heavy screens should not sit in a narrow centred column), restyle the release form, the slot table and the delete dialog | Release, toggle and delete all still work; the grid uses the available width |
| 57 | Pending | Update `.claude/rules/ui-ux.md` to describe the delivered system (radii, elevation, motion, type scale, token names) and reconcile the rules that currently forbid what the redesign introduces | No rule contradicts the shipped UI; `grep` finds no remaining raw hex literals in `client/src` |
