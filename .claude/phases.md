# Implementation Phases

Each phase does exactly one thing and requires explicit go-ahead before code is written. Do not start a phase until the previous one's status is `Done`. Update the `Status` column (`Pending` / `In Progress` / `Done`) as work proceeds — and keep the Progress Tracker below in sync with it on every status change.

## Progress Tracker

**162 / 162 done.** All phases complete.

Phase 13 originally bundled a bookings list into the slot grid, but no `Booking` model/data exists until Phase 16 — split into Phase 13 (slot grid only, buildable now) and a new Phase 17 (bookings view, once real booking data can exist). Everything from the old Phase 17 onward shifted up by one; total phase count became 25, then 27 once Phases 26-27 were added below (found during a pre-deploy readiness check: the `/auth/logout` and `/bookings/me` endpoints were built and tested, but no UI ever called them), then 28 once Phase 28 was added (a full security audit, whose fixes were implemented before the phase entry was written — recorded here retroactively per the Top Priority Rule that all work stays tracked), then 38 once Phases 29-38 were added below (a full admin slot-management redesign: an arbitrary-date-range "Calendly-style" release flow replacing the rigid weekend/weekNumber model, plus a batch-scoped one-booking-per-release limit and matching student UI, approved via plan mode), then 44 once Phases 39-44 were added below (admin deletion of a released slot, cascading to its bookings), then 47 once Phases 45-47 were added below (extending that cascade to the BookingLog sheet, reversing Phase 44's decision to leave the mirror untouched — requested directly after the stale rows were seen in the sheet), then 57 once Phases 48-57 were added below (a visual system pass over the whole client: design tokens, a shared component kit, and an app shell, then applied to all six pages), then 74 once Phases 58-74 were added below (the student directory, sheet-backed admin auth, and the VIVA marks workflow, approved via plan mode), then 78 once Phases 75-78 were added below (regrouping the admin bookings list by session, with names, a date filter and a search box), then 82 once Phases 80-82 were added below (showing a student their own viva window and counting down to it — Phase 64 computed the window and served it, but no student-facing page ever rendered it)., then 87 once Phases 83-87 were added below (slot start times at quarter-hour granularity, chosen from a dropdown rather than typed as a bare hour). Then 89 once Phases 88-89 were added below (moving the viva countdown out of My Bookings and into the app bar). Then 112 once Phases 90-112 were added below (countdown seconds, time-based status colouring, attendance, single-booking removal, coverage, and login throttling — approved via plan mode). Then 133 once Phases 113-133 were added below (multiple independent admins, each with their own slots, students, and Meet link — approved via plan mode; supersedes the earlier deferred single global Meet link plan). Then 134 once Phase 134 was added below (a simple per-day slots/seats rollup on the Coverage page, on top of the existing per-batch view, requested directly after checking a real release's coverage numbers). Then 135 once Phase 135 was added below (search, a booked/no-slot status filter, and a fixed-height scroll for the Coverage student list, requested after looking at the raw 315-row table). Then 136 once Phase 136 was added below (Global Coverage, replacing the per-admin Coverage page after the user pointed out two admins' separately-released seats never summed to one real total). Then 137 once Phase 137 was added below (per-evaluation marks release/hold, defaulting to held rather than the prior always-visible-on-write behavior). Then 138 once Phase 138 was added below (a "Release all"/"Hold all" bulk action for a whole slot's roster, on top of Phase 137's per-student toggle). Then 139 once Phase 139 was added below (a student-submitted presentation link, stored in two new Students-tab columns, approved via plan mode). Then 140 once Phase 140 was added below (evaluation-gated makeup batches, linking Sheets-recorded attendance to booking eligibility for the first time — approved via plan mode; captured earlier as an unimplemented sketch in `next.md`, folded in here and removed). Then 141 once Phase 141 was added below (requested directly after Phase 140 shipped: every release must now belong to an evaluation, removing the "ordinary, ungated release" option Phase 140 left optional). Then 142 once Phase 142 was added below (the user asked directly whether a student could hold two pending bookings for the same evaluation across two different makeup batches — they could — closed atomically with a partial unique index, the same pattern as `schedule_locks`). Then 145 once Phases 143-145 were added below (three reliability fixes from an architecture review, approved directly by the user: a failed DB connection pinned on warm instances, a racy login-throttle counter, and marks landing on a shifted sheet row). Then 150 once Phases 146-150 were added below (15-minute viva windows, approved directly by the user: slots stay one hour and hold four students instead of five). Then 155 once Phases 151-155 were added below (booking and polling fixes from a code review, approved directly by the user: Google Sheets could block bookings and every student's poll read the whole directory). Then 156 once Phase 156 was added below (correcting the Book a Slot guidance, requested directly after the same review). Then 159 once Phases 157-159 were added below (Coverage split by evaluation, approved directly by the user, keeping the Mid-Point data as a complete record). Then 160 once Phase 160 was added below (skeleton loading across the site, requested directly by the user). Then 162 once Phases 161-162 were added below (a student seats-left counter and Sessions page improvements, approved via plan mode).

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
| Visual system (48-57) | 48, 49, 50, 51, 52, 53, 54, 55, 56, 57 | — | — |
| Sheet setup & credentials (58-59) | 58, 59 | — | — |
| Sheets service layer (60-62) | 60, 61, 62 | — | — |
| Admin auth from sheet (63) | 63 | — | — |
| Viva timing (64) | 64 | — | — |
| Profile pages (65-67) | 65, 66, 67 | — | — |
| Slot details & marks (68-71) | 68, 69, 70, 71 | — | — |
| Infra, tests, docs (72-74) | 72, 73, 74 | — | — |
| Session list (75-78) | 75, 76, 77, 78 | — | — |
| Session rename (79) | 79 | — | — |
| Viva countdown (80-82) | 80, 81, 82 | — | — |
| Quarter-hour slot start times (83-87) | 83, 84, 85, 86, 87 | — | — |
| Viva countdown in the nav bar (88-89) | 88, 89 | — | — |
| Countdown seconds (90) | 90 | — | — |
| Admin status colouring (91-96) | 91, 92, 93, 94, 95, 96 | — | — |
| Attendance (97-102) | 97, 98, 99, 100, 101, 102 | — | — |
| Removing one booking (103-105) | 103, 104, 105 | — | — |
| Coverage (106-109) | 106, 107, 108, 109 | — | — |
| Login throttling (110-112) | 110, 111, 112 | — | — |
| Multi-admin: admin name (113-115) | 113, 114, 115 | — | — |
| Multi-admin: slot ownership (116-119) | 116, 117, 118, 119 | — | — |
| Multi-admin: display + overlap (120-124) | 120, 121, 122, 123, 124 | — | — |
| Multi-admin: session/coverage/marks isolation (125-128) | 125, 126, 127, 128 | — | — |
| Multi-admin: per-admin Meet link (129-132) | 129, 130, 131, 132 | — | — |
| Multi-admin: docs (133) | 133 | — | — |
| Daily coverage rollup (134) | 134 | — | — |
| Coverage student list: search, filter, scroll (135) | 135 | — | — |
| Global Coverage (136) | 136 | — | — |
| Marks release/hold (137-138) | 137, 138 | — | — |
| Student presentation submission link (139) | 139 | — | — |
| Evaluation-gated makeup batches (140-142) | 140, 141, 142 | — | — |
| Reliability fixes (143-145) | 143, 144, 145 | — | — |
| Four-student slots (146-150) | 146, 147, 148, 149, 150 | — | — |
| Sheets resilience (151-155) | 151, 152, 153, 154, 155 | — | — |
| Book a Slot guidance (156) | 156 | — | — |
| Coverage by evaluation (157-159) | 157, 158, 159 | — | — |
| Loading skeletons (160) | 160 | — | — |
| Seats counter and Sessions (161-162) | 161, 162 | — | — |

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

