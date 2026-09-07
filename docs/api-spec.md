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
        { "id": "ObjectId", "startHour": 10, "endHour": 11, "startMinute": 15, "endMinute": 15, "bookedCount": 3, "status": "open" }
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
  "now": "2026-01-01T00:00:00.000Z",
  "bookings": [
    {
      "id": "ObjectId",
      "bookedAt": "2026-01-01T00:00:00.000Z",
      "slot": { "id": "ObjectId", "date": "2025-09-13", "startHour": 10, "endHour": 11, "startMinute": 0, "endMinute": 0 },
      "viva": {
        "position": 0,
        "startLabel": "10:00 AM",
        "endLabel": "10:12 AM",
        "startsAt": "2025-09-13T04:30:00.000Z",
        "endsAt": "2025-09-13T04:42:00.000Z"
      }
    }
  ]
}
```

`viva` is each student's own window inside the shared hour: the slot's 60 minutes divided by the 5-student cap gives 12 minutes each, assigned in `bookedAt` order. It is derived on every read, never stored — nothing can reorder a slot's bookings, because the only removal path deletes the slot and every booking on it together. `viva` is `null` if the booking's slot has been deleted.

`startLabel`/`endLabel` are IST wall-clock strings for display; `startsAt`/`endsAt` are the same window as absolute instants, for the client's countdown. `now` is the server's clock at the moment of the response — the client holds the offset it implies, so a browser whose own clock is wrong still counts down to the right moment.

Errors: `UNAUTHENTICATED` (401).

---

## Student profile — `/api`

### `GET /api/students/me`
The signed-in student's directory record and evaluation results.

Auth: student role required.

The `User ID` is taken from the verified JWT, never from the request, so there is no parameter a student could change to read another student's marks.

Success — `200`:
```json
{
  "profile": {
    "userId": "1777481",
    "enrollmentNo": "2024-B-28112005",
    "name": "string",
    "email": "string",
    "evaluations": {
      "midPoint": {
        "label": "Mid-Point Review Presentation",
        "criteria": [{ "key": "presentationContent", "label": "Presentation content", "max": 10, "score": 9 }],
        "total": 40,
        "maxTotal": 50,
        "markedAt": "2026-01-01T00:00:00.000Z"
      },
      "final": null
    }
  }
}
```

Each criterion carries its own label and max, so a consumer renders a full breakdown from the profile alone without also fetching the rubric. An evaluation reads `null` until someone has been marked — distinguishable from a genuine zero.

Errors: `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, an admin cookie — admins have no student profile) · `NOT_FOUND` (404, the username has no row in the `Students` tab).

---

## Admin auth — `/api/admin/auth`

### `POST /api/admin/auth/login`
Authenticate an administrator against the `Admin` sheet tab.

Request body: `{ "username": "string", "password": "string" }` — both required.

Verified live against the `Admin` tab on every attempt, compared in constant time. There is **no environment-variable fallback**: `ADMIN_PASSWORD` no longer gates login, so an administrator is added or removed by editing the sheet.

Success — `200`: `{ "success": true, "role": "admin", "username": "string" }`, plus the auth cookie. The JWT carries the username, so slot release and deletion audit records name the actual administrator.

Errors: `VALIDATION_ERROR` (400, either field missing or empty) · `INVALID_CREDENTIALS` (401, no matching row, or the password does not match).

### `POST /api/admin/auth/logout`
Auth: none required.

Success — `200`: `{ "success": true }`. Clears the `token` cookie.

### `GET /api/admin/me`
The current admin session.

Auth: admin role required.

Success — `200`: `{ "role": "admin", "username": "string" }`.

Errors: `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie).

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
      "startMinute": 30,
      "endMinute": 30,
      "isOpenByAdmin": true,
      "bookedCount": 3
    }
  ]
}
```

