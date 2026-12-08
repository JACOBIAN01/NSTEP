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
| `TOO_MANY_ATTEMPTS` | 429 | Too many failed logins for that account; it is locked for a cooldown |
| `FORBIDDEN` | 403 | Authenticated, but the wrong role for this route |
| `NOT_FOUND` | 404 | Referenced slot does not exist |
| `NOT_OPEN` | 400 | Booking attempted on a slot the admin hasn't opened |
| `FULL` | 409 | Booking attempted on a slot already at 4/4 |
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

Errors: `VALIDATION_ERROR` (400, missing username/password) · `INVALID_CREDENTIALS` (401, no matching Sheet row or wrong password) · `TOO_MANY_ATTEMPTS` (429).

Login is throttled per account: after 8 failed attempts inside 15 minutes that username is locked for 15 minutes and answers `429 TOO_MANY_ATTEMPTS`, **including with the correct password**. The check runs before the credentials are read, so a locked account consumes no Sheets quota — which is half the point, since every attempt is a live sheet read and an unthrottled run would deny login to everyone. A successful login clears the count.

The lock is keyed on the submitted username whether or not it exists, and a locked real account is indistinguishable from a locked invented one, so this cannot be used to discover valid usernames. Student and admin logins are counted separately, because they read different sheets.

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
        { "id": "ObjectId", "startHour": 10, "endHour": 11, "startMinute": 15, "endMinute": 15, "bookedCount": 3, "adminName": "string", "evaluationId": null, "status": "open" }
      ]
    }
  ],
  "seats": { "evaluationId": "final", "label": "Final Review Presentation", "total": 295, "booked": 62, "left": 233 }
}
```

`seats` is the count against the total an admin promised (`PUT /api/admin/settings/seat-totals`), across every admin's slots. It is for the evaluation that has a total and was released most recently, so a makeup release for another evaluation never hides it. `booked` sums `bookedCount` over that evaluation's slots, and `left` never goes below 0. It is `null` until a total is set.
Only `isOpenByAdmin: true` slots ever appear here. `isOpenByAdmin`, `batchId` and `adminUsername` are intentionally not exposed to this endpoint — `adminName` is, so a student can tell one admin's sessions apart from another's when several are open at once. `evaluationId` (`"midPoint"` | `"final"` | `null`) is exposed so the client can label a makeup-batch slot.

`status` is computed server-side from the requesting student's own bookings, in this precedence: `"bookedByMe"` (this exact slot is the one they booked) beats `"closed"` (the slot's start instant has passed — derived from its date and start time on every call, never stored, and independent of `isOpenByAdmin`; `POST /bookings` rejects it with `400 NOT_OPEN`), which beats `"blockedByOtherBooking"` (they hold a different booking in this slot's release batch, this slot's time overlaps a booking they hold under *any* admin — see `schedule_locks` in [data-model.md](data-model.md) — or they already hold a *pending* booking for this same evaluation in a different batch), which beats `"alreadyEvaluated"` (this slot carries an `evaluationId` and the student's Sheets attendance cell for it already holds a value — `Present` or `Absent` — read from the Mongo mirror, so it can lag the sheet by up to a minute; see "Evaluation-gated makeup batches" in [data-model.md](data-model.md)), which beats `"full"` (`bookedCount` at 4 or more), which beats `"open"`. The client never has to infer bookability itself.

Only slots dated today or later are returned. The list never depends on Sheets being available: a failed mirror refresh is logged and the last mirrored attendance is used.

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

Errors: `VALIDATION_ERROR` (400, missing/invalid slotId) · `FORBIDDEN` (403, an admin cookie hit this route) · `NOT_FOUND` (404) · `NOT_OPEN` (400) · `FULL` (409) · `ALREADY_BOOKED` (409, the student already has a booking in this slot's release batch — either this exact slot or a different one in the same batch) · `ALREADY_BOOKED_FOR_EVALUATION` (409, the student already has a *pending* booking for this slot's evaluation in a different batch — see "Evaluation-gated makeup batches" in [data-model.md](data-model.md)) · `ALREADY_EVALUATED` (409, this slot carries an `evaluationId` and the student's live Sheets attendance cell for it already holds a value — see "Evaluation-gated makeup batches" in [data-model.md](data-model.md)) · `SCHEDULE_CONFLICT` (409, this slot's 1-hour window overlaps a booking the student already holds under *any* admin — see `schedule_locks` in [data-model.md](data-model.md)) · `BOOKING_CONTENTION_TIMEOUT` (503).

A slot carrying an `evaluationId` is checked against Sheets *before* the transaction above — a Sheets failure here (timeout, quota, bad response) is not caught specially and surfaces as a generic `500`, since this is a single action rather than a list that must otherwise stay usable.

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
      "slot": {
        "id": "ObjectId",
        "date": "2025-09-13",
        "startHour": 10,
        "endHour": 11,
        "startMinute": 0,
        "endMinute": 0,
        "adminName": "string",
        "meetLink": "https://meet.google.com/abc-defg-hij"
      },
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

`viva` is each student's own window inside the shared hour: the slot's 60 minutes divided by the 4-student cap gives 15 minutes each, assigned in `bookedAt` order. A past slot that holds five students from the earlier cap keeps 12-minute windows, so everyone still fits inside its hour. It is derived on every read, never stored — nothing can reorder a slot's bookings, because the only removal path deletes the slot and every booking on it together. `viva` is `null` if the booking's slot has been deleted.

`startLabel`/`endLabel` are IST wall-clock strings for display; `startsAt`/`endsAt` are the same window as absolute instants, for the client's countdown. `now` is the server's clock at the moment of the response — the client holds the offset it implies, so a browser whose own clock is wrong still counts down to the right moment.

`slot.meetLink` is that booking's owning admin's Meet link (`null` if the admin has never set one) — resolved from `admin_settings` with one batched lookup for the whole response, since a student can hold bookings under several admins at once. It is sent whether or not the window is currently open; the client (`VivaBar`, My Bookings) gates *display* to the window being open, since this is a UX convenience rather than a security boundary — showing the link a few minutes early is not a business rule that needs server-side enforcement.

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
    },
    "submissionLinks": {
      "midPoint": "https://drive.google.com/...",
      "final": null
    }
  }
}
```