## Student directory, sheet-backed admin auth, and VIVA marks

Two new spreadsheet tabs arrived that the app knew nothing about: `Students` (314 real rows — `User ID`, `Enrollment No`, `Name`, `Email`) and `Admin` (`username`, `password`, initially with no data rows). This group turns the sheet into the real student directory and admin credential store, and adds the evaluation workflow the product exists to serve. Full design in the approved plan.

Decisions taken with the user:

- **Student username is the `User ID`** — unique across all 314 rows, stable if a name or email changes, short enough to type at a login screen. It becomes the `studentUsername` on every booking.
- **Passwords are random 8 characters, generated once.** The generator is idempotent by construction: it skips any `User ID` already present in `Credentials`, so a re-run never rotates a live password.
- **Marks are written to the `Students` tab, never `Credentials`.** The marks writer only ever targets `E:R` on one located row, so columns `A:D` (identity) are never inside a write range — a bad range becomes a cosmetic bug rather than a corrupted directory.
- **Profiles are visible to the student who owns them and to any admin.** The student endpoint derives the id from the verified JWT and ignores any client-supplied one.
- **Viva start times are derived, never stored** — 60 minutes ÷ the 5-student cap = 12 minutes each, ordered by `bookedAt`. Positions are stable because no partial-booking removal exists; only whole-slot deletion does.
- **Admin auth is sheet-only, with no env fallback.** `ADMIN_PASSWORD` stops gating login.

### The rubrics are two evaluations, not one

Five criteria, both evaluations, different maxima — which is why the rubric set is **data, not fields**. It lives in `server/src/config/rubrics.js` and the client renders its inputs from `GET /api/admin/rubrics`. Duplicating the maxima client-side would guarantee a drift bug that silently accepts an out-of-range mark.

| Criterion | Mid-Point | Final |
|---|---|---|
| Presentation content | 10 | 15 |
| Communication and presentation structure | 10 | 10 |
| Work validation | 10 | 15 |
| Learning and progress | 10 | 15 |
| Student contribution and ownership | 10 | 15 |
| **Total** | **50** | **70** |

### Sheet schema

`Credentials` grows to `A:F` — `username | password | studentName | userId | enrollmentNo | email`. `userId` mirrors `username` by design so the tab reads standalone; the generator writes both from one source and never rewrites a row, so they cannot drift.

