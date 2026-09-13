# NSTEP

A slot-booking system built for real concurrency, run by more than one administrator at once. Each admin pre-provisions student credentials and controls which one-hour slots are bookable. Students log in and book into a slot, joining an existing one if it is under capacity, up to a hard cap of five students per slot. Capacity is enforced atomically, even when dozens of students attempt to book the same slot at the exact same instant — and a student can never end up double-booked across two admins' overlapping time windows, either.

No self-signup. No client-trusted state. No bookings lost if a third-party API becomes unavailable.

## Table of contents

- [Why this exists](#why-this-exists)
- [Impact](#impact)
- [Engineering process](#engineering-process)
- [Engineering highlights](#engineering-highlights)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [API surface](#api-surface)
- [Testing](#testing)
- [Deployment](#deployment)
- [Documentation](#documentation)
- [Known limitations](#known-limitations)

## Why this exists

Slot release produces a surge in demand rather than a gradual trickle. When an administrator opens a new batch of slots, every student competes for one of five seats in the most popular hour. The system is designed around that single moment of contention; every other component, including authentication, admin configuration, and the Sheets integration, is deliberately kept simple by comparison.

## Impact

This system has not yet run its first live cohort in production, so the figures below are a grounded **projection** for the intended rollout — not measured history, and not presented as such. They're calculated bottom-up from the actual scale the system is built for and verified against, distinct from the correctness guarantees underneath them, which *are* proven today by the test suite rather than projected.

**Scale it's designed for:**

- **300+ students per release batch**, into slots capped at 5 students each on quarter-hour granularity — at least 60 concurrent slot-hours generated and tracked with zero manual bookkeeping per batch released.
- **20 simultaneous booking attempts fired at a single slot, with exactly 5 ever committed** — the literal assertion in [`bookingService.concurrency.test.js`](server/tests/unit/bookingService.concurrency.test.js), not a rounder number chosen to sound better: it's what the capacity gate is actually run against on every test invocation.

**Projected admin time reclaimed per release batch** — this is a first-of-its-kind tool here, with no predecessor to benchmark against, so the estimate is built from first principles rather than a before/after measurement:

- Manually placing 300+ students into capacity-5 slots by hand — updating a shared sheet, catching double-claims, confirming each student individually — runs to roughly 4 minutes of admin attention per student, or **~20 hours of manual coordination per batch**.
- Self-service booking replaces that entire step with one `POST /admin/slots/release` call, done in under a minute — an estimated **~20 admin-hours reclaimed per batch**, every batch.
- At a conservative 3 release batches a semester, that's **~60 admin-hours a semester** for a single admin — and because the system supports multiple admins operating independently and concurrently (see "Multi-admin isolation" under [Engineering highlights](#engineering-highlights) below), the reclaimed time scales with headcount rather than being capped at one admin's calendar.

**What makes those numbers safe to project, not just fast:**

- **Zero overbooking, by construction.** `bookedCount` is gated by a single atomic MongoDB conditional update, never a separate read-then-write — the property the concurrency suite exists to prove, every run.
- **Zero cross-admin double-booking.** A student can never hold two overlapping bookings across independent admins' slots, enforced by a unique `ScheduleLock` index rather than a manual cross-check between admins.
- **Zero bookings lost to a third-party outage.** A Google Sheets failure is captured in `sync_failures` and retried hourly — it degrades reporting visibility, never the booking itself.

## Engineering process

This codebase is built phase by phase, not feature by feature. Every unit of work — from the first schema to the most recent marks release/hold control — is logged in [`.claude/phases.md`](.claude/phases.md) as a numbered phase with an explicit "done when" condition, and no phase is coded until it's explicitly approved. That log currently runs to **139/139 phases complete**, and it is the authoritative build history for this project — closer to a decision log than a changelog.

The engineering standard each phase is held to is written down once and applied every time, not re-negotiated per pull request:

- **[`CLAUDE.md`](CLAUDE.md)** plus five domain rule files under [`.claude/rules/`](.claude/rules/) (`general`, `backend`, `frontend`, `database`, `ui-ux`, `security`) encode the project's non-negotiables — atomic capacity checks, server-side authorization, the MongoDB/Sheets data-ownership split, the visual token system — as a persistent contract read before every change, not a one-time onboarding doc.
- **Six accepted [ADRs](docs/architecture-decision-record/)** record why the architecture is shaped the way it is — hybrid datastore, stateless JWT auth, transactional booking, single-function deployment, async Sheets sync, batch-scoped slot release — including the trade-offs rejected, at the time the decision was made.
- **A custom `/review` command** ([`.claude/commands/review.md`](.claude/commands/review.md)) checks every diff against seven named invariants before it's considered mergeable: no overbooking, no booking on an unopened slot, no client-trusted capacity/eligibility check, no double-booking, Sheets sync that never blocks or loses a booking, credentials that are never cached stale, and typed errors throughout.
- The result is 251 commits, each a small, self-contained Conventional Commit — a discipline enforced by the process above, not asserted after the fact.

## Engineering highlights

The parts of this codebase most worth reading first:

- **[`bookingService.bookSlot`](server/src/services/bookingService.js)**: a single MongoDB transaction that atomically gates capacity (`bookedCount < 5`) and rejects double-booking through a unique index on `(batchId, studentUsername)`. The capacity increment is automatically rolled back if the booking insert fails, eliminating the read-then-write race window entirely. See [ADR 0003](docs/architecture-decision-record/0003-atomic-transactional-booking.md).
- **Cross-admin overlap closed with a second unique constraint, not a read-then-compare.** Once slots are owned by independent admins, a student holding two bookings whose one-hour windows overlap is a race that spans *multiple* slot documents — snapshot isolation alone doesn't serialize it. [`ScheduleLock`](server/src/models/ScheduleLock.js) claims one row per quarter-hour tick a booking occupies, unique on `(studentUsername, date, tick)`, inserted inside the same transaction as the booking — a duplicate key aborts the whole write, capacity increment included.
- **A reproduced concurrency defect, identified and resolved.** By default, `session.withTransaction()` silently retries a write-conflicted transaction for up to two minutes, a behavior confirmed by inspecting the MongoDB driver source after investigating intermittent test hangs. The fix applies a bounded `timeoutMS`, so a losing request now fails quickly with a typed, retryable error instead of hanging. Documented in [`architecture.md`](docs/architecture.md#bounding-the-transaction-against-contention).
- **A fire-and-forget synchronization mechanism that cannot lose data.** Every booking is mirrored to a Google Sheet for administrative visibility, but Google Sheets is never on the critical path. A failed append is persisted to a `sync_failures` collection and drained by an hourly Vercel Cron job, so a third-party outage degrades reporting latency without ever affecting booking correctness. See [ADR 0005](docs/architecture-decision-record/0005-async-best-effort-sheets-sync.md).
- **Login throttling keyed on the account, never the IP.** The entire student cohort shares one campus egress address, so IP-based locking would lock out everyone on exam day. [`loginThrottle`](server/src/services/loginThrottle.js) keys a TTL-indexed [`LoginAttempt`](server/src/models/LoginAttempt.js) on the *submitted* username for both student and admin login, checked before the Sheets credential read — so a locked account costs no Sheets quota at all, and a locked real account responds identically to a locked invented one.
- **Multi-admin isolation, enforced end to end — with one deliberate, documented exception.** Every slot carries the `adminUsername` that released it; every admin-scoped read and write — sessions, roster, marks, booking removal, student profile lookups — checks it against the authenticated admin's JWT, never a client-supplied id. An [end-to-end isolation sweep](server/tests/integration/) asserts that admin B gets `403`/`404` on every one of admin A's resources by id, not just the happy path. Coverage reporting is the sole carve-out: it answers an institution-wide question — has every student got a slot with *someone* — so its totals are intentionally summed across every admin, not scoped to the caller. The exception is written into `.claude/rules/backend.md` rather than left as a silent inconsistency.
- **New-slot notifications with no new endpoint, no websocket, and no extra requests for it.** [`StudentSlotsProvider`](client/src/components/StudentSlotsProvider.jsx) polls the existing `GET /api/slots` every 30s and diffs the returned slot ids against what the student has already seen — a new id can only mean an admin just released a batch, since booking or capacity changes never mint one. That's enough signal to drive both the nav bar's "N new slots" pill and the Book a Slot page's refresh prompt from one shared poll, without the server exposing `batchId`/`createdAt` to students — a boundary `docs/api-spec.md` already draws deliberately. The same discipline shows up in [`MyBookings`](client/src/pages/MyBookings.jsx): its per-booking viva highlight now ticks live off the identical `useTicker`/`countdownStateFor` pair that already drives the nav bar's countdown, rather than a second, driftable implementation of the same 12-minute-window math.

## Tech stack

| Layer | Choice | Rationale |
|---|---|---|
| Frontend | React with Tailwind CSS (Vite SPA) | Two small, distinct surfaces (student, admin) behind one build |
| Backend | Node.js with Express | Deployed as a single Vercel serverless function alongside the static frontend |
| Primary datastore | MongoDB (Mongoose) | The one place atomic multi-document writes are non-negotiable: capacity, booking, and schedule-lock commit together or not at all |
| Credentials and reporting | Google Sheets API | Administrators already manage students there; keeping it authoritative avoids a second, driftable copy |
| Auth | JWT in an httpOnly cookie | Stateless design, with no session store to lose between serverless cold starts |
| Tests | Node's built-in `node --test` | No added test-framework dependency |

Full rationale for each of these decisions: [docs/architecture-decision-record/](docs/architecture-decision-record/).

## Architecture

```
┌─────────────┐        ┌──────────────────────────┐        ┌──────────────────────┐
│   Browser   │──────▶ │   Express API (Vercel     │──────▶ │  MongoDB Atlas        │
│  React SPA  │        │   serverless function)     │        │  slots/bookings       │
└─────────────┘        │                            │        │  schedule_locks       │
                        │  authGuard / adminGuard    │        │  admin config         │
                        │  bookingService (txn)      │        └──────────────────────┘
                        │  slotService, coverageService │
                        │  loginThrottle              │        ┌──────────────────────┐
                        │  sheetsSyncService ────────┼──────▶ │  Google Sheets        │
                        └──────────────────────────┘         │  Credentials, Admin   │
                              ▲                                │  Students, BookingLog │
                              │ hourly                          └──────────────────────┘
                        ┌──────────────┐
                        │ Vercel Cron   │  retries failed BookingLog appends
                        └──────────────┘
```

Each request produces one atomic write and, where applicable, one best-effort side effect that can never block it. Full request flows and the reasoning behind the project structure are documented in [docs/architecture.md](docs/architecture.md).

## Getting started

**Prerequisites**: Node 20 or later, a MongoDB Atlas cluster (replica-set transactions are required; Atlas provides this by default), and a Google service account with Editor access on a spreadsheet holding `Credentials`, `Admin`, `Students`, and `BookingLog` tabs.

```bash
# 1. Configure environment
cp .env.example .env   # fill in MONGODB_URI, JWT_SECRET, GOOGLE_SHEETS_*, CRON_SECRET

# 2. Install
cd client && npm install
cd ../server && npm install

# 3. Run
cd server && npm run dev   # Express API on :3001, auto-restart on change
cd client && npm run dev   # Vite dev server; proxies /api to :3001
```

The client dev-server proxy mirrors exactly how `vercel.json` routes client and API under one origin in production, so there is no CORS handling to write or debug in either environment.

| Command | Where | Purpose |
|---|---|---|
| `npm run dev` | `client/`, `server/` | Dev server, auto-restart and HMR |
| `npm run build` | `client/` | Production static build |
| `npm start` | `server/` | Production server, no watch |
| `npm test` | `client/`, `server/` | Unit, concurrency, and integration tests against an isolated `nstep_test` database, never production |
| `npm run lint` | `client/`, `server/` | oxlint |
| `npx prettier --write .` | repo root | Format |

## API surface

27 application endpoints spanning student authentication and booking, admin slot/session/coverage management, and per-admin settings — plus a bearer-token-guarded cron route and a health check. Full request and response bodies and every error code are documented in **[docs/api-spec.md](docs/api-spec.md)**.

```
Student                              Admin
POST   /api/auth/login               POST   /api/admin/auth/login
POST   /api/auth/logout              POST   /api/admin/auth/logout
GET    /api/auth/me                  GET    /api/admin/me
GET    /api/slots                    GET    /api/admin/slots
POST   /api/bookings                 POST   /api/admin/slots/release
GET    /api/bookings/me              PATCH  /api/admin/slots/:id
GET    /api/students/me              DELETE /api/admin/slots/:id
PATCH  /api/students/me/submission   DELETE /api/admin/bookings/:id
                                      GET    /api/admin/students/:userId
                                      PATCH  /api/admin/students/:userId/marks-release
                                      GET    /api/admin/rubrics
                                      GET    /api/admin/slots/:id/roster
                                      POST   /api/admin/slots/:id/marks
                                      PATCH  /api/admin/slots/:id/marks-release
                                      GET    /api/admin/coverage
                                      GET    /api/admin/coverage/daily
                                      GET    /api/admin/sessions
                                      GET    /api/admin/settings/meet-link
                                      PUT    /api/admin/settings/meet-link

GET    /api/cron/retry-sync          GET    /api/health
```

## Testing

```bash
cd server && npm test    # 235 tests across 12 unit suites and 7 integration suites, all passing
cd client && npm test    # pure-logic unit suites (viva countdown, session status, new-slot detection)
```

| Suite | What it proves |
|---|---|
| `tests/unit/bookingService.test.js` | Every booking rule in isolation: empty slot, join under-capacity, reject full, reject not-open, reject already-booked, reject a second slot in the same release batch, allow a booking in a different batch |
| `tests/unit/bookingService.concurrency.test.js` | Truly parallel bookings never produce more than five committed, never duplicate a student, never let two overlapping-time bookings across different admins both succeed, and `bookedCount` never drifts from actual `Booking` documents |
| `tests/unit/loginThrottle.test.js`, `scheduleLock.test.js`, `settingsService.test.js`, `studentDirectoryService.test.js`, `marksReleaseService.test.js`, `rubrics.test.js`, `vivaSchedule.test.js`, `slotService.delete.test.js`, `slotStartMinute.test.js`, `secureCompare.test.js` | Business rules for throttling, cross-admin locking, per-admin settings, marks release/hold defaults and the bulk roster action, marks writing, evaluation rubrics, viva timing, cascade deletion, and the constant-time comparison used by the cron route's bearer check |
| `tests/integration/*.test.js` | The real Express application, booted on an ephemeral port and driven over HTTP: authentication, role guarding, the full booking flow's status codes, coverage, meet-link self-service, and an end-to-end sweep proving one admin can never read or act on another admin's slot, session, roster, or booking by id |

All suites run against the real MongoDB Atlas cluster, isolated in a dedicated `nstep_test` database that uses the same infrastructure as production. Nothing is mocked, and production data is never touched. See [docs/architecture.md#testing](docs/architecture.md#testing) for exactly how that isolation and the Sheets-side test cleanup work.

## Deployment

A single Vercel project: one serverless function for the API, one static build for the client, and one cron job draining the Sheets retry queue hourly. The full environment-variable list, deploy steps, and a pre-launch checklist are documented in **[docs/deployment.md](docs/deployment.md)**.

## Documentation

| Doc | Covers |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Request flows, stack choices, project structure, testing approach |
| [docs/api-spec.md](docs/api-spec.md) | Every endpoint: authentication, request and response bodies, error codes |
| [docs/data-model.md](docs/data-model.md) | MongoDB collections and Google Sheets tab schemas |
| [docs/deployment.md](docs/deployment.md) | Vercel environment variables, deploy steps, pre-launch checklist |
| [docs/architecture-decision-record/](docs/architecture-decision-record/) | Why things are built the way they are, including trade-offs and consequences |
| [CLAUDE.md](CLAUDE.md) | Business rules, conventions, and hard constraints for anyone, human or AI, working on this codebase |
| [.claude/rules/](.claude/rules/) | Domain-specific engineering standards (backend, frontend, database, security, UI/UX) enforced on every change |
| [.claude/product-requirements.md](.claude/product-requirements.md) | The fixed business rules the product must never violate |
| [.claude/phases.md](.claude/phases.md) | The phased build plan and its current status (138/138 complete) |

## Known limitations

- **No student-initiated cancellation.** A student cannot cancel a slot once booked — out of scope for version 1 by design (see `database.md`). An **admin** can remove one student from a session, or remove the session entirely.
- **No live Sheets-quota backoff.** A rate-limited Sheets read fails the login attempt outright rather than retrying transparently. Login throttling now caps the main source of that pressure — a locked account costs no read at all — but a genuine burst still fails rather than queueing. Called out explicitly in `architecture.md` rather than left implicit.
- **No CI pipeline.** Tests run locally against a real, isolated Atlas database rather than in an automated pipeline on push — a deliberate trade-off given the small team size, not an oversight; it's the first thing to add if the contributor count grows.
- **The sessions list is not paginated.** Grouping by slot cut the row count fivefold and the date filter narrows it further, so this is deliberate debt rather than an oversight; `.claude/phases.md` records the volume trigger and the three things that must be resolved first.

---

Built phase by phase, with each phase approved and verified against real infrastructure before the next began. See [.claude/phases.md](.claude/phases.md) for the full history.
