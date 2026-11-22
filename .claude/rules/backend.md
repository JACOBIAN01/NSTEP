# Backend Engineering Rules

## Purpose

These rules define backend development standards for the Student Slot Booking System.

The backend is responsible for authentication, authorization, slot/booking business logic, validation, database operations, and the MongoDB + Google Sheets integrations, and data integrity.

---

## 1. Backend Architecture

Use a simple layered structure:

```text
Request
  ↓
Route
  ↓
Middleware (authGuard / adminGuard)
  ↓
Controller
  ↓
Service
  ↓
Database (MongoDB) / External API (Google Sheets)
```

Do not introduce unnecessary architectural layers.

Follow the `server/src/{routes,middleware,services,models,config}` structure once it exists — see [docs/architecture.md](../../docs/architecture.md).

---

## 2. Routes

Routes should primarily define:

* HTTP method
* Endpoint
* Middleware
* Controller

Avoid placing significant business logic directly inside route definitions.

Prefer:

```text
router.post("/bookings", authGuard, createBooking);
router.patch("/admin/slots/:id", authGuard, adminGuard, toggleSlotOpen);
```

over large inline route handlers.

---

## 3. Controllers

Controllers should handle HTTP concerns:

* Reading request data (`req.body`, `req.params`, the authenticated user from the JWT)
* Calling application logic
* Returning responses
* Mapping errors to HTTP responses

Avoid placing complex business logic — especially booking/capacity logic — inside controllers.

Prefer moving reusable business logic into services.

---

## 4. Services

Services should contain application and business logic.

Examples:

```text
bookingService        # atomic booking, join-existing-slot, capacity enforcement
slotService            # date-range slot release (batch-scoped), open/close toggle
sheetsSyncService      # live credential lookup, async booking-log append + retry
authService            # login/logout, JWT sign/verify
```

A service should have a clear responsibility.

Avoid creating a service for every trivial function.

---

## 5. Validation

Validate all important external input on the backend.

Validate:

* Request body (e.g. `{ slotId }` for booking, `{ days: [{ date, hourBlocks }] }` for a slot release)
* Query parameters (e.g. date filters)
* Route parameters (e.g. `:id` is a valid ObjectId)
* Username/password shape on login
* Admin configuration values (hour ranges are sane, dates are valid calendar dates not in the past)

Never assume frontend validation is sufficient.

Invalid input should produce a clear client error.

---

## 6. Authentication and Authorization

Authentication determines who the user is (student vs admin, via JWT).

Authorization determines what the user is allowed to do.

Always enforce authorization on the backend.

For example:

```text
Student A
   ↓
Request to view/cancel Student B's booking
   ↓
Backend authorization check
   ↓
Reject
```

Never rely on:

* Hidden UI controls
* Disabled buttons
* Client-side route protection
* A `studentUsername` or `role` value supplied directly in the request body — always derive identity from the verified JWT.

---

## 7. Role-Based Access

Supported roles are:

```text
Student
Admin
```

There is no self-signup and no role elevation path — a student can never become an admin through any request.

Permissions must be enforced server-side. Students must not gain admin capabilities (opening slots, editing the hour template, viewing all bookings) by manipulating requests.

---

## 8. Booking, Slot and Session Ownership

Every booking-related operation must respect that a student can only act on their own bookings.

Never trust a `studentUsername` supplied by the client without verifying it against the authenticated user's JWT — the booking write must always use the identity from the token, never a client-supplied field.

```text
Student
   ↓
Request "my bookings"
   ↓
Backend filters by the authenticated studentUsername only
```

The same principle extends to admins now that several operate independently: an admin may only read or act on their own slots, sessions, and marks — never another admin's, even by guessing an id. `Slot.adminUsername`, stamped once at release (the same snapshot treatment as `batchId`), is the ownership field every admin-scoped read and write checks the authenticated admin's JWT username against, exactly the same "identity from the token, never the client" rule as booking ownership above.

```text
Admin B
   ↓
Request admin A's slot/session/booking by id
   ↓
Backend ownership check (Slot.adminUsername / AdminConfig.changedBy)
   ↓
Reject: 403 FORBIDDEN
```

Two deliberate exceptions:

