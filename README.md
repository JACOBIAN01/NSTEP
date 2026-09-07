# NSTEP

A slot-booking system built for real concurrency. An administrator pre-provisions student credentials and controls which one-hour slots are bookable. Students log in and book into a slot, joining an existing one if it is under capacity, up to a hard cap of five students per slot. Capacity is enforced atomically, even when more than 100 students attempt to book the same slot simultaneously.

No self-signup. No client-trusted state. No bookings lost if a third-party API becomes unavailable.

## Table of contents

- [Why this exists](#why-this-exists)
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

Slot release produces a surge in demand rather than a gradual trickle. When the administrator opens a new batch of slots, every student competes for one of five seats in the most popular hour. The system is designed around that single moment of contention; every other component, including authentication, admin configuration, and the Sheets integration, is deliberately kept simple by comparison.

## Engineering highlights

The parts of this codebase most worth reading first:

- **[`bookingService.bookSlot`](server/src/services/bookingService.js)**: a single MongoDB transaction that atomically gates capacity (`bookedCount < 5`) and rejects double-booking through a unique index on `(slotId, studentUsername)`. The capacity increment is automatically rolled back if the booking insert fails, eliminating the read-then-write race window entirely. See [ADR 0003](docs/architecture-decision-record/0003-atomic-transactional-booking.md).
- **A reproduced concurrency defect, identified and resolved.** By default, `session.withTransaction()` silently retries a write-conflicted transaction for up to two minutes, a behavior confirmed by inspecting the MongoDB driver source after investigating intermittent test hangs. The fix applies a bounded `timeoutMS`, so a losing request now fails quickly with a typed, retryable error instead of hanging. Documented in [`architecture.md`](docs/architecture.md#bounding-the-transaction-against-contention).
- **A fire-and-forget synchronization mechanism that cannot lose data.** Every booking is mirrored to a Google Sheet for administrative visibility, but Google Sheets is never on the critical path. A failed append is persisted to a `sync_failures` collection and drained by a scheduled retry job, so a third-party outage degrades reporting latency without ever affecting booking correctness. See [ADR 0005](docs/architecture-decision-record/0005-async-best-effort-sheets-sync.md).
- **Forty-two tests across three categories, run against one real database.** Unit tests cover every booking rule (including the batch-scoped booking limit), a concurrency test issues twenty genuinely parallel booking requests against a single slot, and integration tests boot the real Express application and exercise it over HTTP. All three suites run against an isolated database on the actual MongoDB Atlas cluster; none rely on mocks. See [Testing](#testing).

## Tech stack

| Layer | Choice | Rationale |
|---|---|---|
| Frontend | React with Tailwind CSS (Vite SPA) | Two small, distinct surfaces (student, admin) behind one build |
| Backend | Node.js with Express | Deployed as a single Vercel serverless function alongside the static frontend |
| Primary datastore | MongoDB (Mongoose) | The one place atomic multi-document writes are non-negotiable: capacity and booking commit together or not at all |
| Credentials and reporting | Google Sheets API | The administrator already manages students there; keeping it authoritative avoids a second, driftable copy |
| Auth | JWT in an httpOnly cookie | Stateless design, with no session store to lose between serverless cold starts |
| Tests | Node's built-in `node --test` | No added test-framework dependency |

Full rationale for each of these decisions: [docs/architecture-decision-record/](docs/architecture-decision-record/).

## Architecture

```
┌─────────────┐        ┌──────────────────────────┐        ┌─────────────────┐
│   Browser   │──────▶ │   Express API (Vercel     │──────▶ │  MongoDB Atlas   │
│  React SPA  │        │   serverless function)     │        │  slots/bookings  │
└─────────────┘        │                            │        │  admin config    │
                        │  authGuard / adminGuard    │        └─────────────────┘
                        │  bookingService (txn)      │
                        │  slotService                │        ┌─────────────────┐
                        │  sheetsSyncService ────────┼──────▶ │  Google Sheets   │
                        └──────────────────────────┘         │  Credentials     │
                              ▲                                │  BookingLog      │
                              │ hourly                          └─────────────────┘
                        ┌──────────────┐
                        │ Vercel Cron   │  retries failed BookingLog appends
                        └──────────────┘
```

Each request produces one atomic write and, where applicable, one best-effort side effect that can never block it. Full request flows and the reasoning behind the project structure are documented in [docs/architecture.md](docs/architecture.md).

## Getting started

**Prerequisites**: Node 20 or later, a MongoDB Atlas cluster (replica-set transactions are required; Atlas provides this by default), and a Google service account with Editor access on a spreadsheet holding `Credentials` and `BookingLog` tabs.

```bash
# 1. Configure environment
cp .env.example .env   # fill in MONGODB_URI, JWT_SECRET, GOOGLE_SHEETS_*, CRON_SECRET_*, CRON_SECRET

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
| `npm test` | `server/` | 42 tests against an isolated `nstep_test` database, never production |
| `npm run lint` | `client/`, `server/` | oxlint |
| `npx prettier --write .` | repo root | Format |

## API surface

14 application endpoints spanning student authentication, admin slot management, and booking, plus one bearer-token-guarded cron route and a health check. Full request and response bodies and every error code are documented in **[docs/api-spec.md](docs/api-spec.md)**.

```
POST   /api/auth/login              POST   /api/admin/auth/login
POST   /api/auth/logout             POST   /api/admin/auth/logout
GET    /api/auth/me                 GET    /api/admin/me
GET    /api/slots                   GET    /api/admin/slots
POST   /api/bookings                POST   /api/admin/slots/release
GET    /api/bookings/me             PATCH  /api/admin/slots/:id
                                     GET    /api/admin/sessions

GET    /api/cron/retry-sync         GET    /api/health
```

## Testing

```bash
cd server && npm test
```

| Suite | What it proves |
|---|---|
| `tests/unit/bookingService.test.js` | Every booking rule in isolation: empty slot, join under-capacity, reject full, reject not-open, reject already-booked, reject a second slot in the same release batch, allow a booking in a different batch, reject missing or invalid slot |
| `tests/unit/bookingService.concurrency.test.js` | Twenty truly parallel bookings never produce more than five committed, never duplicate a student, and `bookedCount` never drifts from actual `Booking` documents |
| `tests/integration/*.test.js` | The real Express application, booted on an ephemeral port and driven over HTTP: authentication, role guarding, admin slot management, and the full booking flow's status codes |

All three suites run against the real MongoDB Atlas cluster, isolated in a dedicated `nstep_test` database that uses the same infrastructure as production. Nothing is mocked, and production data is never touched. See [docs/architecture.md#testing](docs/architecture.md#testing) for exactly how that isolation and the Sheets-side test cleanup work.

## Deployment

A single Vercel project: one serverless function for the API, one static build for the client, and one cron job draining the Sheets retry queue. The full environment-variable list, deploy steps, and a pre-launch checklist are documented in **[docs/deployment.md](docs/deployment.md)**.

## Documentation

| Doc | Covers |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Request flows, stack choices, project structure, testing approach |
| [docs/api-spec.md](docs/api-spec.md) | Every endpoint: authentication, request and response bodies, error codes |
| [docs/data-model.md](docs/data-model.md) | MongoDB collections and Google Sheets tab schemas |
| [docs/deployment.md](docs/deployment.md) | Vercel environment variables, deploy steps, pre-launch checklist |
| [docs/architecture-decision-record/](docs/architecture-decision-record/) | Why things are built the way they are, including trade-offs and consequences |
| [CLAUDE.md](CLAUDE.md) | Business rules, conventions, and hard constraints for anyone, human or AI, working on this codebase |
| [.claude/phases.md](.claude/phases.md) | The phased build plan and its current status |

## Known limitations

- **No student-initiated cancellation.** A student cannot cancel a slot once booked — out of scope for version 1 by design (see `database.md`). An **admin** can remove one student from a session, or remove the session entirely.
- **No live Sheets-quota backoff.** A rate-limited Sheets read fails the login attempt outright rather than retrying transparently. Login throttling now caps the main source of that pressure — a locked account costs no read at all — but a genuine burst still fails rather than queueing. Called out explicitly in `architecture.md` rather than left implicit.
- **No Google Meet link on a slot yet.** Still an open design question — a single administrator-set link, or one per slot. The favoured shape is one shared link revealed only during a student's own viva window, which the countdown already computes, but it has not been scheduled into a phase.
- **The sessions list is not paginated.** Grouping by slot cut the row count fivefold and the date filter narrows it further, so this is deliberate debt rather than an oversight; `.claude/phases.md` records the volume trigger and the three things that must be resolved first.

---

Built phase by phase, with each phase approved and verified against real infrastructure before the next began. See [.claude/phases.md](.claude/phases.md) for the full history.
