# Architecture

## Overview
A React (Tailwind) single-page frontend talking to a Node/Express API, deployed on Vercel. Two datastores split by entity: MongoDB for everything transactional (slots, bookings, admin config), Google Sheets for student credentials (admin-managed) and a booking-log mirror.

Full endpoint-by-endpoint request/response detail lives in [api-spec.md](api-spec.md); this document covers request flows, structure, and the reasoning behind them. Schema detail lives in [data-model.md](data-model.md). Each major decision below has a corresponding ADR in [architecture-decision-record/](architecture-decision-record/).

## Stack
- **Frontend**: React + Tailwind CSS (Vite build) — a static SPA with a student view and an admin view, calling the Express API over `fetch`.
- **Backend**: Node.js + Express — REST API, exported as a single Vercel serverless function (catch-all handler wrapping the Express app) so it deploys alongside the static frontend in one Vercel project.
- **DB**: MongoDB (Mongoose) — chosen over the original Excel/local-file plan because Vercel is serverless (no persistent disk) and booking capacity checks need atomic writes under 100+ concurrent requests.
- **Sheets**: `googleapis` npm package, service-account auth (server-to-server, no OAuth consent screen since the sheet is admin-owned). The service account has been granted Editor access on the target spreadsheet, which covers the live credential reads (`Credentials`, `Admin`), the student directory read (`Students`), the VIVA attendance and marks write (`Students!E:T`), and the `BookingLog` append and prune.
- **Auth**: JWT in an httpOnly cookie, verified by an Express middleware on every protected route. Stateless by design — fits serverless (no in-memory session store to lose between invocations). Student credentials: username/password predefined by admin, checked live against the Google Sheet on every login. Admin credentials: username/password checked live against the `Admin` sheet tab, the same way as students — so an administrator is added or removed by editing the sheet rather than redeploying. The admin JWT carries the username, which is what slot-release and deletion audit records store as `changedBy`.

## Request flow: booking
1. Student hits `POST /api/bookings` with `{ slotId }` (auth via JWT cookie → studentUsername).
2. For a slot tied to an evaluation, `evaluationGateService` checks the student's attendance in the `Students` tab with a 3-second limit. If Sheets cannot answer, the last value in the `evaluation_attendance` mirror is used, so a Sheets failure never blocks the booking.
3. `bookingService.bookSlot` runs inside a MongoDB transaction, bounded by `timeoutMS: 5000` (see below):
   a. `Slot.findOneAndUpdate({ _id: slotId, isOpenByAdmin: true, bookedCount: { $lt: 4 } }, { $inc: { bookedCount: 1 } })` — atomic gate. Returns null → reject as FULL or NOT_OPEN.
   b. `Booking.create({ slotId, studentUsername, bookedAt })` — unique index on `(slotId, studentUsername)` blocks double-booking. If this throws a duplicate-key error, the transaction aborts and step (a)'s increment is rolled back automatically.
4. Transaction commits → response returned to student immediately.
5. **After** commit (not inside it, not blocking the response): fire-and-forget call to `sheetsSyncService.appendBookingLog(...)`. On failure, write a row to the `sync_failures` Mongo collection instead of throwing; a scheduled retry job (Vercel Cron) drains that collection later (see below). A Sheets outage can never fail, slow, or lose a booking.

### Bounding the transaction against contention
`session.withTransaction()` retries the whole transaction internally on a write conflict (`TransientTransactionError`) — expected when many students hit the same popular slot at once — and by default keeps retrying silently for up to 2 minutes before giving up (confirmed in the MongoDB Node driver source). Left unbounded, a "losing" request under heavy contention would hang for up to 2 minutes instead of failing fast. `bookSlot` passes `{ timeoutMS: 5000 }`, so a request that can't resolve contention within 5s now throws a `MongoOperationTimeoutError`, mapped to a `503 BOOKING_CONTENTION_TIMEOUT` (see [api-spec.md](api-spec.md)) — safe to retry, and a normal (uncontended) booking is nowhere near this bound. See [ADR 0003](architecture-decision-record/0003-atomic-transactional-booking.md).

## Request flow: student login
1. `POST /api/auth/login` with `{ username, password }`.
2. `sheetsSyncService.verifyCredentials` reads the Credentials tab live via Sheets API (`values.get`), finds the matching row, compares password.
3. On match, sign a JWT (`{ role: 'student', username }`) into an httpOnly cookie.
4. Known trade-off: reading Sheets live on every login means the Sheets API per-minute quota is the ceiling on login throughput; no caching layer, per the explicit decision to always read live. There is no retry-on-429 logic — a rate-limited read surfaces as a normal failed login rather than being retried transparently. Both this call and `appendBookingLog` are bounded to a 10s timeout (`sheetsSyncService.js`), since the underlying `googleapis` client has no default — without it, a network stall could hang a login request indefinitely, or (for the fire-and-forget append) hang silently forever without ever reaching `sync_failures`.