- `GET /admin/students/:userId`: the `Students` directory is shared, admin-agnostic data with no owner of its own, so the boundary there is booking history (does this student hold a booking under the requesting admin?) rather than a field on the resource itself, and it answers `404` rather than `403` — a real student who has never booked under this admin must read identically to a user id that doesn't exist, so the endpoint cannot be used to discover which students belong to another admin. `PATCH /admin/students/:userId/marks-release` is scoped exactly the same way, for the same reason. Its bulk sibling, `PATCH /admin/slots/:id/marks-release` ("Release all"/"Hold all" on a roster), is scoped differently, by ordinary slot ownership (`403`, not `404`) — it reuses `getSlotRoster`, the same authority `POST /admin/slots/:id/marks` already leans on, rather than `hasBookingUnderAdmin`.
- `GET /admin/coverage` is intentionally **not** admin-scoped at all. It reports one evaluation at a time, so Final figures are never mixed with the Mid-Point record. Coverage answers an institution-wide question — "has every student got a slot with *someone*" — not a per-admin one, so every admin sees the identical totals, summed across every admin's slots and bookings, plus a `byAdmin` breakdown. This was a direct, informed product decision (not a default), made after two admins' separately-released capacity produced confusingly split numbers that never added up to the real total. Sessions, the Slot Grid, rosters, and marks are unaffected and remain fully isolated as above.
- `GET /admin/marks-distribution` (the Marks tab) is the same kind of exception, narrower still: any admin may chart another mentor's students, or everyone's, but the response carries **only counts per 10-mark range** and summary figures — never a name, a user id, or an individual mark. It opens on the caller's own students. Individual marks stay behind the roster and profile endpoints, scoped as above.

---

## 9. API Design

Use clear REST-style endpoints.

Prefer resource-oriented endpoints such as:

```text
POST   /api/auth/login
POST   /api/auth/logout
GET    /api/slots
POST   /api/bookings
GET    /api/bookings/me

POST   /api/admin/auth/login
GET    /api/admin/slots
POST   /api/admin/slots/release
PATCH  /api/admin/slots/:id
GET    /api/admin/sessions
```

Use appropriate HTTP methods and status codes.

Avoid unnecessary endpoints.

---

## 10. Request and Response Structure

API responses should be predictable and consistent.

Responses should clearly communicate:

* Success
* Data
* Error (e.g. `FULL`, `NOT_OPEN`, `ALREADY_BOOKED`, `INVALID_CREDENTIALS`)
* Validation failure

Do not expose unnecessary database fields (e.g. internal sync-failure records) to the frontend.

---

## 11. Error Handling

Backend errors must be handled consistently.

Differentiate between:

* Validation errors
* Authentication errors
* Authorization errors
* Not found errors (unknown slot/booking id)
* Booking conflict errors (slot full, slot not open, already booked)
* Google Sheets API failures
* Database failures
* Unexpected server errors

Use appropriate HTTP status codes.

Do not expose:

* Stack traces
* MongoDB connection details
* Google service account credentials
* Environment variables
* Internal service details

to clients.

---

## 12. Database Access

Keep database access out of route definitions.

Prefer a consistent access pattern via Mongoose models called from services, never raw queries scattered across route handlers.

Avoid duplicated database queries when reusable logic already exists (e.g. always go through `bookingService`, never write a second ad-hoc capacity check elsewhere).

Always consider:

* Query correctness
* Ownership
* Performance
* Data integrity
* Error handling

---

## 13. Business Rules

Business rules belong on the backend, enforced regardless of what the frontend shows.

```text
1. Students log in with admin-provided credentials only — no self-signup.
2. Nothing is bookable unless admin has explicitly set isOpenByAdmin: true.
3. A booking can never take a slot above 4 students, including under concurrent requests.
4. A student cannot book the same slot twice.
5. Booking on an empty slot creates the active booking; booking an under-capacity slot joins it — never creates a duplicate slot.
6. Capacity checks must be a single atomic conditional DB operation, never a separate read-then-write.
```

Frontend behavior should reflect these rules, but the backend must enforce them independently.

---

## 14. Booking Log Synchronization (Google Sheets)

Synchronization should be safe to run repeatedly (idempotent).

The process:

```text
Booking committed in MongoDB
    ↓
Async, best-effort append to the BookingLog sheet (keyed by bookingId)
    ↓
On failure: record in sync_failures, never throw, never block the booking response
    ↓
Scheduled retry job drains sync_failures
```

Use `bookingId` as the dedupe key so a retried sync never creates a duplicate row.

---

## 15. Booking Record Integrity

A committed booking is the record of a student's slot reservation.

Normal application flows must never allow:

* A student to edit another student's booking
* A student to silently overwrite `bookedAt`
* Any path that increments a slot's `bookedCount` without a corresponding `Booking` document (or vice versa) — they must change together, in the same transaction.

Any administrative correction (e.g. manually removing a booking) must be an explicit, audited admin action, not an implicit side effect of another operation.

---

## 16. Google Sheets Integration

Google Sheets communication must happen through the backend only.

The frontend must never contain Google service-account credentials.

Backend responsibilities include:

* Reading student credentials live on every login (no caching — see [ADR 0001](../../docs/architecture-decision-record/0001-mongodb-and-google-sheets-hybrid-datastore.md))
* Reading admin credentials live from the `Admin` tab on every admin login — there is no env-var fallback
* Reading the student directory (`Students` tab) for profiles and slot rosters
* Writing VIVA attendance and marks to the `Students` tab's marks columns — the one place the app writes authoritative data to a sheet
* Appending booking-log rows asynchronously after a booking commits
* Handling Sheets API failures (timeouts, rate limits, invalid responses) without ever affecting the booking response
* Retrying failed syncs via a scheduled job