Each criterion carries its own label and max, so a consumer renders a full breakdown from the profile alone without also fetching the rubric. An evaluation reads `null` until someone has been marked — distinguishable from a genuine zero — and reads `null` just the same while it's been marked but not yet released (see `marks_release` in `docs/data-model.md`). Marks are held from the student by default; there's no way to tell the two `null` cases apart from here, by design.

For a re-viva, `profile.revivas` names the evaluation and its reduced total (`{ "final": { "maxTotal": 50 } }`, `{}` otherwise), and that evaluation, once marked, carries `reviva: true` and the reduced `maxTotal`. `GET /api/admin/students/:userId` adds the same fields.

`submissionLinks` is independent of `evaluations` — a student can submit their presentation link before, during, or after their evaluation is entered, so it is never hidden behind a `null` evaluation and is not subject to `marks_release`.

Errors: `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, an admin cookie — admins have no student profile) · `NOT_FOUND` (404, the username has no row in the `Students` tab).

### `PATCH /api/students/me/submission`
Sets, or (given an empty string) clears, the signed-in student's own presentation link for one evaluation.

Auth: student role required. The `User ID` written to is taken from the verified JWT, never from the request body.

Request body:
```json
{ "evaluationId": "midPoint", "url": "https://drive.google.com/..." }
```

Success — `200`:
```json
{ "evaluationId": "midPoint", "link": "https://drive.google.com/..." }
```

`link` is `null` when `url` was empty (the link was cleared). Only a valid `https://` URL is accepted — the same check `PUT /api/admin/settings/meet-link` uses — so a plain-text note or an `http://` link is rejected rather than stored as if it worked.

Errors: `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, an admin cookie) · `VALIDATION_ERROR` (400, missing/non-string fields, an unrecognised `evaluationId`, or a `url` that isn't empty and isn't a valid `https://` link) · `NOT_FOUND` (404, no row in the `Students` tab for this username).

---

## Admin auth — `/api/admin/auth`

### `POST /api/admin/auth/login`
Authenticate an administrator against the `Admin` sheet tab.

Request body: `{ "username": "string", "password": "string" }` — both required.

Verified live against the `Admin` tab on every attempt, compared in constant time. There is **no environment-variable fallback**: `ADMIN_PASSWORD` no longer gates login, so an administrator is added or removed by editing the sheet.

Success — `200`: `{ "success": true, "role": "admin", "username": "string", "name": "string" }`, plus the auth cookie. The JWT carries both the username and the display `name` from the `Admin` tab, so slot release and deletion audit records name the actual administrator, and every slot released this session is attributed with a display name students see — a blank `name` cell falls back to the username rather than blocking login.