## Request flow: booking-log retry (cron)
1. Vercel Cron calls `GET /api/cron/retry-sync` on the schedule in `vercel.json`, with `Authorization: Bearer <CRON_SECRET>` — the one route with no student/admin session concept.
2. `sheetsSyncService.retryFailedSyncs` loads unresolved `sync_failures` rows (`resolvedAt: null`), retries each one's `appendBookingLog` call, and marks it resolved on success; on failure it increments `attempts` and updates `lastError`, staying unresolved for the next run.
3. This never touches the booking response — it only drains a backlog that already exists independently of any in-flight request.

## Route protection
An Express `authGuard` middleware checks the JWT cookie's `role` claim: `student` role required for student API routes, `admin` role required for admin API routes. The React app also redirects client-side based on auth state, but that's a UX convenience only — every route re-checks the JWT server-side.

## Routes
| File | Mounted at | Covers |
|---|---|---|
| `routes/student.routes.js` | `/api` | Student auth (`/auth/login`, `/auth/logout`, `/auth/me`), `GET /slots`, `POST /bookings`, `GET /bookings/me` |
| `routes/admin.routes.js` | `/api/admin` | Admin auth (`/auth/login`, `/auth/logout`), `/me`, date-range slot release, slot toggle, `/bookings` |
| `routes/cron.routes.js` | `/api/cron` | `GET /retry-sync`, bearer-token guarded |

Full request/response bodies and error codes for every route: [api-spec.md](api-spec.md).

## Project structure
```
client/                  # React + Tailwind SPA (Vite)
  src/
    pages/                # StudentLogin, BookSlot, MyBookings, AdminLogin, AdminSlotGrid, AdminBookings
    components/           # RequireStudent, RequireAdmin, StudentNav, AdminNav
    lib/                  # api.js (fetch wrapper)
server/                  # Node + Express API
  src/
    config/               # db.js (Mongo connection), sheetsClient.js
    auth/                 # jwt.js (sign/verify), cookies.js (set/clear)
    models/               # Slot.js, Booking.js, AdminConfig.js, SyncFailure.js (Mongoose schemas)
    services/
      slotService.js       # date-range slot release + open/close logic
      bookingService.js     # atomic booking + join-existing-slot logic
      sheetsSyncService.js  # live credential check + async booking-log append + retry
    routes/               # student.routes.js, admin.routes.js, cron.routes.js
    middleware/           # authGuard.js, adminGuard.js, errorHandler.js
    utils/                # AppError.js, asyncHandler.js
  api/                   # Vercel serverless entrypoint wrapping the Express app
  tests/
    unit/                 # node:test, run via `npm test` from server/
    integration/
    helpers.js            # shared test-db connection, HTTP harness, Sheets cleanup
```

## Testing

`npm test` (from `server/`) runs `node --test` — no added test-framework dependency — covering:
- **Unit** (`server/tests/unit`): `bookingService.bookSlot`'s business rules and a concurrency test (parallel requests hammering one slot). These call the service directly and use `disableSheetsWrites()` (`tests/helpers.js`) to point Sheets calls at a spreadsheet id that can't exist, since they never log in and don't need Sheets reachable at all.
- **Integration** (`server/tests/integration`): boots the real Express app on an ephemeral port and drives it over `fetch`, covering auth, admin slot management, and the booking flow end-to-end through the HTTP layer. These log in for real, so they can't use `disableSheetsWrites()` (student login needs the real spreadsheet id) — the booking tests instead track the bookingIds they create and remove exactly those rows from the real `BookingLog` tab afterward.

All of it runs against the real MongoDB Atlas cluster, isolated in a dedicated `nstep_test` database (`mongoose.connect(MONGODB_URI, { dbName: 'nstep_test' })`) — never the production `nstep` database. Test files run with `--test-concurrency=1` since they share that one external database. See [ADR 0003](architecture-decision-record/0003-atomic-transactional-booking.md) for why the concurrency test's assertions accept `BOOKING_CONTENTION_TIMEOUT` alongside the plain business-rule rejection codes.

## Why a maintained `bookedCount` instead of deriving from `COUNT(bookings)`
The general principle (avoid duplicated stored state) still governs `AdminConfig`/`ReleaseLog`, but capacity enforcement is the one place a derived read-time count can't work: two concurrent requests both reading "3 booked" would both proceed and produce 5. `bookedCount` is a maintained, atomically-incremented field that exists specifically to serialize the capacity check — it is reconcilable against `COUNT(bookings WHERE slotId = X)` for a periodic integrity check, but the counter (not the count) is the concurrency gate.