Two writes are forbidden: the app must never write to the `Credentials` or `Admin` tabs (credentials are generated by an out-of-band script), and never to the `Students` identity columns `A:D`.

A marks write is on the synchronous path and its failure *is* reported to the admin — unlike the booking-log mirror, a lost mark is lost data. Do not make it fire-and-forget.

An absent student's zeros are produced by the service, never taken from the request, so no caller can record marks while declaring the student absent.

Every Sheets call must be wrapped in the service's `withTimeout` helper: `googleapis` has no default request timeout, so an unwrapped call can hang a request indefinitely.

---

## 17. External API Failures

External services can fail.

Handle:

* Timeouts
* Rate limits (Google Sheets API quotas)
* Invalid responses
* Missing resources
* Authentication failures (bad service account key)
* Temporary service failures

Return appropriate application-level errors for anything on the synchronous path (e.g. login). A Sheets failure on the async booking-log path must never surface as an error to the student.

Do not allow an external API failure to crash the entire application.

---

## 18. Synchronization Metadata

Track synchronization information where required.

Useful metadata on `sync_failures` records:

```text
attempts
lastError
resolvedAt
```

Do not store unnecessary synchronization data.

---

## 19. Secrets and Environment Variables

Sensitive configuration must come from environment variables.

Examples:

```text
MONGODB_URI
JWT_SECRET
GOOGLE_SHEETS_CLIENT_EMAIL
GOOGLE_SHEETS_PRIVATE_KEY
GOOGLE_SHEETS_SPREADSHEET_ID
CRON_SECRET
```

`ADMIN_PASSWORD` no longer gates admin login — administrators are rows in the `Admin` sheet tab. It survives only as the seed value for the setup script.

Never hardcode secrets.

Never log secrets.

Never return secrets through an API response.

Never commit real `.env` files.

---

## 20. Logging

Logs should help diagnose problems without exposing sensitive information.

Useful logs include:

```text
Login success/failure (never log the password)
Authorization failure
Booking created / rejected (FULL, NOT_OPEN, ALREADY_BOOKED)
Google Sheets sync failure
Database failure
Unexpected server error
```

Never log:

* Passwords
* JWT secrets
* Google service-account private keys
* Full JWT tokens

---

## 21. Performance

Prefer simple, efficient database and API operations.

Avoid:

* Unnecessary database queries
* Duplicate Google Sheets API requests
* N+1 query patterns where avoidable
* Fetching large datasets unnecessarily (e.g. paginate bookings if the list grows large)
* Repeated processing of unchanged data

Do not introduce caching or complex performance infrastructure beyond what's already decided (credentials are intentionally never cached — see rule 16).

---

## 22. Security Boundaries

Treat these as security boundaries:

```text
Client → API
API → MongoDB
API → Google Sheets
```

Validate and authorize data crossing each boundary.

Never trust:

* Client-provided student identity
* Client-provided role
* Client-provided slot capacity/open-state
* External API data (Sheets rows) without validation
* Frontend-only restrictions

---

## 23. Database Transactions

The booking write is the one place transactions are required: the atomic `Slot.findOneAndUpdate` capacity gate and the `Booking.create` insert must succeed or fail together (see [docs/architecture.md](../../docs/architecture.md)).

Do not use transactions for independent operations (e.g. a slot release, or toggling `isOpenByAdmin`) without a clear reason.

---

## 24. Backend Dependencies

Before adding a dependency:

1. Check whether `express`, `mongoose`, `googleapis`, or `jsonwebtoken`/`jose` already covers it.
2. Check whether an existing dependency can solve the problem.
3. Consider whether the dependency is necessary.
4. Prefer established and lightweight dependencies when a dependency is justified.

Do not add dependencies for trivial functionality.

---

## 25. Backend Testing

Prioritize testing for:

* Booking business rules (empty slot, join under-capacity, reject full, reject unopened, reject double-booking)
* Concurrency safety (parallel requests against one slot never exceed 4)
* Authorization (student vs admin route access)
* Validation
* Booking ownership (a student cannot act on another student's booking)
* Google Sheets sync failure handling (a simulated failure never affects the booking response)
* Login credential validation against the Sheet

Security-sensitive backend behavior should not rely solely on frontend testing.

---

## 26. Backend Completion Checklist

Before completing backend work, verify:

* Input is validated.
* Authorization is enforced.
* Booking ownership is checked.
* Business rules (capacity cap, admin-open check, no double-booking) are enforced server-side.
* Errors are handled.
* Sensitive information (JWT secret, service-account key) is protected.
* Database operations are correct and atomic where required.
* Google Sheets API failures are handled without affecting booking responses.
* Duplicate bookings are prevented.
* Booking record integrity is preserved.
* Relevant tests/checks pass.
* No unrelated backend behavior was changed.