`Students` grows to `A:R` — `A:D` identity (never written by the app), `E:I` Mid-Point criteria, `J:K` Mid-Point total and timestamp, `L:P` Final criteria, `Q:R` Final total and timestamp.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 58 | Done | Extend `scripts/setupSheets.js`: new `Credentials!A1:F1` and `Students!E1:R1` headers, ensure `Admin!A1:B1`, and seed a `testadmin` row for the integration suite | Re-running the script leaves all three tabs with correct headers and existing data untouched |
| 59 | Done | New `scripts/generateCredentials.js`: read `Students!A2:D`, skip any `User ID` already in `Credentials`, append the rest with random 8-char passwords in one batched call | First run reports `created 314, skipped 1`; a second run reports `created 0, skipped 315` and leaves every password byte-identical |
| 60 | Done | `verifyCredentials` reads `Credentials!A2:F` and returns the identity fields alongside `username`/`studentName` | A login returns the extra fields; existing callers are unaffected |
| 61 | Done | `verifyAdminCredentials(username, password)` reading `Admin!A2:B`, matched on column A, compared with the existing `secureCompare` | A correct pair verifies; a wrong password, unknown username, and empty tab all fail closed |
| 62 | Done | `services/studentDirectoryService.js` + `config/rubrics.js`: `getStudentProfile`, `listStudentProfiles` (one read per slot, no N+1), `writeMarks` (validates against the config, computes the total server-side, updates only that row's evaluation range) | Each function works against the real sheet; an out-of-range score is rejected before any write |
| 63 | Done | Admin login takes `{username, password}`; the JWT carries the username; `/admin/me` returns it; `AdminShell` and `AdminLogin` show it; slot audit records the real username instead of the string `'admin'`; `ADMIN_PASSWORD` leaves the login path | Admin logs in with a sheet row; the old env password no longer works; audit docs name the actual admin |
| 64 | Done | `services/vivaSchedule.js`: position and start time from `bookedAt` order (`startHour:00 + position × 12min`), wired into `GET /bookings/me` | Three students in one slot get times 12 minutes apart, in booking order |
| 65 | Done | `GET /api/students/me` and `GET /api/admin/students/:userId` | A student reads only their own profile; an admin reads any; a student calling the admin route gets 403 |
| 66 | Done | Client `/profile` page + a `Profile` nav link in `StudentShell` | A student sees their details and both evaluations, with an unevaluated state where marks are absent |
| 67 | Done | Client `/admin/students/:userId` page | An admin can open any student's profile from the slot-details page |
| 68 | Done | Add `{ slotId: 1 }` to the `Booking` schema | The index exists; `deleteSlot` and the new details query both use it |
| 69 | Done | `GET /api/admin/slots/:id/bookings` — the slot plus every booking on it with name, `bookedAt`, viva start time and existing marks | One sheet read regardless of student count; 404 for an unknown slot, 400 for a malformed id |
| 70 | Done | `GET /api/admin/rubrics` and `POST /api/admin/slots/:id/marks` for the whole slot in one submit | Valid marks land in the right columns with a server-computed total; any invalid score rejects the entire request before writing |
| 71 | Done | Client: **Show Details** on each `AdminBookings` row, and the `/admin/slots/:slotId/details` page — five inputs per student rendered from the fetched rubric, an evaluation selector, live totals, one submit | An admin can enter and submit marks for a whole slot end-to-end from the browser |
| 72 | Done | `vercel.json` SPA fallback — it currently routes `/(.*)` to `/client/dist/$1` with no `index.html` fallback, so a hard refresh on any client route 404s (a latent bug the new param routes would expose) | A hard refresh on a param route serves the app |
| 73 | Done | Tests: generator idempotency, admin credential verification, rubric validation and server-side totals, viva-time computation, marks-row location; integration coverage for admin sheet login, profile ownership, and the marks round-trip | Full suite green |
| 74 | Done | Docs: `data-model.md`, `api-spec.md`, `.env.example`, README, `deployment.md`, and the rules amendments below | No doc or rule contradicts the shipped behaviour |

### Rules this group must amend (phase 74)

`database.md` rule 8 currently states *"the application never writes back to the `Credentials` tab"*, and rule 26's checklist requires *"no Sheets writes for anything but the booking-log mirror"*; `backend.md` rule 16 says *"no writing student data back to the Credentials sheet from the app"*. Marks entry makes the `Students` tab a **third** write target, from the running application rather than a script. Phase 74 must restate the split as:

```text
Sheets-owned, app never writes → Students A:D (identity); Credentials (via out-of-band script only)
App-pushed mirror              → BookingLog (best-effort)
App-written, authoritative     → Students E:R (marks)
```

Left unamended, the rules would forbid the feature that was just built, and `/review` would flag it on every run.

## Session list

The admin bookings table listed one row per booking. Because up to five students share a slot, one session produced up to five near-identical rows — and every row's **Show Details** opened the *same* page, since that page already handles the whole slot. The row was at the wrong grain: the admin's unit of work is the session, not the booking.

The list is now one row per session. The flat per-booking view is removed rather than kept alongside — it answered no question the admin actually has.

Consequences of the regrouping:

- **`Booked At` stops being a column.** It differs per student, so it cannot describe a session. It already appears per student on the details page, next to their viva window, which is where it belongs.
- **Searching by name or User ID finds the session containing that student**, which is the question behind the search ("when is this student being examined?") rather than a literal row match.
- **`GET /api/admin/bookings` is replaced by `GET /api/admin/sessions`.** Keeping a flat endpoint nothing calls would leave dead surface; keeping the old name for grouped data would misdescribe it.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 75 | Done | `bookingService.listSessions()` and `GET /api/admin/sessions`: bookings grouped by slot, each with its students' User IDs and names, ordered by date then hour. One directory read for the whole list, never one per booking. `GET /api/admin/bookings` is removed | A session carries every student booked into it; a student with no directory row still appears, with an empty name; the removed route 404s |
| 76 | Done | Client: the bookings page becomes a session list — date, time, capacity, the students in it, and one **Show Details** per session | One session renders as one row regardless of how many students booked it |
| 77 | Done | Client: a date filter and a search box matching a student's name or User ID within a session, filtering the fetched list without a round trip, plus a filtered-empty state distinct from having no sessions at all | Picking a date and typing a partial name or id narrows the list; clearing both restores it; matching nothing explains why |
| 78 | Done | Documentation: `docs/api-spec.md` — the new endpoint, and the removal of the old one | The documented surface matches the code |

Filtering is deliberately client-side: the endpoint returns the whole list, so filtering in the browser is instant and adds no query parameters to maintain. This does **not** address `database.md` rule 15's call for pagination on this view once a semester's sessions accumulate — grouping reduces the row count by up to 5×, which buys time rather than solving it.

## Session rename

Phases 75-78 changed the page's content from bookings to sessions but left the route and nav label reading "Bookings", so the navigation described the old grain.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 79 | Done | Nav label becomes "Sessions" and the route becomes `/admin/sessions`; `/admin/bookings` redirects to it so an existing bookmark or shared link still works; the roster page's back button follows. `ui-ux.md` and `frontend.md` navigation trees updated to match | The nav reads "Sessions", the old URL redirects rather than 404s, and no rule documents the old label |

## Viva countdown

Phase 64 derived each student's twelve-minute viva window and served it on `GET /api/bookings/me`, but no student-facing page ever rendered it — `startLabel` appears only on the admin roster. A student booked into a 2-3 PM slot cannot tell whether they are on at 2:00 or 2:48, which is the entire point of staggering them.

The countdown is the second half of that. Three constraints shape it:

- **A countdown implies a precision the schedule does not have.** Windows are derived from booking order, and real vivas overrun. The wording must never assert that a student's turn *has begun* — only that their window is open and they should stay available. A portal that says "you're on now" while the examiner is twenty minutes behind is worse than one that says nothing.
- **The browser clock is not trustworthy.** The response carries the server's `now`, and the client holds the offset it implies, so a machine whose clock is minutes off still counts down correctly. This needs no new endpoint.
- **A countdown is only worth showing when it can change behaviour.** "In 3 days 4 hours" is noise. Ticking starts two hours out; before that the absolute date is the whole answer.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 80 | Done | Client: My Bookings renders the viva window the API already returns — "Your viva 2:36 - 2:48 PM" — alongside the slot hour | A student sees their own twelve-minute window, not just the hour it sits in; a booking whose window could not be derived still renders |
| 81 | Done | Server: `vivaSchedule.instantFor(date, minutesPastMidnight)` converts an IST wall-clock minute on a slot's calendar date into an absolute instant (IST is a fixed UTC+5:30, so this is arithmetic, not a timezone lookup). `GET /bookings/me` gains `viva.startsAt`/`viva.endsAt` and a top-level `now` | An instant round-trips to the right UTC moment, including across the IST midnight boundary where the UTC date differs from the slot's date |
| 82 | Done | Client: pure `lib/vivaCountdown.js` (`countdownStateFor`, `formatRemaining`, `tickIntervalFor`) plus the live countdown in My Bookings, corrected by the server-clock offset. Ticks per minute above a minute remaining, per second below, and not at all beyond the two-hour window. `client` gains a `test` script using Node's built-in runner — no new dependency | The four states render with their documented wording, the boundaries are unit-tested, and a page left open crosses from Starts in 1m to Window open without a reload |

The state machine, which is the part worth getting right:

| State | When | Reads |
|---|---|---|
| `scheduled` | more than 2h before the window opens | absolute date and time only, no ticking |
| `soon` | within 2h, before it opens | "Starts in 1h 14m" / "Starts in 14m" / "Starts in 43s" |
| `open` | between start and end | "Your window is open — stay available." |
| `elapsed` | after the end | "Window elapsed" |

The ticking number carries no `aria-live` region deliberately: announcing a changing count every second would bury the durable information, which is the absolute window time beside it.

## Quarter-hour slot start times

A slot could only start on the hour: the release editor took a typed integer `0-22`, and the `Slot` document carried `startHour`/`endHour` alone. An admin who wants vivas running 9:30-10:30 had no way to say so.

Start times become quarter-hourly — `:00`, `:15`, `:30`, `:45` — chosen from a dropdown rather than typed.

Three decisions shape the change:

- **A slot stays exactly one hour.** The request was for finer *start* times, not variable durations, and the twelve-minute viva window depends on 60 ÷ 5. The latest start remains 22:45, which still ends at 23:45, so the existing `startHour ≤ 22` cap needs no change.
- **`startMinute`/`endMinute` are added beside the hour rather than replacing both with minutes-past-midnight.** A single field would be tidier, but every existing `Slot` document would need a backfill to stay readable. A new field defaulting to `0` means every slot already in the database keeps meaning exactly what it meant, with no migration of documents at all.
- **Overlapping slots are allowed.** Releasing both 10:00 and 10:15 now creates two overlapping hours. The old unique index made that impossible by accident, not by design, and `CLAUDE.md` rule 6 puts the admin in control of exactly what is bookable — an examiner-conflict rule would be a new business rule nobody asked for. Worth knowing it is now possible.

The one thing that is **not** automatic: the old `(date, startHour)` unique index would reject a 10:15 slot on a date that already has 10:00. It has to be dropped, which is what the migration script in Phase 83 exists for.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 83 | Done | `Slot` gains `startMinute`/`endMinute` (quarter-hour values, default `0`) and its unique index becomes `(date, startHour, startMinute)`. `server/scripts/migrateSlotStartMinute.js` drops the superseded two-field index | Two slots an hour apart in start minute coexist on one date; a slot written before this phase still reads correctly, as `:00` |
| 84 | Done | `slotService`: an hour block carries `startMinute`/`endMinute`, validated as one of `0/15/30/45` with `endMinute` matching and the block still exactly an hour. Duplicate detection keys on the whole start time, `upsertSlot` matches on it, and every slot the service returns projects it | A release at 10:15 and one at 10:00 on the same date both survive; a `startMinute` of 20 is rejected; an omitted `startMinute` still means `:00` |
| 85 | Done | `vivaSchedule`: `vivaWindowFor` takes minutes past midnight rather than an hour, so windows are offset from the slot's real start. `slotStartMinutes(slot)` is the one place the two fields are combined | A 10:15 slot's third student is at 10:39, and its instants convert accordingly |
| 86 | Done | Client: `format.js` renders a time from hour and minute together; the release editor's typed hour becomes a **Start time** dropdown of quarter-hour options | An admin picks 9:30 AM from a list, the chip reads `9:30 AM - 10:30 AM`, and every slot display across the four pages shows real minutes |
| 87 | Done | Docs: `docs/data-model.md`, `docs/api-spec.md`, `docs/deployment.md` (the index migration is a deploy step, not an automatic one), and `CLAUDE.md`'s data-model summary | The documented schema and payloads match the code, and the migration is written down where a deployer will find it |

## Viva countdown in the nav bar

Phase 82 put the countdown inside the My Bookings row, where it is small and only visible on the one page a student has least reason to sit on. It moves into the app bar, which is on every student screen.

- **It appears only when it matters** — while counting down inside the two-hour window, and while the window is open. Silent otherwise. A bar that always shows something stops being read.
- **It is not brand navy.** `ui-ux.md` reserves `brand` for the single primary action and the active nav link, so a navy pill would compete with both. Amber (`warning`) while counting down, green (`success`) once the window opens, with the label carrying the meaning rather than the colour.
- **The inline countdown leaves My Bookings.** The absolute window stays there; the ticking line goes, because the same number twice on one screen is noise.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 88 | Done | `StudentShell` fetches `/bookings/me` once and shares it through `lib/studentBookings.jsx`; My Bookings consumes that instead of fetching its own copy | The My Bookings page issues one `/bookings/me` request, not two, and still renders its loading, error and empty states |
| 89 | Done | `AppShell` takes a `banner` slot; `VivaBar` renders the next booking's countdown into it as a pill, and My Bookings drops its inline countdown | A student sees the countdown from any student page, it disappears more than two hours out and after the window elapses, and it turns green while the window is open |

## Countdown seconds

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 90 | Done | Inside the last fifteen minutes the countdown reads `14m 32s` rather than `14m`, and ticks once a second for exactly as long as seconds are on screen | The pill shows seconds from 15:00 down to 0, and drops them again above that |

Fifteen minutes is where a student stops planning their afternoon and starts deciding whether they have time to walk somewhere, which is the point at which a second is worth a re-render. `tickIntervalFor` and `formatRemaining` share the same `PRECISE_WINDOW_MS` bound, so the number can never sit still while showing a seconds field.

## Admin status colouring

The Sessions list is a flat stack ordered by date and time, with nothing saying which session is happening *now*. An examiner running a day of vivas has to read the clock, read the times, and work it out. The roster one level down has the same problem per student.

Both pages gain a time-derived status, at their own grain: the slot's hour on the list, the student's twelve-minute window on the roster.

- **Red means "you have something to do here", not "this is in the past".** A finished session with every student marked goes quiet grey; one still missing marks goes light red. Colouring every past row red would train the admin to ignore red within a week.
- **Exactly one session is "next"** — the earliest not-yet-started one, computed over the whole list rather than the filtered one, because status is a fact about the clock and not about the filter.
- **More than one session can be ongoing.** Quarter-hour starts mean 10:00 and 10:15 can both be live, so `ongoing` is a per-item test and only `next` is a whole-list singleton.
- **Every status carries a text label.** `ui-ux.md` rule 15 forbids status by colour alone; the badge is the accessible signal and the tint is the scannable one.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 91 | Done | `getSlotRoster` emits `now`, and each student's `viva` gains `startsAt`/`endsAt` via the existing `instantFor` — the minutes are already computed and currently discarded | The roster carries absolute instants a client can compare against a clock |
| 92 | Done | `listSessions` emits `now`, each `slot` gains `startsAt`/`endsAt`, and each student gains `marked` per evaluation — from the `evaluations` already fetched and discarded. No extra Sheets read | A session reports which of its students have marks, for each evaluation |
| 93 | Done | Pure `client/src/lib/sessionStatus.js`: `statusFor`, `nextIdOf`, `listTickIntervalMs`, delegating instant parsing to `countdownStateFor` rather than repeating it | Two overlapping items are both ongoing, exactly one upcoming item is next, and the interval goes null only once everything is done |
| 94 | Done | Sessions list: a Status column, a row tint with its own hover, and an Evaluation selector driving the unmarked state | The live session is green, one row is amber, and switching evaluation moves which past rows are red |
| 95 | Done | Roster: each student's card gains a status-coloured left edge and a status word beside its time badge | The edges walk down the list as the twelve-minute windows pass |
| 96 | Done | Docs: `docs/api-spec.md` for both changed responses, and `ui-ux.md` rule 15's tone table | The documented shapes match the code |

`unmarked` is deliberately absent from the roster: that page *is* the marking screen, so red there would tell the admin what they are already looking at. A past student simply reads `Done`.

## Attendance

An examiner's only options after a session were five marks or nothing, so a student who never turned up was indistinguishable from one not yet marked — and the `Marks pending` red state from Phase 94 would sit red on those sessions forever.

Each evaluation gains an **attendance column**, making the block eight columns wide:

| | Mid-Point | Final |
|---|---|---|
| Attendance | E | M |
| Five criteria | F-J | N-R |
| Total | K | S |
| Marked At | L | T |

The `Students` tab was found holding **315 rows with only `A:D` populated** — the whole marks area was empty. That is why the columns can be laid out properly rather than appended after `R`, and it is why this must land before the first real marking session.

- **Attendance comes first in the block**, because it is the precondition for everything after it.
- **An absent student's zeros are written server-side**, never taken from the client, so no request can record zeros while claiming the student was present.
- **Absent clears the red state for free.** `parseEvaluation` returns `null` only when every criterion is blank; zeros parse as a real record, so `marked` is already true and `markedStateOfSession` already reads it as resolved.
- **Offsets become a named column map.** Today's `firstColumn` plus `start + i` arithmetic would all shift, and an off-by-one here writes into the *neighbouring evaluation's* column — the failure `database.md` rule 8 exists to prevent.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 97 | Done | `config/rubrics.js`: each evaluation declares its columns by name (`firstCriterion`, `total`, `markedAt`) instead of a single `firstColumn`, with `columnSpanFor` giving the block's A1 span. A pure refactor — the layout is unchanged | Readers and writers name a column instead of computing a distance to it, every existing test passes untouched, and a malformed or inverted span is refused before it becomes a write range |
| 98 | Done | `studentDirectoryService.js`: range → `Students!A2:T`; parse and write by column name; attendance parsed onto each evaluation and written with the scores; an `Absent` entry has its scores replaced with zeros here | A marks row is eight wide, an absent entry writes `Absent` with five zeros, and a write range still cannot reach `A:D` |
| 99 | Done | `scripts/setupSheets.js`: the header derived from the column map rather than the hardcoded `Students!E1:R1`, plus `tests/helpers.js`'s `clearStudentMarks` widened to `T` | The header range and the header array can no longer disagree in length |
| 100 | Done | `POST /admin/slots/:id/marks` accepts and validates `attendance` per student; an absent student skips score validation, since their scores are server-supplied | An absent submission with no scores succeeds; a present one still requires all five |
| 101 | Done | Client roster: a Present/Absent control per card that disables the inputs and shows `0` when absent, an `Absent` badge, and `allComplete` treating absent as complete | A session of no-shows can be submitted; a present student still gates on all five criteria |
| 102 | Done | Docs: `data-model.md` columns, `api-spec.md` marks request, `database.md` rules 1 and 8, `backend.md` rule 16 — all of which name `E:R` literally | No rule or doc still describes a seven-column block |

## Removing one booking

`deleteSlot` was the only path that deleted bookings, and it takes the whole slot — so correcting one student's mistaken booking meant destroying four other students' bookings.

**Removing a student reshuffles the viva windows behind them.** Windows are derived from `bookedAt` order, so dropping the 2nd of 5 moves students 3, 4 and 5 twelve minutes earlier. That is accepted rather than prevented: windows stay derived, and the portal and countdown always show the live time. The confirm dialog says so explicitly, so the admin knows to tell the affected students. `vivaSchedule.js`'s header comment — which claims no partial-removal path exists — stops being true and is corrected in the same phase.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 103 | Done | `AdminConfig`'s type enum gains `booking_removal`; `bookingService.removeBooking` mirrors `deleteSlot`'s transaction — audit doc first, then the booking delete, an **atomic** `bookedCount` decrement guarded by `$gt: 0`, and the booking's `sync_failures`; the `BookingLog` row is pruned after commit, best-effort. `vivaSchedule.js`'s stale comment corrected | `bookedCount` matches the surviving booking count, the audit names the removed student, and a Sheets failure cannot fail a committed removal |
| 104 | Done | `DELETE /api/admin/bookings/:id`, admin-only | The freed student can book another slot in the same release; a malformed id is 400, an unknown one 404, a student 403 |
| 105 | Done | Client: a Remove action per roster card behind a confirm dialog, following `ConfirmDeleteDialog`'s pattern — naming the student, warning that later students move earlier, and reporting its own errors inside the panel | The other four bookings survive and the roster reflects the new windows without a reload |

## Coverage

Nothing showed who had **not** booked. With 315 directory rows at five per slot, roughly 63 slots are needed to seat everyone, and no screen answered "who still has no slot in this release" before a deadline.

Two facts shape it: `listStudentProfiles` returns an empty map for an empty id list, so it cannot enumerate the directory and needs a sibling that can; and nothing lists release batches, because `admin_config` is written but never read back.

**A caveat worth writing down:** `Booking.studentUsername` comes from the `Credentials` tab while directory profiles key on the `Students` tab. Coverage by set difference is exact only while those two id spaces agree, so the response reports any id it cannot reconcile rather than silently dropping it.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 106 | Done | `listAllStudentProfiles()` in `studentDirectoryService.js`, and `GET /admin/batches` listing each `slot_release` with its dates, slot count and seat count | A batch can be chosen by name; the directory can be enumerated without inventing an id list |
| 107 | Done | `GET /admin/coverage?batchId=`: seats released, seats taken, and the students holding no booking in that batch — one directory read and one `Booking.find({ batchId })` | The unbooked count reconciles by hand against the sessions list for a small batch |
| 108 | Done | Client `/admin/coverage`: batch selector, headline counts, and a table of unbooked students. A third link in `AdminShell` | An admin can see, before a deadline, exactly who still has no slot |
| 109 | Done | Docs, including `ui-ux.md` rule 12, which states two links per role is the target | The documented navigation matches the shipped one |

## Login throttling

Every login attempt is an unthrottled live read of a spreadsheet holding 315 plaintext passwords. Beyond credential stuffing, that makes login a denial-of-service on itself: `architecture.md` already notes the Sheets per-minute quota is the ceiling on login throughput, with no retry on a rate-limited read.

- **Mongo-backed, not in-memory.** `CLAUDE.md` requires stateless handlers and both ADR 0002 and 0004 state there is no shared memory between invocations, so an in-memory counter is bypassed by hitting a parallel instance and reset on every recycle. `sync_failures` is the precedent for a persisted counter; a TTL index expires records without a second cron.
- **Keyed on username, never IP.** 315 students on one campus network share an egress IP, so IP-based locking would lock out the whole cohort on exam day. `trust proxy` is also unset, so `req.ip` is the proxy's address anyway.
- **The lock is recorded for the submitted username whether or not it exists**, and the response stays the generic invalid-credentials message, so the endpoint cannot be used to discover valid usernames.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 110 | Done | `models/LoginAttempt.js` — failures, window start and lock expiry, with a TTL index | A record expires on its own; no cleanup job is added |
| 111 | Done | `services/loginThrottle.js` applied to both `POST /auth/login` and `POST /admin/auth/login` — the two paths are separate, so covering one would leave the other the soft target | N failures lock that username with a `429`; a different username is unaffected; a success clears the record |
| 112 | Done | Docs: `data-model.md`, `api-spec.md`'s `429`, and a new rate-limiting rule in `security.md`, which has none today | The documented behaviour matches the code |

## Pagination — deferred

`database.md` rule 15 calls for pagination on this view "once volume grows", immediately followed by "do not optimize prematurely". Grouping by slot already cut the row count fivefold and the date filter narrows further, so at roughly 63 slots per release the list is not the problem yet.

**Trigger:** revisit when a single `/admin/sessions` response exceeds ~500 sessions, or the endpoint is measurably slow.

**Resolve first, or a paginated list will be wrong rather than merely partial:**

- `Next` is chosen across every session, so the server must name it — otherwise page one claims a session is next when an earlier one is on page two.
- The date filter's options are derived from the loaded rows, and its stated invariant is that it "cannot select an empty result by mistake". Paginate the fetch and it can only offer the current page's dates.
- Student search matches inside each session's roster, which works only because every session is in the browser. Under pagination it silently becomes "search this page".
- `Showing X of Y sessions` reads `sessions.length` as a total, which would become a page size.

Rule 15 also still says "the admin bookings view", a name retired in Phase 79; that wording is corrected whenever this is picked up.

## Multiple independent admins

Approved via plan mode. Full context — including the four decisions confirmed with the user, the architecture rationale for each new mechanism, and the one accepted gap (a student can still hold non-overlapping bookings with two different admins for the same conceptual evaluation round) — lives in the plan at `.claude/plans/okay-now-we-have-sorted-anchor.md`; this section tracks status only. Supersedes the earlier deferred single global Meet link plan.

### Admin name

The Admin sheet gains a `Name` column, read live at login exactly like today and carried in the JWT rather than cached in Mongo — `GET /admin/auth/me` is called on every admin page load, so caching avoids repeating the exact Sheets-quota risk login throttling exists to prevent.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 113 | Done | `verifyAdminCredentials` reads `Admin!A2:C`, returns `{ username, name }` | A blank name falls back to the username (same tolerance already given to a student's blank `studentName`, so a data-entry gap never locks an admin out); a name in the sheet is used as-is |
| 114 | Done | The JWT and the login response carry `name`; `GET /admin/auth/me` returns `{ role, username, name }` | The claim survives a request round-trip without a second Sheets or Mongo read |
| 115 | Done | `AdminShell` shows the signed-in admin's name instead of the hard-coded "Administrator"; `ui-ux.md` rule 12 updated to match | The nav bar reads the real name; the doc no longer says admins have no username |

### Slot ownership

`Slot` gains `adminUsername`/`adminName`, stamped once at release exactly like `batchId` already is. The uniqueness index changes from `(date, startHour, startMinute)` to `(adminUsername, date, startHour, startMinute)`, since two different admins must be able to release the identical date and time independently.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 116 | Done | `Slot` schema: `adminUsername`, `adminName`; index becomes `(adminUsername, date, startHour, startMinute)` | Two slots for different admins at the same date+time can coexist |
| 117 | Done | `server/scripts/migrateSlotAdminOwnership.js` — backfills existing slots, drops the old index, creates the new one | A dry run reports counts and before/after indexes, matching `migrateSlotStartMinute.js`'s style |
| 118 | Done | `createSlots` stamps `adminUsername`/`adminName` from the caller; `listSlots` filters to the caller's own | A release by admin A never appears in admin B's slot grid |
| 119 | Done | Ownership checks on `setSlotOpenState` and `deleteSlot` | Admin B toggling or deleting admin A's slot by id is rejected with `403` |

### Display + cross-admin overlap

Students see which admin owns each slot. A new `ScheduleLock` collection turns "does this overlap a booking I already hold" into a real unique-index conflict — the same atomic primitive already used for capacity and same-batch double-booking, not a read-then-write app-level check, because the race (two different slots, same student, concurrent requests) isn't closed by Mongo's transaction isolation on its own.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 120 | Done | `adminName` included in `listOpenSlots` and `GET /bookings/me`; shown per slot group and per booking in the client | A student can see whose session each open slot and each of their own bookings belongs to |
| 121 | Done | `ScheduleLock` model: `{ studentUsername, date, tick, bookingId }`, unique `(studentUsername, date, tick)` | Two inserts for the same student/date/tick collide |
| 122 | Done | `bookSlot` inserts the slot's 4 ticks in the existing transaction; `E11000` → `409 SCHEDULE_CONFLICT`. `deleteSlot`/`removeBooking` delete the matching rows in their existing transactions | A booking overlapping an existing one (any admin) is rejected; removing a booking frees its ticks |
| 123 | Done | `blockedByOtherBooking` in `listOpenSlots` also fires on a cross-admin tick overlap, not just a same-batch booking | A slot overlapping an existing booking shows as unavailable before the student tries to book it |
| 124 | Done | Concurrency test: two admins' overlapping slots, one student, parallel requests; unit tests for tick edges (adjacent-not-overlapping allowed, partial overlap blocked) | Exactly one booking succeeds; `bookedCount`, `Booking`, and `ScheduleLock` stay consistent |

### Session/coverage/marks isolation

Each admin's Sessions, Coverage, and roster/marking views show only their own data — the same ownership-from-JWT pattern already required for booking writes, extended to slots and, for the one shared-data case, to the student profile lookup. (Coverage's isolation specifically is superseded by Phase 136 below — Sessions, rosters and marks remain isolated as described here.)

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 125 | Done | `listSessions`, `listBatches`, `getCoverage` filtered to the acting admin | Admin B's Sessions/Coverage never shows admin A's slots or bookings |
| 126 | Done | Ownership checks on `getSlotRoster`, `POST /admin/slots/:id/marks`, `DELETE /admin/bookings/:id` | Acting on another admin's slot/booking by id returns `403` |
| 127 | Done | `GET /admin/students/:userId` scoped to students booked under the requesting admin; `404` otherwise | A profile lookup can't distinguish "wrong admin" from "no such student" |
| 128 | Done | Integration tests proving the isolation boundary across every route touched in this group | Admin B cannot read or act on any of admin A's resources by id |

### Per-admin Meet link

Self-service, per admin, in MongoDB — the Admin sheet is out-of-band only and a link changes far more often than a name.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 129 | Done | `AdminSettings` model and `settingsService` (`getMeetLinkFor`/`setMeetLinkFor`) | Non-empty non-`https` values are rejected; an empty string clears the link |
| 130 | Done | `GET`/`PUT /admin/settings/meet-link`, scoped to `req.user.username` | An admin can read and write only their own link, with no id in the route |
| 131 | Done | `GET /bookings/me` resolves each booking's link via its slot's `adminUsername`; `VivaBar`/My Bookings show it, live only inside that booking's own window | A student with bookings under two admins sees the correct link on each |
| 132 | Done | `AdminSlotGrid` gets a self-service Meet Link field | An admin sets, updates, and clears their own link from their own dashboard |

### Docs

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 133 | Done | `data-model.md`, `api-spec.md`, `backend.md`, `ui-ux.md`, `database.md` updated for the new collections, endpoints, and ownership rules | The documented behaviour matches the shipped code |

### Daily coverage rollup

The admin asked, while checking a real release, why Coverage only reports one batch at a time when what they actually wanted was the simplest possible question: on a given day, how many slots and seats exist in total, across every release. `getCoverage` stays scoped per batch (correct, since a student holds one booking per batch); this adds the day-level total on top rather than replacing it.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 134 | Done | `getDailyCoverage(adminUsername)` groups the caller's own slots by `date`, summing slot and booked counts; `GET /admin/coverage/daily`; a simple date/slots/seats/booked/free table added to `AdminCoverage` above the per-batch selector | Two batches releasing slots on the same date are summed into one row; another admin's slots never appear |

### Coverage student list: search, filter, scroll

The per-batch student table only ever rendered `unbooked` and grew the page to however many rows the directory has (315), with no way to see who *is* booked by name and no way to search. Reuses the search/filter pattern already established in `AdminSessions.jsx` rather than inventing a new one.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 135 | Done | `getCoverage` also returns `bookedStudents` (same shape as `unbooked`), built in the same profile-loop pass; `AdminCoverage` gets a search box (name/User ID/email), a status filter (No slot / Booked / All students, default No slot), and a fixed `max-h-[28rem]` scroll container with a sticky header around the table | Switching the status filter changes the visible rows; searching narrows them; the page's own height stays bounded regardless of directory size, verified in the browser against 315 real directory rows |

### Global Coverage (supersedes per-admin Coverage from Phase 125 onward)

Two admins can each release their own slots for the same student cohort, and per-admin Coverage (Phases 106-107, 125, 134-135) meant Admin A's 60 seats and Admin B's separate 60 seats never added up to one real total — the user pointed this out directly after checking a real release. This phase replaces the per-batch, per-admin Coverage page outright with one shared, global view: total slots/seats/booked/unbooked summed across *every* admin, plus a per-admin breakdown, with a student counted as covered the moment they hold a booking with any admin, ever. This is a deliberate, scoped exception to the admin-isolation guarantee (`backend.md` rule 8 updated to say so explicitly) — Sessions, the Slot Grid, rosters, and marks are unaffected and remain fully isolated.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 136 | Done | `listBatches`/batch-scoped `getCoverage`/`getDailyCoverage` removed; replaced with parameterless `getGlobalCoverage()`/`getGlobalDailyCoverage()` (no `adminUsername` filter); `GET /admin/batches` deleted, `GET /admin/coverage` and `GET /admin/coverage/daily` now global; `AdminCoverage` drops the release selector, adds a "By admin" breakdown table above the existing daily rollup and student list | Two admins' slots/bookings sum into one combined total; any admin fetching Coverage sees the identical numbers; a student booked under one admin shows as covered when a different admin checks |

### Marks release/hold

Marks were visible to a student the instant an admin entered them, with no way to hold specific students back. The user asked for a manual per-student, per-evaluation control, and confirmed the default should flip: marks are now held until explicitly released, not shown until explicitly held.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 137 | Done | New `marks_release` collection (one per student+evaluation, absence means held) and `marksReleaseService.js`; `GET /students/me` filters `evaluations` through it (a held evaluation reads as `null`, identical to unmarked); `GET /admin/students/:userId` and `GET /admin/slots/:id/roster` attach the true, unfiltered marks plus the release flags; new `PATCH /admin/students/:userId/marks-release`, scoped the same way as the existing `GET`; `AdminSlotRoster`'s `StudentMarksCard` gets a Released/On hold badge and a matching toggle button beside the student's name, for whichever evaluation is currently selected | A student sees nothing until an admin releases that evaluation; the admin always sees the true marks regardless of hold state; toggling hold again re-hides an already-released evaluation without touching the recorded scores |
| 138 | Done | `setReleaseStateForUsernames` (bulk upsert via `MarksRelease.bulkWrite`); new `PATCH /admin/slots/:id/marks-release`, scoped by ordinary slot ownership (via `getSlotRoster`, same as `POST /admin/slots/:id/marks`) rather than booking history, and applied to every `inDirectory` student on the roster; "Release all"/"Hold all" buttons added beside the evaluation-type picker on `AdminSlotRoster` | One click releases (or holds) the selected evaluation for every booked, directory-listed student on a slot; a second admin's slot id is rejected the same way the roster and marks routes already are |

### Student presentation submission link

Students had no way to hand in their presentation — only admins could enter marks and attendance. This adds a student self-service link (e.g. a Google Drive share link to their PPT/PDF), one per evaluation, stored in two new `Students`-tab columns (U for Mid-Point, V for Final) — deliberately independent of the marks columns beside them, so a student can submit before, during, or after their evaluation is entered, and it is never gated by `marks_release`. Link-only by design: no binary file storage was added (Vercel serverless has no persistent filesystem, and adding Drive-API storage was explicitly out of scope for this phase).

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 139 | Done | `rubrics.js` gains a `link` column per evaluation (`U`/`V`) plus `linkColumnFor()`, kept out of `columnSpanFor()`'s contiguous marks span; `studentDirectoryService.js` widens `DIRECTORY_RANGE` to `A2:V`, adds `submissionLinks` to `parseProfileRow` (independent of `evaluations`, so a link shows even when nothing has been marked), and adds `writeSubmissionLink(userId, evaluationId, url)`; new `PATCH /students/me/submission` (student-only, identity from the JWT); `getSlotRoster` threads `submissionLinks` onto each roster entry; `isValidHttpsUrl` promoted from `settingsService.js` into `utils/validation.js` and reused by both; client gets `SubmissionLinkForm` (rendered only on the student's own profile) and an optional `submissionLink` prop on `EvaluationCard` (rendered read-only on both the student's own profile and the admin's student/roster views); `setupSheets.js` writes header cells for U1/V1 | A student sets and clears their own link per evaluation, visible immediately on their own profile; the link shows before any marks exist; an admin sees the same link read-only on the roster and on `GET /admin/students/:userId`; a non-`https` or malformed link is rejected; a student can only ever write their own row |