Errors: `VALIDATION_ERROR` (400, either field missing or empty) · `INVALID_CREDENTIALS` (401, no matching row, or the password does not match) · `TOO_MANY_ATTEMPTS` (429, see the student login above — the two are counted separately).

### `POST /api/admin/auth/logout`
Auth: none required.

Success — `200`: `{ "success": true }`. Clears the `token` cookie.

### `GET /api/admin/me`
The current admin session.

Auth: admin role required.

Success — `200`: `{ "role": "admin", "username": "string", "name": "string" }`. `name` comes from the JWT, not a fresh sheet read — this endpoint is hit on every admin page load, so re-reading the sheet here would repeat the exact quota risk login throttling exists to prevent.

Errors: `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie).

---

## Admin slot management — `/api/admin`

### `GET /api/admin/slots`
List every slot document the calling admin has ever created (not just open ones) — the admin-facing view, scoped to that admin. Each admin manages their own slots independently; another admin's releases never appear here.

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
      "startsAt": "2025-09-13T05:00:00.000Z",
      "isOpenByAdmin": true,
      "bookedCount": 3,
      "evaluationId": null
    }
  ]
}
```

`startsAt` is the slot's start as an absolute instant. Once it has passed the slot is closed to booking whatever `isOpenByAdmin` says, which the admin grid shows as Closed.