### `POST /api/admin/slots/release`
Release slots for an explicit set of calendar dates and hours in one call (one call = one "batch" — see [data-model.md](data-model.md)). Creates one `Slot` document per (date × start time) if it doesn't already exist, and sets `isOpenByAdmin: true` on it either way; re-releasing an already-existing date+start-time never changes which batch it belongs to.

Auth: admin role required.

Request body:
```json
{
  "days": [
    { "date": "2027-03-10", "hourBlocks": [{ "startHour": 10, "endHour": 11, "startMinute": 0, "endMinute": 0 }] },
    {
      "date": "2027-03-11",
      "hourBlocks": [
        { "startHour": 10, "endHour": 11, "startMinute": 15, "endMinute": 15 },
        { "startHour": 14, "endHour": 15, "startMinute": 0, "endMinute": 0 }
      ]
    }
  ]
}
```
Any calendar date is allowed — there is no day-of-week restriction. Validation: `days` must be a non-empty array of at most 90 entries; no two entries may repeat the same `date`; each `date` must be a real calendar date on or after today (IST); each entry's `hourBlocks` must be a non-empty array whose blocks each have an integer `startHour` 0-22 with `endHour === startHour + 1`, a `startMinute` of `0`/`15`/`30`/`45` with `endMinute === startMinute`, and no duplicate *start time* within the day.

`startMinute`/`endMinute` may be omitted, meaning on the hour. `startHour` stays capped at 22 because a slot is still exactly an hour, so the latest start is 22:45 and the latest end 23:45. Two blocks that overlap (10:00 and 10:15) are both accepted — releasing overlapping slots is an admin decision, not a validation error. The whole call is validated before anything is written — an invalid entry anywhere rejects the entire release, nothing partial is created.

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

### `GET /api/admin/students/:userId`
Any student's directory record and evaluation results.

Auth: admin role required.

Success — `200`: the same `{ profile }` shape as `GET /api/students/me`.