### Evaluation-gated makeup batches

Booking eligibility was scoped only by `batchId` — a student could always rebook once a different batch released, regardless of what had already happened at their last evaluation, with no link between Sheets-recorded attendance and Mongo booking eligibility. The user asked for that link directly: an admin may now tag a whole slot release as a makeup batch for one evaluation (`midPoint`/`final`), and a student who already has *any* recorded attendance for that evaluation — `Present` or `Absent` — is blocked from booking into it. There is deliberately no in-app path back in: only an admin manually blanking that student's attendance cell in the Sheet (an out-of-band edit, the same as any other attendance correction) re-admits them. Google Sheets stays the sole source of truth; a new Mongo collection mirrors what the last live check found, purely for observability, never as the decision-maker.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 140 | Done | `Slot` gains an optional `evaluationId` (`'midPoint'`\|`'final'`\|`null`), stamped once via `$setOnInsert` alongside `batchId` — a re-release of the same date+time never overwrites it; `AdminConfig`'s `slot_release` data gains the same field, applied to the whole release call rather than per hour-block; new `EvaluationAttendance` model/`evaluationGateService.js` (`getAttendanceMap`/`assertEligibleForEvaluation`) reads a student's Sheets attendance live and mirrors both evaluations into Mongo on every check; `bookingService.bookSlot` pre-checks a gated slot's evaluation before its transaction and rejects `409 ALREADY_EVALUATED` on any recorded attendance; `slotService.createSlots` validates and propagates `evaluationId`, `listOpenSlots` adds an `alreadyEvaluated` status (failing closed per-slot, never per-list, on a Sheets error) with no extra Sheets call when nothing in view is gated; `POST /admin/slots/release` passes `evaluationId` through; `AdminSlotGrid` gets an optional Evaluation picker on the release form and a column showing each slot's tag; `BookSlot`'s `statusFor` gets an `alreadyEvaluated` badge (closed tone) | A student already marked Present or Absent for an evaluation is rejected booking a slot tagged for it; an unmarked student is accepted; clearing the student's attendance cell directly in the Sheet re-admits them on the next attempt; an ungated release is completely unaffected; re-releasing an already-existing slot time keeps its original `evaluationId` |
| 141 | Done | `slotService.validateEvaluationId` now rejects a missing `evaluationId`, not just an unrecognised one — every new release must belong to `midPoint` or `final`, closing off the "ordinary, ungated release" path Phase 140 left optional; a slot created before this requirement (`evaluationId: null`) is untouched and stays bookable exactly as before, since the gate itself already treats `null` as ungated; `AdminSlotGrid`'s Evaluation picker drops its "None" option, becomes `required`, and disables the release form (with a visible error) if `GET /admin/rubrics` fails to load | `POST /admin/slots/release` rejects a call with no `evaluationId` the same way it rejects an unrecognised one; every pre-existing release-related test (`adminSlots.test.js`, `coverage.test.js`) keeps passing by supplying one; a pre-existing null-`evaluationId` slot is unaffected |
| 142 | Done | Closes a gap the user found directly: a student could hold two *pending* (unmarked) bookings for the same evaluation at once, since Phase 140's attendance gate only blocks a booking once a student is actually marked, and the batch-scoped unique index never sees two different batches as a conflict. `Booking` gains an `evaluationId` (copied from its slot at booking time) and a second unique index on `(studentUsername, evaluationId)`, partial so ungated (`null`) bookings are excluded — built atomically inside the existing booking transaction, the same pattern `schedule_locks` already uses for the cross-admin time-overlap gap, rather than a read-then-write pre-check; a collision now rejects `409 ALREADY_BOOKED_FOR_EVALUATION`. `slotService.listOpenSlots` folds this into the existing `blockedByOtherBooking` status rather than adding a new one. New `scripts/migrateBookingEvaluationConstraint.js` backfills `evaluationId` onto pre-existing bookings and reports any real conflicts to resolve by hand before the index can build | Two different batches for the same evaluation can never both be booked by one student, including under concurrent requests; two different evaluations, or an ungated slot, never conflict; removing a booking frees its evaluation for a new one; every pre-existing booking test keeps passing |