### `POST /api/admin/slots/release`
Release slots for an explicit set of calendar dates and hours in one call (one call = one "batch" — see [data-model.md](data-model.md)). Creates one `Slot` document per (date × start time), owned by the calling admin, if that admin doesn't already have one there; sets `isOpenByAdmin: true` on it either way. Re-releasing an already-existing date+start-time never changes which batch it belongs to. A **different** admin releasing the identical date and time creates their own independent slot — ownership, not just date+time, is part of what makes a slot unique (see [data-model.md](data-model.md#slots)).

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
  ],
  "evaluationId": "midPoint"
}
```
Any calendar date is allowed — there is no day-of-week restriction. Validation: `days` must be a non-empty array of at most 90 entries; no two entries may repeat the same `date`; each `date` must be a real calendar date on or after today (IST); each entry's `hourBlocks` must be a non-empty array whose blocks each have an integer `startHour` 10-19 (vivas run 10 AM to 7 PM) with `endHour === startHour + 1`, a `startMinute` of `0`/`15`/`30`/`45` with `endMinute === startMinute`, and no duplicate *start time* within the day.

`startMinute`/`endMinute` may be omitted, meaning on the hour. `startHour` is bounded to 10-19 so every slot falls inside the 10 AM-8 PM viva day; the latest start is 7 PM (19:45 at the latest quarter-hour), ending by 8 PM. Two blocks that overlap (10:00 and 10:15) are both accepted — releasing overlapping slots is an admin decision, not a validation error. The whole call is validated before anything is written — an invalid entry anywhere rejects the entire release, nothing partial is created.

`evaluationId` (required — `"midPoint"` or `"final"`, matching `GET /admin/rubrics`) tags the whole release — not per hour-block — as belonging to one evaluation. It is stamped onto every `Slot` the call produces, the same `$setOnInsert` treatment as `batchId`: re-releasing an already-existing date+start-time never changes a slot's `evaluationId`, even if the new call passes a different one. See "Evaluation-gated makeup batches" in [data-model.md](data-model.md). Slots created before this field existed keep `evaluationId: null` and remain bookable exactly as before — this requirement applies only to new releases.

Success — `200`: `{ "success": true, "batchId": "ObjectId", "slotCount": 3 }` — `slotCount` counts (date × hour-block) pairs processed, not distinct dates.

Errors: `VALIDATION_ERROR` (400, any of the validation rules above, including a missing or unrecognised `evaluationId`).

### `PATCH /api/admin/slots/:id`
Toggle a single slot's open/closed state directly.

Auth: admin role required.

Request body: `{ "isOpenByAdmin": true }` — required boolean.

Success — `200`: `{ "slot": { ...same shape as in the list above... } }`.

Errors: `VALIDATION_ERROR` (400, `isOpenByAdmin` missing or not a boolean, or `:id` is not a valid ObjectId) · `NOT_FOUND` (404, no slot with this id) · `FORBIDDEN` (403, the slot exists but belongs to another admin).

### `DELETE /api/admin/slots/:id`
Remove a released slot along with every booking on it.

Auth: admin role required.

This removes a whole session. To drop **one** student while the slot survives, use `DELETE /api/admin/bookings/:id` below. This endpoint exists because closing a slot (`PATCH` above) only hides it from students — the bookings on it survive and keep occupying each student's one-booking-per-release allowance, so those students cannot rebook elsewhere in the batch. Deleting the slot frees them.

The slot delete, the booking deletes, and a `slot_deletion` audit doc (see [data-model.md](data-model.md#admin_config)) all commit in one transaction, so a partial failure leaves everything intact.

Success — `200`: `{ "success": true, "removedBookings": 2 }` — the number of bookings the cascade removed.

Errors: `VALIDATION_ERROR` (400, `:id` is not a valid ObjectId) · `NOT_FOUND` (404, no slot with this id) · `FORBIDDEN` (403, the slot exists but belongs to another admin) · `DELETE_CONTENTION_TIMEOUT` (503, a concurrent booking on the same slot kept the transaction in conflict past its 5s bound — safe to retry).

After the transaction commits, the deleted bookings' rows are removed from the `BookingLog` Google Sheet tab, matched by `bookingId`. That cleanup is best-effort and fires after the response is decided: a Sheets outage leaves stale rows in the sheet but never fails the deletion. MongoDB remains the source of truth, and the `slot_deletion` audit doc remains the permanent record of what was removed.

### `DELETE /api/admin/bookings/:id`
Remove one student from a slot the slot itself survives.

Auth: admin role required.

The narrower correction that `DELETE /slots/:id` was far too blunt for: a student who books the wrong slot no longer forces the admin to destroy the other four bookings on it.

The audit doc, the booking delete, an **atomic** `bookedCount` decrement, and the booking's `sync_failures` cleanup all commit in one transaction. The decrement is guarded by `bookedCount: { $gt: 0 }` — the schema's `min: 0` is a document validator and does not apply to an update — so a double removal cannot drive the count negative, and it can never drift from the number of surviving bookings.

Removing frees that student's `(batchId, studentUsername)` key, so they can immediately book another slot in the same release. That is the purpose of the endpoint, not a side effect.

**It also compacts the session.** Viva windows are derived from booking order, so every student behind the removed one moves fifteen minutes earlier. Those students may already have been shown their old time, so the admin UI warns how many are affected before confirming.

Success — `200`: `{ "success": true, "bookingId": "...", "studentUsername": "1777481", "slotId": "..." }`.

Errors: `VALIDATION_ERROR` (400, `:id` is not a valid ObjectId) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie, or an admin cookie whose slot doesn't own this booking) · `NOT_FOUND` (404, no booking with this id) · `REMOVAL_CONTENTION_TIMEOUT` (503, a concurrent booking on the same slot kept the transaction in conflict past its 5s bound — safe to retry).

The `BookingLog` row is pruned after the transaction commits, best-effort, for the same reason as a slot deletion: the mirror is not authoritative, so a Sheets outage must never fail a committed removal.

### `PATCH /api/admin/bookings/:id/free-evaluation`
Frees one booking for rebooking without deleting it.

Auth: admin role required.

Their original booking still holds the `(studentUsername, evaluationId)` key (see [data-model.md](data-model.md#bookings)), and nothing about marking attendance touches it. This endpoint is the explicit, separate action that releases that key — it clears the booking's `evaluationId` back to `null`, leaving the booking, its roster entry and its recorded marks exactly as they were. Unlike `DELETE /api/admin/bookings/:id`, nothing is removed and `bookedCount`/`schedule_locks` are untouched.

The student's attendance for that evaluation is read first (live, falling back to the mirror) and saved on the audit doc as `previousAttendance`. Freeing an `Absent` student makes them a **re-viva**: they may book that evaluation once more, marked out of a reduced total (see "Re-vivas" in [data-model.md](data-model.md)). The audit doc (`booking_evaluation_freed`) and the `evaluationId` clear commit in one transaction.

Success — `200`: `{ "success": true, "bookingId": "...", "studentUsername": "1777481", "evaluationId": "midPoint", "reviva": true }` — `evaluationId` here is the value the booking held *before* being cleared; `reviva` is `true` when the student was marked `Absent`.

Errors: `VALIDATION_ERROR` (400, `:id` is not a valid ObjectId) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie, or an admin cookie whose slot doesn't own this booking) · `NOT_FOUND` (404, no booking with this id) · `NOT_EVALUATION_GATED` (400, the booking's `evaluationId` is already `null` — nothing to free) · `FREE_EVALUATION_CONTENTION_TIMEOUT` (503, safe to retry).

### `GET /api/admin/students/:userId`
A student's directory record and evaluation results — scoped to students booked under the calling admin.

Auth: admin role required.

The `Students` directory is shared, admin-agnostic data with no owner of its own, so the boundary here is booking history: an admin may read a profile only if that student holds (or has held) a booking under *them* specifically. A real student who has never booked under the calling admin reads exactly the same as a user id that doesn't exist at all — `404` either way — so the endpoint can never be used to discover which students belong to another admin.

Success — `200`: the same `{ profile }` shape as `GET /api/students/me`, plus one field: `profile.released` (`{ "midPoint": false, "final": true }`) — and unlike the student-facing route, `profile.evaluations` here is **never** filtered by release state. The admin needs to see the true marks to decide whether to release them. `profile.submissionLinks` is the same read-only field as the student route, unaffected by release state either way.

Errors: `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie) · `NOT_FOUND` (404, no such student, or a real student with no booking under this admin).

