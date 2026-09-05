# NSTEP

A slot-booking system for students: an admin pre-provisions login credentials and controls which one-hour weekend slots are bookable. Students log in and book into a slot (joining an existing one if under capacity), up to a hard cap of 5 students per slot — enforced atomically, even under 100+ simultaneous requests.

## Stack

- **Frontend**: React + Tailwind CSS (Vite SPA)
- **Backend**: Node.js + Express, deployed on Vercel as a single serverless function
- **Database**: MongoDB (Mongoose) for slots/bookings/admin config; Google Sheets for student credentials and a booking-log mirror

See [docs/architecture.md](docs/architecture.md) for the full picture, or jump straight to:

| Doc | Covers |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Request flows, stack choices, project structure, testing approach |
| [docs/api-spec.md](docs/api-spec.md) | Every endpoint — auth, request/response bodies, error codes |
| [docs/data-model.md](docs/data-model.md) | MongoDB collections and Google Sheets tab schemas |
| [docs/deployment.md](docs/deployment.md) | Vercel env vars, deploy steps, pre-launch checklist |
| [docs/architecture-decision-record/](docs/architecture-decision-record/) | Why things are built the way they are |
| [CLAUDE.md](CLAUDE.md) | Business rules, conventions, and constraints for anyone (human or AI) working on this codebase |
| [.claude/phases.md](.claude/phases.md) | The phased build plan and its current status |

## Setup

1. Copy `.env.example` to `.env` and fill in real values (MongoDB Atlas URI, a generated JWT secret, an admin password, and the Google service-account credentials for a service account with Editor access on the target spreadsheet). Never commit `.env`.
2. Install dependencies in both halves of the app:
   ```
   cd client && npm install
   cd ../server && npm install
   ```

## Running locally

```
cd server && npm run dev   # Express API on :3001, auto-restart
cd client && npm run dev   # Vite dev server, proxies /api to :3001
```

The client's dev-server proxy mirrors how `vercel.json` routes client and API under one origin in production, so there's no CORS handling in either environment.

## Other commands

- `cd client && npm run build` — production client build
- `cd server && npm start` — Express server, no watch (used in production)
- `npm run lint` (from `client/` or `server/`) — oxlint
- `npx prettier --write .` (from repo root) — format
- `cd server && npm test` — unit, concurrency, and integration tests (`node --test`), against an isolated `nstep_test` Mongo database, never production

## Contributing to this codebase

Start with [CLAUDE.md](CLAUDE.md) — it lays out the business rules that must never be violated (capacity caps, atomic booking writes, no credential caching, no local file storage) and the conventions the codebase follows. If you're extending the build via the phased plan, check [.claude/phases.md](.claude/phases.md) before writing new application code — each phase is meant to be approved before it's implemented.
