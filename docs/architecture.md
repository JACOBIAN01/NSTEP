# Architecture

## Overview
A React (Tailwind) single-page frontend talking to a Node/Express API, deployed on Vercel. Two datastores split by entity: MongoDB for everything transactional (slots, bookings, admin config), Google Sheets for student credentials (admin-managed) and a booking-log mirror.

## Stack
- **Frontend**: React + Tailwind CSS (Vite build) — a static SPA with a student view and an admin view, calling the Express API over `fetch`.
- **Backend**: Node.js + Express — REST API, exported as a single Vercel serverless function (catch-all handler wrapping the Express app) so it deploys alongside the static frontend in one Vercel project.
- **DB**: MongoDB (Mongoose) — chosen over the original Excel/local-file plan because Vercel is serverless (no persistent disk) and booking capacity checks need atomic writes under 100+ concurrent requests.
- **Sheets**: `googleapis` npm package, service-account auth (server-to-server, no OAuth consent screen since the sheet is admin-owned). The service account has been granted Editor access on the target spreadsheet, which covers both the live credential read and the `BookingLog` append.
- **Auth**: JWT in an httpOnly cookie, verified by an Express middleware on every protected route. Stateless by design — fits serverless (no in-memory session store to lose between invocations). Student credentials: username/password predefined by admin, checked live against the Google Sheet on every login. Admin credentials: single admin password from an env var (`ADMIN_PASSWORD`) — no separate Sheets/DB row needed for one admin.

## Request flow: booking
1. Student hits `POST /api/bookings` with `{ slotId }` (auth via JWT cookie → studentUsername).
2. `bookingService.bookSlot` runs inside a MongoDB transaction:
   a. `Slot.findOneAndUpdate({ _id: slotId, isOpenByAdmin: true, bookedCount: { $lt: 5 } }, { $inc: { bookedCount: 1 } })` — atomic gate. Returns null → reject as FULL or NOT_OPEN.
   b. `Booking.create({ slotId, studentUsername, bookedAt })` — unique index on `(slotId, studentUsername)` blocks double-booking. If this throws a duplicate-key error, the transaction aborts and step (a)'s increment is rolled back automatically.
3. Transaction commits → response returned to student immediately.
4. **After** commit (not inside it, not blocking the response): fire-and-forget call to `sheetsSyncService.appendBookingLog(...)`. On failure, write a row to a `syncFailures` Mongo collection instead of throwing; a scheduled retry job (Vercel Cron) drains that collection later. A Sheets outage can never fail, slow, or lose a booking.

## Request flow: student login
1. `POST /api/auth/login` with `{ username, password }`.
2. `sheetsSyncService.verifyCredentials` reads the Credentials tab live via Sheets API (`values.get`), finds the matching row, compares password.
3. On match, sign a JWT (`{ role: 'student', username }`) into an httpOnly cookie.
4. Known trade-off: reading Sheets live on every login means the Sheets API per-minute quota is the ceiling on login throughput. Retries with exponential backoff on 429s; no caching layer, per the explicit decision to always read live.

## Route protection
An Express `authGuard` middleware checks the JWT cookie's `role` claim: `student` role required for student API routes, `admin` role required for admin API routes. The React app also redirects client-side based on auth state, but that's a UX convenience only — every route re-checks the JWT server-side.

## Project structure
```
client/                  # React + Tailwind SPA (Vite)
  src/
    pages/                # Login, Book, AdminLogin, AdminSlots, AdminBookings
    components/
    lib/                  # api client, auth context
server/                  # Node + Express API
  src/
    config/               # db.js (Mongo connection), sheetsClient.js
    auth/                 # login handlers, JWT sign/verify helpers
    models/               # Slot.js, Booking.js, AdminConfig.js (Mongoose schemas)
    services/
      slotService.js       # hour-template + release/open logic
      bookingService.js     # atomic booking + join-existing-slot logic
      sheetsSyncService.js  # live credential check + async booking-log append + retry
    routes/               # student.routes.js, admin.routes.js, cron.routes.js
    middleware/           # authGuard.js, adminGuard.js, errorHandler.js
    utils/
  api/                   # Vercel serverless entrypoint wrapping the Express app
  tests/
    unit/                 # node:test, run via `npm test` from server/
    integration/
```

## Testing

Unit tests (`server/tests/unit`) run with Node's built-in test runner (`node --test`, no added dependency) against the real MongoDB Atlas cluster, isolated in a dedicated `nstep_test` database (`mongoose.connect(MONGODB_URI, { dbName: 'nstep_test' })`) — never the production `nstep` database. Each test file cleans its own collections in `beforeEach`/`after`. The Sheets-facing `GOOGLE_SHEETS_SPREADSHEET_ID` is overridden to a nonexistent id for the test run so the fire-and-forget booking-log append always fails fast and never writes to the real BookingLog tab; Phase 21's `sync_failures` handling absorbs that failure the same way it would in production.

## Why a maintained `bookedCount` instead of deriving from `COUNT(bookings)`
The general principle (avoid duplicated stored state) still governs `AdminConfig`/`ReleaseLog`, but capacity enforcement is the one place a derived read-time count can't work: two concurrent requests both reading "4 booked" would both proceed and produce 6. `bookedCount` is a maintained, atomically-incremented field that exists specifically to serialize the capacity check — it is reconcilable against `COUNT(bookings WHERE slotId = X)` for a periodic integrity check, but the counter (not the count) is the concurrency gate.