### `PATCH /api/admin/students/:userId/marks-release`
Release or hold one evaluation for one student. Scoped identically to `GET /api/admin/students/:userId` just above (booking history, `404` not `403`).

Auth: admin role required. Body: `{ "evaluationId": "midPoint", "released": true }`.

Success — `200`: `{ "success": true, "userId": "1777481", "evaluationId": "midPoint", "released": true }`.

Marks are held from the student by default (see `marks_release` in `docs/data-model.md`) — this is the only way to change that. Toggling it never touches the marks themselves, only their visibility to the student.

Errors: `VALIDATION_ERROR` (400, an unrecognised `evaluationId`, or `released` not a boolean) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie) · `NOT_FOUND` (404, no such student, or a real student with no booking under this admin).

### `GET /api/admin/rubrics`
The evaluation definitions the marks form renders its inputs from.

Auth: admin role required.

Success — `200`: `{ "evaluations": [{ "id", "label", "criteria": [{ "key", "label", "max" }], "firstColumn" }] }`.

The maxima are served rather than duplicated client-side, so the two evaluations' differing limits cannot drift out of sync with the validation that enforces them.

### `GET /api/admin/slots/:id/roster`
Everyone booked into one slot, in viva order. The slot must belong to the calling admin.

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
      "evaluationId": "midPoint",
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
      "evaluations": { "midPoint": null, "final": null },
      "submissionLinks": { "midPoint": null, "final": null },
      "released": { "midPoint": false, "final": false }
    }
  ]
}
```

`startLabel`/`endLabel` are IST wall-clock strings for display; `startsAt`/`endsAt` are the same viva window as absolute instants, and `now` is the server's clock at the moment of the response. Together they let the page tint each student's card by whether their window is `Ongoing`, `Next` or `Done`, without trusting the browser's clock.

`evaluationId` is the booking's own field (`null` for an ungated booking) — non-null is what the admin UI uses to decide whether "Free for Rebooking" (`PATCH /api/admin/bookings/:id/free-evaluation`, above) applies to that student.

`reviva` is `{ "evaluationId": "final", "maxTotal": 50, "freedAt": "..." }` on a re-viva's new booking, otherwise `null`. `freedFor` is the evaluation this booking was freed from (`null` if it never was); those students are marked on their new slot, not here.

`evaluations` here is the true, unfiltered record — same as `GET /api/admin/students/:userId` — and `released` is what the marks-entry screen renders its release/hold control from. `submissionLinks` is read-only here, set only by the student themselves via `PATCH /api/students/me/submission`.

The directory is read once for the whole roster, so the response costs a fixed two round trips regardless of how many students are booked. A booking whose student has no directory row still appears, with `inDirectory: false` and empty identity fields — the booking is the authoritative record, not the sheet row.

Errors: `VALIDATION_ERROR` (400, `:id` is not a valid ObjectId) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie, or an admin cookie for a slot belonging to another admin) · `NOT_FOUND` (404).

### `POST /api/admin/slots/:id/marks`
Record rubric marks for the students in one slot. The slot must belong to the calling admin — enforced by resolving the roster first, which is also how it validates which students may be marked.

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

After the write, the server reads back the user ID of every row it just wrote. Row numbers come from a directory read moments earlier, and Sheets has no conditional write, so if someone sorts, inserts or deletes rows in the `Students` tab in between, marks can land on the wrong row. That race is reported as `DIRECTORY_CHANGED` and never passes silently. The error names the affected students so their rows can be checked, and re-submitting is safe because it overwrites.

Success — `200`: `{ "success": true, "updated": 2, "evaluationId": "midPoint", "markedAt": "2026-01-01T00:00:00.000Z" }`.

A re-viva marked present may not total more than its `reviva.maxTotal` from the roster (50 for Final).

Errors: `VALIDATION_ERROR` (400, an invalid score, an unknown `evaluationId`, an empty `marks` array, a duplicate student, a student not booked into the slot, or a re-viva total above its cap) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie, or an admin cookie for a slot belonging to another admin) · `NOT_FOUND` (404, the slot, or a student with no directory row) · `FREED_FOR_REBOOKING` (409, a student whose booking here was freed for this evaluation — mark them on their new slot) · `DIRECTORY_CHANGED` (409, a written row no longer holds the intended student when read back).

### `PATCH /api/admin/slots/:id/marks-release`
The bulk form of `PATCH /api/admin/students/:userId/marks-release`: release or hold one evaluation for **every** student on this slot's roster who has a directory row, in one call — the "Release all"/"Hold all" action on the roster page.

Auth: admin role required. Body: `{ "evaluationId": "midPoint", "released": true }`.

Scoped by resolving the roster first, the same as `POST /api/admin/slots/:id/marks` just above — an admin cookie for another admin's slot gets `403`, not `404` (this is the one difference from the single-student route, which is scoped by booking history instead of slot ownership).

Success — `200`: `{ "success": true, "slotId": "...", "evaluationId": "midPoint", "released": true, "count": 4 }` — `count` is how many students (with a directory row) the toggle applied to. As with the single-student route, this never touches the marks themselves, only their visibility.

Errors: `VALIDATION_ERROR` (400, an unrecognised `evaluationId`, or `released` not a boolean) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie, or an admin cookie for a slot belonging to another admin) · `NOT_FOUND` (404, the slot doesn't exist).

### `GET /api/admin/marks-distribution`
How marks are spread, as student counts per 10-mark range, for the Marks tab. Like Coverage, any admin may view another mentor's spread — but only counts are returned, never a name or an individual mark (see `backend.md` rule 8). Marks are read live from the `Students` tab on every request; nothing is cached.

Auth: admin role required.

Query (all optional):
- `evaluationId`: `midPoint` or `final`. Defaults to the evaluation of the most recently created slot.
- `mentor`: an admin username, or `all`. Defaults to the caller. A mentor with no slots in the chosen evaluation falls back to the caller.
- `date`: `YYYY-MM-DD`, or `all` (default).

Success — `200`:
```json
{
  "evaluation": { "id": "final", "label": "Final Review Presentation", "maxTotal": 70 },
  "evaluations": [{ "id": "midPoint", "label": "Mid-Point Review Presentation", "maxTotal": 50 }, { "id": "final", "label": "Final Review Presentation", "maxTotal": 70 }],
  "requester": "admin_a",
  "mentor": "admin_a",
  "date": "all",
  "mentors": [{ "username": "admin_a", "name": "Mentor 1" }, { "username": "admin_b", "name": "Mentor 2" }],
  "dates": ["2026-11-21", "2026-11-22"],
  "distribution": {
    "maxTotal": 70,
    "bins": [{ "from": 0, "to": 9, "count": 0 }, { "from": 60, "to": 70, "count": 4 }],
    "present": 17, "absent": 0, "unmarked": 2, "mean": 52.9, "median": 53
  },
  "combined": {
    "maxTotal": 120,
    "bins": [{ "from": 110, "to": 120, "count": 1 }],
    "count": 28, "mean": 96.4, "median": 97, "missingOne": 9, "absentInOne": 4
  }
}
```
(`bins` abbreviated.) Ranges are 10 marks wide, and the last one closes at the maximum (`40–50`, `60–70`, `110–120`).

- `distribution` covers one evaluation, narrowed by `mentor` and `date`. Each student counts once, under their latest booking for that evaluation, and only a recorded **Present** with a total is charted; `absent` and `unmarked` are counted beside it.
- `combined` sums each student's Mid-Point and Final totals over the whole directory, charting only students present in both. `missingOne` have only one evaluation marked so far; `absentInOne` were absent from either.
- `mentors` lists every admin with slots in the evaluation, the caller first. `dates` lists the selected mentor's slot dates (every slot's, for `all`).

Errors: `VALIDATION_ERROR` (400, an unrecognised `evaluationId` or a malformed `date`) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie) · `500` when the `Students` tab cannot be read (the page keeps its last charts and offers Sync again).

### `GET /api/admin/coverage`
One evaluation's coverage across **every admin**: who still needs a slot, whether enough seats remain, and how the evaluation went. Summing across admins is a deliberate exception to the usual per-admin scoping (see `backend.md` rule 8).

Auth: admin role required.

Query: `evaluationId` (optional) is `midPoint` or `final`. Without it, the response uses the evaluation of the most recently created slot.

Success — `200`:
```json
{
  "evaluationId": "final",
  "evaluations": [
    { "id": "midPoint", "label": "Mid-Point Review Presentation" },
    { "id": "final", "label": "Final Review Presentation" }
  ],
  "finished": false,
  "slotCount": 2,
  "closedUpcomingSlotCount": 1,
  "seatCount": 8,
  "seatsTaken": 1,
  "seatsBookable": 3,
  "shortfall": 10,
  "slotsToRelease": 3,
  "studentCount": 14,
  "needsSlotCount": 13,
  "bookedCount": 1,
  "marksPendingCount": 0,
  "presentCount": 0,
  "absentCount": 0,
  "students": [
    {
      "userId": "1777481",
      "name": "string",
      "email": "string",
      "status": "booked",
      "slot": { "date": "2026-12-15", "startHour": 10, "startMinute": 0, "endHour": 11, "endMinute": 0, "adminName": "Mentor 1" }
    }
  ],
  "unknownBooked": [],
  "days": [{ "date": "2026-12-15", "slotCount": 2, "seatCount": 8, "bookedCount": 1, "seatsFree": 3 }],
  "byAdmin": [
    { "adminUsername": "admin1", "adminName": "Mentor 1", "slotCount": 2, "seatCount": 8, "bookedCount": 1, "seatsFree": 3 }
  ]
}
```

A booking belongs to the evaluation of its **slot**, because older bookings have no `evaluationId` of their own and a freed booking has had its cleared.

`status` is the first that applies: `present` or `absent` (attendance from the `evaluation_attendance` mirror, up to a minute behind the sheet), `needsSlot` (no booking for this evaluation, or only freed ones), `booked` (a held slot has not ended), `marksPending` (every held slot has ended with no attendance). `slot` is the student's most recent held slot, or `null`. An absent student is not counted as needing a slot, because they cannot rebook until an admin clears their attendance and frees their booking.

`finished` is true once the evaluation has slots and all of them have started. A finished evaluation is a complete record: `days` and `byAdmin` cover every date, `seatsFree` means seats that went unused, and `shortfall` is `0`. Otherwise `days` and `byAdmin` cover today onward, `seatsFree` counts only open, unstarted seats, `shortfall` is the students needing a slot minus `seatsBookable`, and `slotsToRelease` is that shortfall divided by the slot capacity, rounded up. `seatCount` counts every seat released for the evaluation.

The student directory is the `Credentials` tab, the current answer to who can log in and book. `bookedCount` is the number of different students with any booking for this evaluation. `unknownBooked` lists booked usernames with no `Credentials` row, which should normally be empty.

Errors: `VALIDATION_ERROR` (400, an unknown `evaluationId`) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403).

---

### `GET /api/admin/coverage/mentors`
Each mentor's complete record for one evaluation: the slots they released, split into `slotsGiven` (finished) and `slotsUpcoming` (not finished yet, including one running now), with `totalSlots` the sum, and how many of their students were marked present or absent. Cross-admin, like Coverage. A student counts towards the mentor of their latest active slot for that evaluation.

Auth: admin role required.

Query: `evaluationId` (required) is `midPoint` or `final`.

Success — `200`:
```json
{
  "evaluationId": "midPoint",
  "mentors": [
    {
      "adminUsername": "mentor1",
      "adminName": "Mentor One",
      "slotsGiven": 5,
      "slotsUpcoming": 1,
      "totalSlots": 6,
      "presentCount": 18,
      "absentCount": 2
    }
  ],
  "totals": {
    "slotsGiven": 5,
    "slotsUpcoming": 1,
    "totalSlots": 6,
    "presentCount": 18,
    "absentCount": 2
  }
}
```

Errors: `VALIDATION_ERROR` (400, a missing or unknown `evaluationId`) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403).

---

### `GET /api/admin/sessions`
Every slot with bookings that belongs to the calling admin, with the students in it — scoped the same way as `GET /api/admin/slots`.

Auth: admin role required.

Grouped by slot rather than listed per booking, because a slot is what an examiner runs: up to four students share one hour, one roster and one marks form, so those bookings are one unit of work. This replaced a flat `GET /api/admin/bookings`, which produced several near-identical rows per session whose links all led to the same page.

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
        "evaluationId": "final",
        "startsAt": "2026-09-09T09:00:00.000Z",
        "endsAt": "2026-09-09T10:00:00.000Z"
      },
      "studentCount": 2,
      "students": [
        {
          "userId": "1777481",
          "name": "string",
          "inDirectory": true,
          "marked": { "midPoint": true, "final": false },
          "attendance": { "midPoint": "Present", "final": null }
        },
        {
          "userId": "1901202",
          "name": "string",
          "inDirectory": true,
          "marked": { "midPoint": false, "final": false },
          "attendance": { "midPoint": null, "final": null }
        }
      ]
    }
  ]
}
```