### Reliability fixes

Three defects found during an architecture review and fixed at the user's direct request. Each phase changes exactly one thing.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 143 | Done | `connectDB` forgets a rejected connection promise instead of caching it, and `api/index.js` drops its own second cache of that promise | A failed first connection on a warm instance is retried on the next request rather than replayed to every later one; covered by `tests/unit/db.test.js` |
| 144 | Done | `loginThrottle.recordFailure` becomes one atomic `findOneAndUpdate` (pipeline update) instead of a `findOne` followed by a write | Parallel failed logins against one account are all counted, so a burst of concurrent guesses still trips the lock; covered by a parallel-burst case in `tests/unit/loginThrottle.test.js` |
| 145 | Done | `writeMarks` reads back the user-ID cell of every row it just wrote and fails loudly if any no longer matches | An admin sorting or inserting rows in the `Students` tab between the read and the write is reported as an error rather than silently landing marks on a different student (`409 DIRECTORY_CHANGED`); the comparison is covered by `misplacedWrites` cases in `tests/unit/studentDirectoryService.test.js` |

### Four-student slots

The user asked for a 15-minute viva per student and chose to keep one-hour slots, so the cap drops from 5 to 4. Production already held 62 past slots with five students, so those stay coherent rather than reading as over capacity.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 146 | Done | The booking gate, the `full` status and `Slot.bookedCount`'s `max` use `SLOT_CAPACITY` instead of repeating 5 | No server code enforces the cap through a literal; booking and concurrency tests pass unchanged in behaviour |
| 147 | Done | `seatsFor` gives an over-capacity slot its real seat count; `assignVivaWindows` divides the hour across those seats and Coverage sums them | An over-capacity slot's windows end inside its hour and Coverage never reports negative free seats |
| 148 | Done | Client `formatOccupancy` and `MINUTES_PER_STUDENT` replace repeated capacity arithmetic and the fixed "12 minutes" warning | An over-capacity slot reads as full, not `5/4`; client tests, lint and build pass |
| 149 | Done | `SLOT_CAPACITY` becomes 4 on the server and client, making each window 15 minutes | A fifth student is rejected `FULL` under concurrency; new windows run 15 minutes; a past five-student slot keeps 12-minute windows |
| 150 | Done | Business rules, engineering rules, API docs, ADR references and the README describe the four-student cap | No document still describes 5 as the current cap |

