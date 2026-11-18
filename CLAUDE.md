# CLAUDE.md

## Top Priority Rule
All work must be committed using small, meaningful commits. Never bundle a large amount of work into a single commit — commit one logical change at a time, as soon as it's complete and coherent on its own.

Claude must never run `git push`, under any circumstances. Committing locally is fine; all pushes to any remote are done manually by the user.

## Project Overview
A slot-booking system for students, where an admin pre-provisions login credentials and controls which one-hour slots are bookable. Students log in and book into a slot (joining an existing one if under capacity) up to a hard cap of 4 per slot, so each student gets a 15-minute viva window. A student may hold at most one booking per admin release ("batch"), and can book again once a different batch is released.

## Tech Stack
- Language/Runtime: Node.js
- Frontend: React + Tailwind CSS (Vite SPA)
- Backend: Node.js + Express, deployed on Vercel as a serverless function
- Database: MongoDB (Mongoose) for slots/bookings/admin config; Google Sheets (via `googleapis`, service account) for student credentials and a booking-log mirror
- Key libraries: `express`, `mongoose`, `googleapis`, `jsonwebtoken` (or `jose`) for JWT cookie auth

See [docs/architecture.md](docs/architecture.md) and [docs/data-model.md](docs/data-model.md) for full detail.

## Data Model Summary
- `slots` (Mongo): date, startHour, endHour, startMinute, endMinute, batchId, isOpenByAdmin, bookedCount — start times are quarter-hourly (`:00`/`:15`/`:30`/`:45`), and a slot is always exactly one hour
- `bookings` (Mongo): slotId, studentUsername, batchId, bookedAt — unique on (batchId, studentUsername)
- `admin_config` (Mongo): slot release batches (`type: 'slot_release'`), each holding the exact `{date, hourBlocks}` payload an admin submitted
- `Credentials` tab (Google Sheet): username, password, studentName — read live on every login
- `BookingLog` tab (Google Sheet): async mirror of `bookings`, non-blocking

Full schema: [docs/data-model.md](docs/data-model.md). Decision rationale: [docs/architecture-decision-record/0001-mongodb-and-google-sheets-hybrid-datastore.md](docs/architecture-decision-record/0001-mongodb-and-google-sheets-hybrid-datastore.md).

## Critical Business Rules (re-read before touching booking logic)
1. Students log in with credentials ADMIN creates/provides — no self-signup.
2. After login, students see available slots and can book one.
3. Bookable days: any calendar date the admin explicitly picks — there is no Saturday/Sunday restriction.
4. Slots are released in admin-picked date-range batches (one `POST /admin/slots/release` call = one batch); admin controls exactly which dates and hours each batch covers.
5. Each slot is exactly 1 hour long. It may start on any quarter hour (`:00`, `:15`, `:30`, `:45`), so two released slots can overlap — that is the admin's call, not an error.
6. Admin controls which slots (date + hour) are open/visible to students — nothing is bookable unless admin has explicitly enabled it.
7. Booking: empty slot → becomes active with that student; under-capacity slot → student joins it (no new slot created); hard cap of 4 students/slot; full slot shows FULL/blocked.
8. A student may hold at most one booking per batch — booking a different slot in the same batch is rejected, but a student can book again once a different batch is released.
9. All data (students, slots, bookings, admin config) is stored in a structured, normalized way — split across MongoDB collections and Google Sheets tabs (see Data Model Summary), never as one messy flat store.
10. VIVA marks are held from a student by default once entered — an admin must explicitly release each evaluation (Mid-Point and Final separately) before that student sees it. The admin always sees the true marks regardless of hold state.

## Conventions
- Naming: camelCase for JS/TS, snake_case is not used — MongoDB fields also use camelCase (e.g. `startHour`, `bookedCount`)
- Error handling: always use typed errors, never throw strings
- Commits: Conventional Commits (feat:, fix:, refactor:); each commit must be small and self-contained — see Top Priority Rule
- Tests: every new function needs a unit test; TDD for core logic; the booking service specifically needs a concurrency test (parallel requests against one slot)
- Auth: JWT in httpOnly cookies, stateless — no in-memory session store (this is a serverless deployment)

## Commands
- `cd client && npm run dev` — Vite dev server for the React client
- `cd client && npm run build` — production client build
- `cd server && npm run dev` — Express server with auto-restart (`node --watch`)
- `cd server && npm start` — Express server, no watch
- `npm run lint` (from `client/` or `server/`) — oxlint
- `npx prettier --write .` (from repo root) — format
- `cd server && npm test` — unit, concurrency, and integration tests (`node --test`), against an isolated `nstep_test` Mongo database, never production

## Do NOT
- Do NOT bundle multiple unrelated changes, or a large chunk of work, into a single commit — commit small, logical, meaningful units as you go.
- Do NOT run `git push` (or any command that pushes to a remote) for any reason — the user pushes manually, always.
- Do NOT let a booking take a slot's `bookedCount` above 4 under any circumstance, including concurrent requests — capacity checks must be atomic (a single conditional DB operation), never a separate read-then-write.
- Do NOT allow booking on a slot the admin has not explicitly opened (`isOpenByAdmin: true`), checked server-side on every write — never trust a client-side filtered list.
- Do NOT allow a student to hold more than one booking per batch (this also blocks booking the same slot twice, since a slot's batch never changes) — enforced via a unique index on `(batchId, studentUsername)`, not just an application-level check.
- Do NOT lose or block a booking because of a Google Sheets failure, timeout, or rate limit — the Sheets sync is async and best-effort; MongoDB is the sole source of truth for bookings.
- Do NOT cache student credentials — always read the Google Sheet live on login, per the agreed design.
- Do NOT introduce a local file-based datastore (e.g. .xlsx) — the deployment target (Vercel serverless) has no persistent local filesystem.
- Do NOT write application code for a phase that hasn't been explicitly approved — see [.claude/phases.md](.claude/phases.md).