`startsAt`/`endsAt` are the slot's hour as absolute instants, and `now` is the server's clock at the moment of the response — together they let the list colour each row `Ongoing` / `Next` / `Done` without trusting the browser's clock. The end is derived from the start plus the slot length rather than read from `endHour`, so it can never disagree with the viva windows laid forward from that same start.

`marked` reports, per evaluation id, whether that student already has marks recorded — read from the directory fetch the endpoint already made, with no extra Sheets call. `inDirectory` rides alongside because a student with no directory row has nowhere for marks to be written, and must not hold a session permanently short of them.

Sessions are ordered by date then start time; the students inside one are in viva order, so the list reads the same as `GET /api/admin/slots/:id/roster`. Names are joined from the `Students` directory in a single read for the whole list. A student with no directory row still appears, with an empty `name`.

`slot.evaluationId` lets the list show one evaluation at a time and judge each session's marks against its own evaluation. `attendance` is each student's recorded `Present` or `Absent` per evaluation, or `null`, from the same directory fetch.

`bookedAt` is deliberately absent: it differs per student, so it cannot describe a session. It is returned per student by the roster endpoint.

Internal fields (Mongo `_id` naming, sync-failure metadata) are never exposed here.

### `GET /api/admin/settings/seat-totals`
The total seats promised for each evaluation. Shared by every admin, like Coverage (see `backend.md` rule 8), because the promise is made to the whole cohort.