Errors: `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie) · `NOT_FOUND` (404).

### `GET /api/admin/rubrics`
The evaluation definitions the marks form renders its inputs from.

Auth: admin role required.

Success — `200`: `{ "evaluations": [{ "id", "label", "criteria": [{ "key", "label", "max" }], "firstColumn" }] }`.

The maxima are served rather than duplicated client-side, so the two evaluations' differing limits cannot drift out of sync with the validation that enforces them.

### `GET /api/admin/slots/:id/roster`
Everyone booked into one slot, in viva order.

Auth: admin role required.

Success — `200`:
```json
{
  "now": "2026-01-01T04:35:00.000Z",
  "slot": { "id": "ObjectId", "date": "2026-01-01", "startHour": 10, "endHour": 11, "startMinute": 0, "endMinute": 0, "isOpenByAdmin": true, "bookedCount": 2 },
  "students": [
    {
      "bookingId": "ObjectId",
      "userId": "1777481",
      "name": "string",
      "enrollmentNo": "string",
      "email": "string",
      "inDirectory": true,
      "bookedAt": "2026-01-01T00:00:00.000Z",
      "viva": {
        "position": 0,
        "startLabel": "10:00 AM",
        "endLabel": "10:12 AM",
        "startsAt": "2026-01-01T04:30:00.000Z",
        "endsAt": "2026-01-01T04:42:00.000Z"
      },
      "evaluations": { "midPoint": null, "final": null }
    }
  ]
}
```

`startLabel`/`endLabel` are IST wall-clock strings for display; `startsAt`/`endsAt` are the same twelve-minute window as absolute instants, and `now` is the server's clock at the moment of the response. Together they let the page tint each student's card by whether their window is `Ongoing`, `Next` or `Done`, without trusting the browser's clock.

The directory is read once for the whole roster, so the response costs a fixed two round trips regardless of how many students are booked. A booking whose student has no directory row still appears, with `inDirectory: false` and empty identity fields — the booking is the authoritative record, not the sheet row.

Errors: `VALIDATION_ERROR` (400, `:id` is not a valid ObjectId) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403) · `NOT_FOUND` (404).

### `POST /api/admin/slots/:id/marks`
Record rubric marks for the students in one slot.

Auth: admin role required.

Request body:
```json
{
  "evaluationId": "midPoint",
  "marks": [
    {
      "userId": "1777481",
      "attendance": "Present",
      "scores": { "presentationContent": 9, "communication": 8, "workValidation": 7, "learningProgress": 6, "contribution": 10 }
    },
    { "userId": "1901202", "attendance": "Absent" }
  ]
}
```

For a present student every criterion must be a whole number between 0 and its max for that evaluation. **The total is always recomputed server-side** and a client-supplied total is ignored.

`attendance` is `Present` or `Absent`, and may be omitted — an omitted value means present, so a client written before attendance existed still works. Any other value is rejected.

**An absent entry carries no `scores` at all.** The server writes five zeros and a total of zero for it, so a request cannot record marks while declaring the student absent, or the reverse. An absent student is a *completed* record: `GET /api/admin/sessions` reports their marks as recorded, which is what stops a session of no-shows reading as permanently outstanding.

Validation is complete before anything is written: a bad score, an unknown student, a duplicate entry, or a student who is not booked into this slot rejects the entire submission rather than leaving half a slot marked. Re-submitting overwrites the previous marks for that evaluation and re-stamps `Marked At`.

Success — `200`: `{ "success": true, "updated": 2, "evaluationId": "midPoint", "markedAt": "2026-01-01T00:00:00.000Z" }`.

Errors: `VALIDATION_ERROR` (400, an invalid score, an unknown `evaluationId`, an empty `marks` array, a duplicate student, or a student not booked into the slot) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403) · `NOT_FOUND` (404, the slot, or a student with no directory row).

### `GET /api/admin/sessions`
Every slot that has bookings, with the students in it.

Auth: admin role required.

Grouped by slot rather than listed per booking, because a slot is what an examiner runs: up to five students share one hour, one roster and one marks form, so five bookings are one unit of work. This replaced a flat `GET /api/admin/bookings`, which produced up to five near-identical rows per session whose links all led to the same page.

Success — `200`:
```json
{
  "now": "2026-09-09T08:45:00.000Z",
  "sessions": [
    {
      "slot": {
        "id": "ObjectId",
        "date": "2026-09-09",
        "startHour": 14,
        "endHour": 15,
        "startMinute": 30,
        "endMinute": 30,
        "startsAt": "2026-09-09T09:00:00.000Z",
        "endsAt": "2026-09-09T10:00:00.000Z"
      },
      "studentCount": 2,
      "students": [
        {
          "userId": "1777481",
          "name": "string",
          "inDirectory": true,
          "marked": { "midPoint": true, "final": false }
        },
        {
          "userId": "1901202",
          "name": "string",
          "inDirectory": true,
          "marked": { "midPoint": false, "final": false }
        }
      ]
    }
  ]
}
```

`startsAt`/`endsAt` are the slot's hour as absolute instants, and `now` is the server's clock at the moment of the response — together they let the list colour each row `Ongoing` / `Next` / `Done` without trusting the browser's clock. The end is derived from the start plus the slot length rather than read from `endHour`, so it can never disagree with the viva windows laid forward from that same start.

`marked` reports, per evaluation id, whether that student already has marks recorded — read from the directory fetch the endpoint already made, with no extra Sheets call. `inDirectory` rides alongside because a student with no directory row has nowhere for marks to be written, and must not hold a session permanently short of them.

Sessions are ordered by date then start time; the students inside one are in viva order, so the list reads the same as `GET /api/admin/slots/:id/roster`. Names are joined from the `Students` directory in a single read for the whole list. A student with no directory row still appears, with an empty `name`.

`bookedAt` is deliberately absent: it differs per student, so it cannot describe a session. It is returned per student by the roster endpoint.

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