### Sheets resilience

A code review found that every booking depended on a live Sheets read, because every release now belongs to an evaluation, and that every student's poll read the whole `Students` tab. Both were fixed at the user's direct request.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 151 | Done | The booking attendance check has a 3-second limit and falls back to the `evaluation_attendance` mirror when Sheets fails | A booking succeeds during a Sheets outage, and a student mirrored as evaluated is still rejected `ALREADY_EVALUATED` |
| 152 | Done | `GET /api/slots` reads attendance from the mirror; new `mirror_refreshes` claim lets one instance refresh it from one sheet read per minute | Polling costs at most one directory read a minute in total, and a Sheets failure no longer reports students as already evaluated |
| 153 | Done | `GET /api/slots` returns only today and later | Slots from earlier days are absent from the student list |
| 154 | Done | Slot polling skips ticks while the tab is hidden | A hidden tab makes no poll requests |
| 155 | Done | Data model, API, architecture and rules describe the mirror's new role | No document still says the slot list reads Sheets live or fails closed |

### Book a Slot guidance

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 156 | Done | `bookingHintFor` derives the page's guidance from slot statuses, replacing a message that treated any booking as covering every release | A student with a booking in one release is told they can still book an open slot in another; the clash message appears only when a slot is actually Unavailable |

### Coverage by evaluation