Auth: admin role required.

Success — `200`: `{ "seatTotals": { "final": 295 }, "currentEvaluationId": "final" }`. An evaluation with no total is absent. `currentEvaluationId` is the evaluation students currently count against, or the latest release when no total is set.

Errors: `UNAUTHENTICATED` (401) · `FORBIDDEN` (403).

---

### `PUT /api/admin/settings/seat-totals`
Set or replace one evaluation's promised total. Students see it at once through `seats` on `GET /api/slots`.

Auth: admin role required.

Request body: `{ "evaluationId": "final", "totalSeats": 295 }`. `totalSeats` must be a whole number from 1 to 10000.

Success — `200`: `{ "evaluationId": "final", "totalSeats": 295 }`.

Errors: `VALIDATION_ERROR` (400, an unknown evaluation or an invalid total) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403).

---

### `GET /api/admin/settings/meet-link`
The calling admin's own Meet link.

Auth: admin role required. Scoped to `req.user.username` — there is no id in the route, so an admin can only ever read their own.

Success — `200`: `{ "meetLink": "https://meet.google.com/abc-defg-hij" }`. `meetLink` is `""` if the admin has never set one.

Errors: `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie).

### `PUT /api/admin/settings/meet-link`
Set, update, or clear the calling admin's Meet link.

Auth: admin role required. Scoped to `req.user.username`, same as the `GET` above.

Request body: `{ "url": "string" }`. An empty string clears the link. A non-empty value must parse as a `https://` URL — anything else, including a plain `http://` link, is rejected without changing the stored value.

Success — `200`: `{ "meetLink": "string" }` — the value as stored, after the request.

Errors: `VALIDATION_ERROR` (400, a non-empty `url` that isn't a valid `https://` URL) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403, a student cookie).

This link is what `GET /api/bookings/me` resolves per booking via that booking's slot's `adminUsername` (see above) — each admin manages their own independently, and a student's various bookings can carry different links.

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
