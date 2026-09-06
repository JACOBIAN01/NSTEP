# API Specification

Base path: `/api`. All request/response bodies are JSON. All endpoints are served by the single Express app (see [architecture.md](architecture.md)).

## Conventions

**Auth**: stateless JWT in an httpOnly `token` cookie (see [ADR 0002](architecture-decision-record/0002-stateless-jwt-cookie-auth.md)). Send requests with `credentials: 'include'` (or an equivalent cookie jar) — there is no bearer-token header for student/admin routes. The cron endpoint is the one exception (see [Cron](#cron)).

**Error shape** — every error response, from any endpoint, has this body:
```json
{ "error": { "code": "SOME_CODE", "message": "Human-readable message." } }
```

**Error codes used across the API**:

| Code | HTTP status | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Request body/params failed validation |
| `UNAUTHENTICATED` | 401 | No cookie, or the JWT is missing/invalid/expired |
| `INVALID_CREDENTIALS` | 401 | Wrong login password (admin) or username/password (student) |
| `FORBIDDEN` | 403 | Authenticated, but the wrong role for this route |
| `NOT_FOUND` | 404 | Referenced slot does not exist |
| `NOT_OPEN` | 400 | Booking attempted on a slot the admin hasn't opened |
| `FULL` | 409 | Booking attempted on a slot already at 5/5 |
| `ALREADY_BOOKED` | 409 | Student already has a booking in this slot's release batch (the same slot, or a different one in the same batch) |
| `BOOKING_CONTENTION_TIMEOUT` | 503 | The booking transaction couldn't resolve write contention on this slot within its timeout — safe to retry (see [ADR 0003](architecture-decision-record/0003-atomic-transactional-booking.md)) |
| `INTERNAL_ERROR` | 500 | Unexpected server error (never exposes internal detail) |

**Roles**: `student` and `admin`, carried as the JWT's `role` claim. A route guarded by `adminGuard` rejects a valid student cookie with `FORBIDDEN`, and vice versa where the route checks the role explicitly. There is no role-elevation path.

---

## Student auth — `/api/auth`

### `POST /api/auth/login`
Log in with admin-provisioned credentials, checked live against the Google Sheet (never cached — see [ADR 0001](architecture-decision-record/0001-mongodb-and-google-sheets-hybrid-datastore.md)).

Auth: none.

Request body:
```json
{ "username": "string, required", "password": "string, required" }
```

Success — `200`:
```json
{ "success": true, "role": "student", "studentName": "string" }
```
Also sets the `token` cookie (httpOnly, 7-day expiry).

Errors: `VALIDATION_ERROR` (400, missing username/password) · `INVALID_CREDENTIALS` (401, no matching Sheet row or wrong password).

### `POST /api/auth/logout`
Auth: none required (safe to call with or without a session).

Success — `200`: `{ "success": true }`. Clears the `token` cookie.

### `GET /api/auth/me`
Returns the identity carried by the current session's JWT.

Auth: any valid cookie (student or admin).

Success — `200`:
```json
{ "role": "student", "username": "string" }
```
(`username` is only meaningful for a student-role cookie.)

Errors: `UNAUTHENTICATED` (401).

---

## Student booking — `/api`

### `GET /api/slots`
List slots currently open for booking, grouped by date.

Auth: any authenticated user (student or admin cookie).

Success — `200`:
```json
{
  "slots": [
    {
      "date": "2025-09-13",
      "slots": [
        { "id": "ObjectId", "startHour": 10, "endHour": 11, "bookedCount": 3, "status": "open" }
      ]
    }
  ]
}
```
Only `isOpenByAdmin: true` slots ever appear here. `isOpenByAdmin` and `batchId` are intentionally not exposed to this endpoint.

`status` is computed server-side from the requesting student's own bookings, in this precedence: `"bookedByMe"` (this exact slot is the one they booked) beats `"blockedByOtherBooking"` (they hold a different booking in this slot's release batch), which beats `"full"` (`bookedCount` at 5), which beats `"open"`. The client never has to infer bookability itself.

Errors: `UNAUTHENTICATED` (401).

### `POST /api/bookings`
Book a slot as the authenticated student — atomic, capacity-gated (see [ADR 0003](architecture-decision-record/0003-atomic-transactional-booking.md)). The student identity is always taken from the JWT, never from the request body.

Auth: student role required.

Request body:
```json
{ "slotId": "string (ObjectId), required" }
```

Success — `201`:
```json
{
  "success": true,
  "booking": { "id": "ObjectId", "slotId": "ObjectId", "bookedAt": "2026-01-01T00:00:00.000Z" }
}
```

Errors: `VALIDATION_ERROR` (400, missing/invalid slotId) · `FORBIDDEN` (403, an admin cookie hit this route) · `NOT_FOUND` (404) · `NOT_OPEN` (400) · `FULL` (409) · `ALREADY_BOOKED` (409, the student already has a booking in this slot's release batch — either this exact slot or a different one in the same batch) · `BOOKING_CONTENTION_TIMEOUT` (503).

A successful booking also triggers a fire-and-forget append to the Google Sheets `BookingLog` tab (see [ADR 0005](architecture-decision-record/0005-async-best-effort-sheets-sync.md)) — this never affects the response above, success or failure.

### `GET /api/bookings/me`
List the authenticated student's own bookings.

Auth: any authenticated user (in practice, called by students; filtered to `req.user.username`, so an admin cookie would just see an empty list rather than another student's data).

Success — `200`:
```json
{
  "bookings": [
    {
      "id": "ObjectId",
      "bookedAt": "2026-01-01T00:00:00.000Z",
      "slot": { "id": "ObjectId", "date": "2025-09-13", "startHour": 10, "endHour": 11 }
    }
  ]
}
```

Errors: `UNAUTHENTICATED` (401).

---

## Admin auth — `/api/admin/auth`

### `POST /api/admin/auth/login`
Auth: none.

Request body: `{ "password": "string, required" }` — checked against the `ADMIN_PASSWORD` env var (single admin, no separate credential record).

Success — `200`: `{ "success": true, "role": "admin" }`. Sets the `token` cookie.

Errors: `VALIDATION_ERROR` (400) · `INVALID_CREDENTIALS` (401).

### `POST /api/admin/auth/logout`
Auth: none required.

Success — `200`: `{ "success": true }`. Clears the `token` cookie.

### `GET /api/admin/me`
Auth: admin role required.

Success — `200`: `{ "role": "admin" }`.

Errors: `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, valid student cookie).

---

## Admin slot management — `/api/admin`

### `GET /api/admin/slots`
List every slot document that has ever been created (not just open ones), unfiltered — the admin-facing view.

Auth: admin role required.

Success — `200`:
```json
{
  "slots": [
    {
      "id": "ObjectId",
      "date": "2025-09-13",
      "startHour": 10,
      "endHour": 11,
      "isOpenByAdmin": true,
      "bookedCount": 3
    }
  ]
}
```

### `POST /api/admin/slots/release`
Release slots for an explicit set of calendar dates and hours in one call (one call = one "batch" — see [data-model.md](data-model.md)). Creates one `Slot` document per (date × hour-block) if it doesn't already exist, and sets `isOpenByAdmin: true` on it either way; re-releasing an already-existing date+hour never changes which batch it belongs to.

Auth: admin role required.

Request body:
```json
{
  "days": [
    { "date": "2027-03-10", "hourBlocks": [{ "startHour": 10, "endHour": 11 }] },
    { "date": "2027-03-11", "hourBlocks": [{ "startHour": 10, "endHour": 11 }, { "startHour": 14, "endHour": 15 }] }
  ]
}
```
Any calendar date is allowed — there is no day-of-week restriction. Validation: `days` must be a non-empty array of at most 90 entries; no two entries may repeat the same `date`; each `date` must be a real calendar date on or after today (IST); each entry's `hourBlocks` must be a non-empty array with the same per-block rules as before (integer `startHour` 0-22, `endHour === startHour + 1`, no duplicate `startHour` within the day). The whole call is validated before anything is written — an invalid entry anywhere rejects the entire release, nothing partial is created.

Success — `200`: `{ "success": true, "batchId": "ObjectId", "slotCount": 3 }` — `slotCount` counts (date × hour-block) pairs processed, not distinct dates.

Errors: `VALIDATION_ERROR` (400, any of the validation rules above).

### `PATCH /api/admin/slots/:id`
Toggle a single slot's open/closed state directly.

Auth: admin role required.

Request body: `{ "isOpenByAdmin": true }` — required boolean.

Success — `200`: `{ "slot": { ...same shape as in the list above... } }`.

Errors: `VALIDATION_ERROR` (400, `isOpenByAdmin` missing or not a boolean, or `:id` is not a valid ObjectId) · `NOT_FOUND` (404, no slot with this id).

### `DELETE /api/admin/slots/:id`
Remove a released slot along with every booking on it.

Auth: admin role required.

This is the only endpoint that deletes booking records. It exists because closing a slot (`PATCH` above) only hides it from students — the bookings on it survive and keep occupying each student's one-booking-per-release allowance, so those students cannot rebook elsewhere in the batch. Deleting the slot frees them.

The slot delete, the booking deletes, and a `slot_deletion` audit doc (see [data-model.md](data-model.md#admin_config)) all commit in one transaction, so a partial failure leaves everything intact.

Success — `200`: `{ "success": true, "removedBookings": 2 }` — the number of bookings the cascade removed.

Errors: `VALIDATION_ERROR` (400, `:id` is not a valid ObjectId) · `NOT_FOUND` (404, no slot with this id) · `DELETE_CONTENTION_TIMEOUT` (503, a concurrent booking on the same slot kept the transaction in conflict past its 5s bound — safe to retry).

After the transaction commits, the deleted bookings' rows are removed from the `BookingLog` Google Sheet tab, matched by `bookingId`. That cleanup is best-effort and fires after the response is decided: a Sheets outage leaves stale rows in the sheet but never fails the deletion. MongoDB remains the source of truth, and the `slot_deletion` audit doc remains the permanent record of what was removed.

### `GET /api/admin/bookings`
List every booking, across all students and slots.

Auth: admin role required.

Success — `200`:
```json
{
  "bookings": [
    {
      "id": "ObjectId",
      "studentUsername": "string",
      "bookedAt": "2026-01-01T00:00:00.000Z",
      "slot": { "id": "ObjectId", "date": "2025-09-13", "startHour": 10, "endHour": 11 }
    }
  ]
}
```
Internal fields (Mongo `_id` naming, sync-failure metadata) are never exposed here.

---

## Cron

### `GET /api/cron/retry-sync`
Drains unresolved `sync_failures` rows, retrying each `BookingLog` append and marking it resolved on success (see [ADR 0005](architecture-decision-record/0005-async-best-effort-sheets-sync.md)). Intended to be called by Vercel Cron on the schedule in `vercel.json`, not by the frontend.

Auth: **not** cookie-based — requires header `Authorization: Bearer <CRON_SECRET>`, matched against the `CRON_SECRET` env var. This is the one endpoint with no student/admin session concept.

Success — `200`: `{ "success": true, "attempted": 3, "resolved": 2 }`.

Errors: `UNAUTHENTICATED` (401, missing/wrong bearer token).

---

## Health check

### `GET /api/health`
Auth: none. Success — `200`: `{ "status": "ok" }`. Does not touch the database — a pure liveness check.