Coverage summed every slot and booking ever made, so finished Mid-Point data would have shown the Final as nearly fully booked. Each evaluation now has its own view, and no stored data changes.

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 157 | Done | `GET /api/admin/coverage` takes an `evaluationId` and returns that evaluation's seats, shortage, student statuses, days and admins; `/coverage/daily` is folded into it | Mid-Point totals match the previous page, and a Final with no slots reports every student as needing one |
| 158 | Done | The Coverage page gains an evaluation selector, opening on the most recently released evaluation, plus status filters, each student's slot and a release-more-slots warning | Both views work in the browser, and the page moves to Final once a Final slot exists |
| 159 | Done | API, rules and README describe the new endpoint | No document still describes all-time coverage or `/coverage/daily` |

### Loading skeletons

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 160 | Done | Page-shaped skeletons replace the `LoadingState` spinner on every page and the session check; Coverage shows one while switching evaluation; Log Out and the slot release form's separately loaded fields show progress | No page shows a blank or stale region while its data loads, and screen readers still hear what is loading |

### Seats counter and Sessions

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 161 | Done | New `evaluation_settings` collection and `seatTotalService`; admins set an evaluation's promised seat total on Release/Manage Slots; `GET /api/slots` returns `seats`, shown to students as an app-bar pill | Students see "N of 295 seats left" fall as bookings happen, a makeup release for another evaluation does not hide it, and nothing shows until a total is set |
| 162 | Done | `GET /api/admin/sessions` returns each slot's `evaluationId` and students' `attendance`; the Sessions page shows one evaluation at a time, opens on today, adds a status summary and filter, shows each student's recorded state, and styles links as buttons without nesting | A finished Final session with only Mid-Point marks reads Marks pending, not Done |

### Marks distribution

| Phase | Status | What it does | Done when |
|---|---|---|---|
| 163 | Done | `GET /api/admin/marks-distribution` counts totals per 10-mark range for one evaluation (by mentor, own by default, and by day) and for Mid-Point + Final combined (students present in both); a Marks tab after Coverage draws both as bar-and-curve SVG charts with Copy image / Download PNG, refreshed by a single Sync button | An admin sees their own students' spread, can switch mentor and day, sees the cohort's combined spread, and a mark saved on a roster appears after Sync |
