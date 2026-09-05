# NSTEP

A weekend slot-booking system built for real concurrency: an admin pre-provisions student credentials and controls which one-hour slots are bookable; students log in and book into a slot — joining an existing one if it's under capacity — up to a hard cap of 5 students, enforced atomically even when 100+ students hit the same slot at the same instant.

No self-signup. No client-trusted state. No lost bookings if a third-party API goes down.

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

Slot release is a stampede, not a trickle: the admin opens a weekend and every student wants one of five seats in the popular hour. The whole system is designed around that one moment — everything else (auth, admin config, the Sheets integration) is deliberately simple by comparison.

## Engineering highlights

The parts of this codebase most worth reading first:

- **[`bookingService.bookSlot`](server/src/services/bookingService.js)** — a single MongoDB transaction that atomically gates capacity (`bookedCount < 5`) *and* rejects double-booking (a unique index on `(slotId, studentUsername)`), with the increment auto-rolled-back if the insert fails. No read-then-write race window, ever. See [ADR 0003](docs/architecture-decision-record/0003-atomic-transactional-booking.md).
- **A real, reproduced concurrency bug, found and fixed.** `session.withTransaction()` silently retries a write-conflicted transaction for up to *two minutes* by default — confirmed by reading the MongoDB driver source after chasing intermittent test hangs. Fixed with a bounded `timeoutMS`, so a losing request now fails fast with a typed, retryable error instead of hanging. Documented in [`architecture.md`](docs/architecture.md#bounding-the-transaction-against-contention).
- **Fire-and-forget sync that can't lose data.** Every booking is mirrored to a Google Sheet for admin visibility, but Sheets is never on the critical path — a failed append is persisted to a `sync_failures` collection and drained by a scheduled retry job, so a third-party outage degrades reporting latency, never booking correctness. See [ADR 0005](docs/architecture-decision-record/0005-async-best-effort-sheets-sync.md).
- **26 tests, 3 kinds, one real database.** Unit tests for every booking rule, a concurrency test that fires 20 genuinely parallel bookings at one slot, and integration tests that boot the real Express app and drive it over HTTP — all against an isolated database on the actual MongoDB Atlas cluster, never mocks. See [Testing](#testing).

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + Tailwind CSS (Vite SPA) | Two small, distinct surfaces (student, admin) behind one build |
| Backend | Node.js + Express | Deployed as a single Vercel serverless function alongside the static frontend |
| Primary datastore | MongoDB (Mongoose) | The one place atomic multi-document writes are non-negotiable (capacity + booking, together or not at all) |
| Credentials & reporting | Google Sheets API | Admin already manages students there; keeping it the source of truth avoids a second, driftable copy |
| Auth | JWT in an httpOnly cookie | Stateless — no session store to lose between serverless cold starts |
| Tests | Node's built-in `node --test` | Zero added test-framework dependency |

Full rationale for each of these: [docs/architecture-decision-record/](docs/architecture-decision-record/).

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

One request in, one atomic write out, one best-effort side effect that can never block it. Full request flows and the reasoning behind the project structure: [docs/architecture.md](docs/architecture.md).

## Getting started

**Prerequisites**: Node 20+, a MongoDB Atlas cluster (needs replica-set transactions — Atlas has this by default), and a Google service account with Editor access on a spreadsheet holding `Credentials` and `BookingLog` tabs.

```bash
# 1. Configure environment
cp .env.example .env   # fill in MONGODB_URI, JWT_SECRET, ADMIN_PASSWORD, GOOGLE_SHEETS_*, CRON_SECRET

# 2. Install
cd client && npm install
cd ../server && npm install

# 3. Run
cd server && npm run dev   # Express API on :3001, auto-restart on change
cd client && npm run dev   # Vite dev server — proxies /api to :3001
```

The client dev-server proxy mirrors exactly how `vercel.json` routes client and API under one origin in production, so there's no CORS handling to write or debug in either environment.

| Command | Where | Does |
|---|---|---|
| `npm run dev` | `client/`, `server/` | Dev server, auto-restart/HMR |
| `npm run build` | `client/` | Production static build |
| `npm start` | `server/` | Production server, no watch |
| `npm test` | `server/` | 26 tests against an isolated `nstep_test` database — never production |
| `npm run lint` | `client/`, `server/` | oxlint |
| `npx prettier --write .` | repo root | Format |

## API surface

16 application endpoints across student auth, admin slot management, and booking, plus one bearer-token-guarded cron route and a health check. Full request/response bodies and every error code: **[docs/api-spec.md](docs/api-spec.md)**.

```
POST   /api/auth/login              POST   /api/admin/auth/login
POST   /api/auth/logout             POST   /api/admin/auth/logout
GET    /api/auth/me                 GET    /api/admin/me
GET    /api/slots                   GET    /api/admin/slot-template
POST   /api/bookings                PUT    /api/admin/slot-template
GET    /api/bookings/me             GET    /api/admin/slots
                                     POST   /api/admin/slots/release
                                     PATCH  /api/admin/slots/:id
                                     GET    /api/admin/bookings

GET    /api/cron/retry-sync         GET    /api/health
```

## Testing

```bash
cd server && npm test
```

| Suite | What it proves |
|---|---|
| `tests/unit/bookingService.test.js` | Every booking rule in isolation: empty slot, join under-capacity, reject full/not-open/already-booked/missing/invalid |
| `tests/unit/bookingService.concurrency.test.js` | 20 truly parallel bookings never produce more than 5 committed, never duplicate a student, and `bookedCount` never drifts from actual `Booking` documents |
| `tests/integration/*.test.js` | The real Express app, booted on an ephemeral port, driven over HTTP — auth, role guarding, admin slot management, and the full booking flow's status codes |

All three suites run against the real MongoDB Atlas cluster, isolated in a dedicated `nstep_test` database — the same infrastructure production uses, never mocked, and never touching production data. See [docs/architecture.md#testing](docs/architecture.md#testing) for exactly how that isolation and the Sheets-side test cleanup work.

## Deployment

Single Vercel project: one serverless function for the API, one static build for the client, one cron job draining the Sheets retry queue. Full environment-variable list, deploy steps, and a pre-launch checklist: **[docs/deployment.md](docs/deployment.md)**.

## Documentation

| Doc | Covers |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Request flows, stack choices, project structure, testing approach |
| [docs/api-spec.md](docs/api-spec.md) | Every endpoint — auth, request/response bodies, error codes |
| [docs/data-model.md](docs/data-model.md) | MongoDB collections and Google Sheets tab schemas |
| [docs/deployment.md](docs/deployment.md) | Vercel env vars, deploy steps, pre-launch checklist |
| [docs/architecture-decision-record/](docs/architecture-decision-record/) | Why things are built the way they are, including trade-offs and consequences |
| [CLAUDE.md](CLAUDE.md) | Business rules, conventions, and hard constraints for anyone (human or AI) working on this codebase |
| [.claude/phases.md](.claude/phases.md) | The phased build plan and its current status (27/27 done) |

## Known limitations

- **No booking cancellation.** A student can't cancel a slot once booked — out of scope for v1 by design (see `database.md`).
- **No live Sheets-quota backoff.** A rate-limited Sheets read fails the login attempt outright rather than retrying transparently — acceptable at this project's login volume, called out explicitly in `architecture.md` rather than left implicit.
- **No Google Meet link on a slot yet** — an open design question (one admin-set link vs. a per-slot auto-generated one) that hasn't been decided or scheduled into a phase.

---

Built phase-by-phase, each one approved and verified against real infrastructure before the next began — see [.claude/phases.md](.claude/phases.md) for the full history.
