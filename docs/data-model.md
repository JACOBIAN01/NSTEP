# Data Model

## MongoDB

Database name: `nstep` (set explicitly in `MONGODB_URI`, not left to default to `test`). The test suite (see [architecture.md](architecture.md#testing)) runs against an isolated `nstep_test` database on the same cluster — same schemas, never touched by the running application, never containing real student data.

**Collection naming note**: the section headers below (`admin_config`, `sync_failures`, `schedule_locks`, `admin_settings`) are the conceptual names used throughout this project's docs and ADRs. Mongoose's default pluralization actually names the underlying collections `adminconfigs`, `syncfailures`, `schedulelocks` and `adminsettings` (no explicit `collection:` option is set on any of these schemas) — `slots` and `bookings` happen to already match. If you're inspecting the database directly (`mongosh`, Compass), look for the pluralized names.

### `slots`
| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `date` | string (`YYYY-MM-DD`, IST) | any calendar date the admin picked; no day-of-week restriction |
| `startHour` | number (0-23) | IST |
| `endHour` | number (0-23) | always `startHour + 1` |
| `startMinute` | number (0/15/30/45) | quarter-hour granularity; defaults to `0` |
| `endMinute` | number (0/15/30/45) | always equals `startMinute` — a slot is exactly an hour |
| `batchId` | ObjectId (ref `admin_config`) | the release that first created this slot; set once via `$setOnInsert`, never changed by a later re-release |
| `adminUsername` | string | the releasing admin; set once at release, the same snapshot treatment as `batchId` — the ownership boundary every admin-scoped read/write checks against |
| `adminName` | string | display snapshot of that admin's name at release time; may go stale if the admin is later renamed in the `Admin` tab, an accepted tradeoff for not joining through `batchId` on every slot listing |
| `evaluationId` | `'midPoint'` \| `'final'` \| `null` | the evaluation this slot is for, set once via `$setOnInsert`, never changed by a later re-release. Required on every new release (see `POST /admin/slots/release` below); `null` only ever appears on a slot created before this requirement existed |
| `isOpenByAdmin` | boolean | default `false` — nothing is bookable until admin flips this |
| `bookedCount` | number | default `0`; atomically incremented on booking, the concurrency-safe capacity gate (see architecture.md) |
| `createdAt` | Date | |

Unique index: `(adminUsername, date, startHour, startMinute)`. This supersedes a `(date, startHour, startMinute)` index, which would let only one admin ever release a given date and time — two different admins releasing the identical slot independently is expected, not an error. `server/scripts/migrateSlotAdminOwnership.js` backfills pre-existing slots and swaps the index, mirroring how `migrateSlotStartMinute.js` handled the earlier index change.

`startMinute` defaults to `0`, so a slot document written before quarter-hour starts existed still means exactly what it meant. Slots may now overlap (10:00 and 10:15 are both an hour long); the admin decides what to release, and nothing rejects an overlap.

### `bookings`
| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `slotId` | ObjectId (ref `slots`) | |
| `studentUsername` | string | matches the Sheets credential row |
| `batchId` | ObjectId (ref `admin_config`) | copied from the slot's `batchId` at booking time |
| `evaluationId` | `'midPoint'` \| `'final'` \| `null` | copied from the slot's `evaluationId` at booking time |
| `bookedAt` | Date | |

Unique index: `(batchId, studentUsername)` — a student may hold at most one booking per release batch. This is a strict superset of "no double-booking one slot" (a slot's batch never changes after creation, so the same slot always implies the same batch), which is why one index covers both rules.

Second unique index: `(studentUsername, evaluationId)`, partial — only applied when `evaluationId` is a string, so bookings for ungated (`evaluationId: null`) slots never collide with each other. This spans *every* batch, unlike the index above: a student may hold at most one pending booking per evaluation at a time, closing the gap where two different makeup batches for the same evaluation could otherwise both be booked before either is marked. Removing a booking frees the key, same as the batch index; `bookingService.freeEvaluationBooking` frees the same key without removing the booking, by clearing just its `evaluationId` back to `null` (see `booking_evaluation_freed` below). See "Evaluation-gated makeup batches" below. `server/scripts/migrateBookingEvaluationConstraint.js` backfills `evaluationId` onto bookings written before it existed and reports any pre-existing conflicts that must be resolved by hand before the index can build, mirroring how `migrateSlotAdminOwnership.js` handled the earlier index change.

### `admin_config`
An append-only record of admin actions. Two document types share the collection, distinguished by `type`:

| field | type | notes |
|---|---|---|
| `_id` | ObjectId | for a `slot_release`, doubles as the batch's `batchId`, referenced by every `Slot`/`Booking` it produced |
| `type` | `'slot_release'` \| `'slot_deletion'` \| `'booking_removal'` \| `'booking_evaluation_freed'` | |
| `data` | mixed | shape depends on `type` — see below |
| `changedBy` | string | admin identifier |
| `changedAt` | Date | |

`slot_release` — `data` is the exact submitted payload:
```
{ days: [{ date, hourBlocks: [{ startHour, endHour, startMinute, endMinute }] }], evaluationId }
```
`evaluationId` (required — `'midPoint'` or `'final'`) tags the *whole release call* — not per hour-block — as belonging to one evaluation, stamped onto every `Slot` it creates the same way `batchId` is. See "Evaluation-gated makeup batches" below.

`slot_deletion` — `data` records what a slot deletion destroyed:
```
{ slotId, date, startHour, endHour, startMinute, endMinute, removedBookings: [{ studentUsername, bookedAt }] }
```

`booking_removal` — one student dropped from a slot that survives:
```
{ bookingId, slotId, date, startHour, startMinute, studentUsername, bookedAt }
```
Written inside the delete transaction, before the bookings are removed. It exists because deletion is the one path that destroys booking records: once they are gone, nothing else records who held them. A rolled-back deletion rolls this doc back with it.

`booking_evaluation_freed` — one booking's `evaluationId` cleared back to `null`, the booking itself untouched:
```
{ bookingId, slotId, studentUsername, evaluationId, previousAttendance }
```
`evaluationId` here is the value the booking held *before* being cleared. `previousAttendance` is the student's attendance for that evaluation at the moment they were freed (`Present`, `Absent` or `null`; absent on entries written before re-vivas existed). An entry with `previousAttendance: 'Absent'` is the record that the student is a **re-viva** — see "Re-vivas" below. Unlike `booking_removal`, nothing is deleted: the booking, its roster entry and its recorded marks all survive exactly as they were — only the `(studentUsername, evaluationId)` uniqueness key is released, so the student can hold a new booking for that evaluation again. This is a deliberate, separate admin action (`PATCH /admin/bookings/:id/free-evaluation`), never an automatic side effect of marking a student's attendance — see "Evaluation-gated makeup batches" below for why marking attendance alone is not enough to free it.

`changedBy` already records the acting admin's username on every document here, which every admin-scoped read (Sessions, the Slot Grid, rosters, marks) filters on directly — no separate ownership field was needed for multi-admin support. Coverage reporting is the one deliberate exception: `getCoverage` reads one evaluation's `Slot`/`Booking` documents across every admin rather than filtering by `changedBy`, since Coverage answers an institution-wide question (see `backend.md` rule 8).

### `login_attempts`

Failed login attempts, so a run of wrong passwords can be slowed down.

| Field | Type | Notes |
|---|---|---|
| `role` | `'student' \| 'admin'` | The two credential stores are different sheets, so one may hold a username the other does not |
| `username` | string | The **submitted** username, lower-cased and trimmed, whether or not the account exists |
| `failures` | number | Count inside the current window |
| `firstFailedAt` | Date | When the window started; the window restarts rather than sliding |
| `lockedUntil` | Date \| null | `null` until the allowance is spent |
| `expiresAt` | Date | TTL anchor, always beyond the window and any lock |

Indexes: `(role, username)` unique; `expiresAt` with `expireAfterSeconds: 0`.

Persisted rather than held in memory because the API is one serverless function scaled to many instances with no shared memory — an in-memory counter would be bypassed by reaching a parallel instance and reset on every recycle. The TTL index means records clear themselves, so no cleanup job exists.

Keyed on the submitted username regardless of whether it resolves, so the endpoint cannot be used to distinguish real usernames from invented ones. Lower-cased because a lock that could be sidestepped by changing case is not a lock.

### `sync_failures`
| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `bookingId` | ObjectId (ref `bookings`) | |
| `payload` | object | the exact row that failed to append to the `BookingLog` tab — `{ bookingId, date, startTime, studentUsername, bookedAt, source }` |
| `attempts` | number | starts at `1` on first failure; incremented on each failed retry |
| `lastError` | string | message from the most recent failed attempt |
| `resolvedAt` | Date \| null | `null` until a retry succeeds |

Index: `resolvedAt` (supports the retry job's `{ resolvedAt: null }` query). Written by `bookingService.bookSlot` on a failed fire-and-forget append; drained by `sheetsSyncService.retryFailedSyncs`, called from `GET /api/cron/retry-sync` (see [api-spec.md](api-spec.md#cron)).

### `schedule_locks`
One row per quarter-hour a booking occupies, so a genuine cross-admin viva time overlap becomes a real database conflict rather than a read-then-write app-level check — the same atomic treatment already given to capacity and same-batch double-booking (see [`architecture.md`](architecture.md) for why that matters under concurrency).

| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `studentUsername` | string | |
| `date` | string (`YYYY-MM-DD`, IST) | same meaning as `slots.date` |
| `tick` | number (0-1425) | minutes past midnight, quarter-hour aligned |
| `bookingId` | ObjectId (ref `bookings`) | the booking that claimed this tick; lets removal be one `deleteMany({ bookingId })` rather than recomputing which ticks a since-deleted slot occupied |

Unique index: `(studentUsername, date, tick)`. A 1-hour slot starting at minute `m` occupies exactly `[m, m+15, m+30, m+45]` — `bookSlot` inserts those four rows in the same transaction as the booking; a duplicate-key error means this student already holds a booking (under any admin) whose time overlaps this one, and the whole transaction — including the capacity increment — rolls back. `deleteSlot` and `removeBooking` delete the matching rows in their own existing transactions. `listOpenSlots` reads the same collection to mark a slot `blockedByOtherBooking` before a student even tries to book it, so the write-path check and the read-side display can never drift apart.

### `admin_settings`
Per-admin operational config — currently just the Meet link each admin manages for their own sessions. Distinct from `admin_config` (whose types are each a one-time audit record) and from the `Admin` sheet tab (identity, read live at login, never written by the app): a Meet link changes far more often than either and has no audit-trail need of its own.

| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `adminUsername` | string | unique — one document per admin |
| `meetLink` | string | empty string means no link set; never `null` |
| `updatedAt` | Date | |

Unique index: `adminUsername`. `GET`/`PUT /api/admin/settings/meet-link` are scoped to the authenticated admin with no id in the route, so an admin can only ever read or write their own document.

### `evaluation_settings`
Cohort-wide settings for one evaluation, shared by every admin rather than owned by one. Currently just the seat total promised to students, which `GET /api/slots` counts down against.

| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `evaluationId` | `'midPoint'` \| `'final'` | unique |
| `totalSeats` | number | 1 to 10000 |
| `updatedBy` | string | the admin who last set it |
| `updatedAt` | Date | |

### `marks_release`
A visibility flag layered on top of the Students sheet's marks columns, not a copy of them — the scores themselves stay exactly where they are (see the `Students` tab below). Absence of a document means "on hold", the default: a student's evaluation is held from them until an admin explicitly releases it, so this document only needs to exist once something has actually been toggled.

| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `studentUsername` | string | |
| `evaluationId` | string | `midPoint` or `final` — matches `EVALUATIONS[].id` in `server/src/config/rubrics.js` |
| `released` | boolean | default `false` |
| `updatedAt` | Date | |
| `updatedBy` | string | the admin who last toggled it |

Unique index: `(studentUsername, evaluationId)`. `GET /students/me` filters `evaluations` through this before responding — an unreleased evaluation comes back as `null`, identical to one that was never entered. `GET /admin/students/:userId` and `GET /admin/slots/:id/roster` never filter — an admin always sees the true marks regardless of hold state, plus the release flags themselves, so they can decide whether to release. `PATCH /admin/students/:userId/marks-release` is the only write path, scoped the same way as `GET /admin/students/:userId` (booking history, 404 rather than 403 — see `backend.md` rule 8).

### `evaluation_attendance`
A **mirror**, not a second source of truth — the Sheet's attendance cell (see the `Students` tab below) stays authoritative, exactly as `marks_release` is a flag layered over Sheets-owned marks rather than a copy of them. A booking's eligibility check (`evaluationGateService.getAttendanceMap`) reads the `Students` tab live and overwrites this document with what it found. The mirror decides a booking only when that live read fails, so a Sheets outage cannot block it. `GET /api/slots` reads the mirror instead of the sheet, because every signed-in student polls that list; `refreshAttendanceMirror` keeps it current from one shared sheet read per minute.

| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `studentUsername` | string | |
| `evaluationId` | `'midPoint'` \| `'final'` | |
| `attendance` | `'Present'` \| `'Absent'` \| `null` | mirrors the Sheet's attendance cell at the moment of the last check |
| `syncedAt` | Date | when this mirror was last refreshed |

Unique index: `(studentUsername, evaluationId)`.

### `mirror_refreshes`
One document per shared mirror, recording when a refresh was last claimed. The conditional update on `claimedAt` lets exactly one serverless instance do the Sheets read each minute, however many students are polling. A failed refresh keeps its claim, so an outage is retried once a minute rather than by every poll.

| field | type | notes |
|---|---|---|
| `_id` | string | the mirror's name; currently only `evaluationAttendance` |
| `claimedAt` | Date | when the latest refresh was claimed |

### Evaluation-gated makeup batches
Every slot release must tag `evaluationId` (`midPoint` or `final`), making every slot it creates belong to that evaluation. Booking one of those slots (`POST /api/bookings` → `bookingService.bookSlot`) first checks the student's attendance cell for that evaluation, live:

- **Blank/unrecorded (`null`)** is eligible.
- **`Absent` with a re-viva** (see below) is eligible.
- **Any other recorded value** (`Present`, or `Absent` without a re-viva) blocks the booking with `409 ALREADY_EVALUATED`.

`GET /api/slots` (the student's open-slots list) previews the same gate per slot as an `alreadyEvaluated` status, computed from the mirror, so it can lag the sheet by up to a minute; the booking itself still checks the sheet.

A student's original `Booking` for that evaluation also holds the `(studentUsername, evaluationId)` key below, and nothing about marking attendance touches it (`writeMarks` only ever writes to the Sheet). `PATCH /admin/bookings/:id/free-evaluation` (`bookingService.freeEvaluationBooking`) is the explicit, separate action that releases that key — it clears the booking's `evaluationId` back to `null` without deleting the booking, so the roster and recorded marks for that session stay intact.

### Re-vivas
A **re-viva** is a student who was marked `Absent` and then freed for rebooking. Freeing reads the student's attendance first and records it as `previousAttendance` on the `booking_evaluation_freed` audit entry; that entry is the whole record — there is no separate collection, and the Sheet is not touched. Its first-attempt `Absent` stays in the Sheet until the re-viva's marks overwrite it.

- **Booking:** the attendance gate lets a re-viva through (above). The `(studentUsername, evaluationId)` index still allows one new booking only; a re-viva absent again needs freeing again. A freed booking keeps its `batchId` and `schedule_locks`, so the new slot must be in a different, non-overlapping release.
- **Marks:** the rubric is unchanged, but the total is capped at the evaluation's full marks less its `revivaDeduction` (`rubrics.js`): Final is `70 − 20 = 50`; Mid-Point has no deduction. `POST /admin/slots/:id/marks` rejects a re-viva total above the cap, and rejects any marks for the booking a student was freed from, so re-saving that old roster can't overwrite the re-viva.
- **Display:** the roster and both profile views tag a re-viva "Previously absent · Rebooked" and show the reduced total. Coverage and the Marks tab are unchanged.
- Students freed before `previousAttendance` existed are not re-vivas.

This requirement applies only going forward: slots created before it existed keep `evaluationId: null` and stay bookable exactly as before, with no gate and no extra Sheets read — `listOpenSlots` only checks Sheets attendance at all when at least one visible slot actually carries an `evaluationId`.

**A student may also hold only one *pending* booking per evaluation, across every batch — not just within one.** The attendance check above only ever blocks a booking once a student has actually been marked `Present`/`Absent`; on its own, a student could still book a second makeup batch for the same evaluation before either is attended, since two different batches never collide on the `(batchId, studentUsername)` index. The `(studentUsername, evaluationId)` partial unique index on `bookings` (above) closes that gap the same way `schedule_locks` closes the cross-admin time-overlap gap: atomically, inside the booking transaction, rather than as a read-then-write pre-check — a duplicate-key error here rejects with `409 ALREADY_BOOKED_FOR_EVALUATION`. `GET /api/slots` surfaces this too, folded into the existing `blockedByOtherBooking` status rather than a new one, since it is the same kind of "you already have something blocking you elsewhere" condition as a batch conflict or a time overlap.

## Google Sheets

Both tabs live in the "NSTEP MasterSheet" spreadsheet (id in `GOOGLE_SHEETS_SPREADSHEET_ID`). The backend's Google service account has been granted **Editor** access on this spreadsheet, so both the live credential read and the async `BookingLog` append are backed by real permissions — no further sharing step needed before Phase 0.

The spreadsheet has four tabs. Two are admin-owned inputs (`Students`, `Admin`), one is generated (`Credentials`), and one is a mirror (`BookingLog`).

### `Students` tab
The student directory, and the only place VIVA marks live.

| Cols | Contents | Written by |
|---|---|---|
| A–D | `User ID`, `Enrollment No`, `Name`, `Email` | The admin, directly in the sheet. **The application never writes these.** |
| E | Mid-Point Review: `Attendance` | `studentDirectoryService.writeMarks` |
| F–J | Mid-Point Review: the five criteria | `studentDirectoryService.writeMarks` |
| K–L | Mid-Point Review: `Total`, `Marked At` | `studentDirectoryService.writeMarks` |
| M | Final Review: `Attendance` | `studentDirectoryService.writeMarks` |
| N–R | Final Review: the five criteria | `studentDirectoryService.writeMarks` |
| S–T | Final Review: `Total`, `Marked At` | `studentDirectoryService.writeMarks` |
| U | Mid-Point Review: `Submission Link` | `studentDirectoryService.writeSubmissionLink` |
| V | Final Review: `Submission Link` | `studentDirectoryService.writeSubmissionLink` |

`User ID` is the identity the whole system keys on: it becomes a student's login username and therefore the `studentUsername` on every booking.

A marks write updates exactly one evaluation's own eight columns on one located row, so the identity columns are never inside a write range. Totals are always recomputed server-side from the criteria; a client-supplied total is ignored.

`Attendance` holds `Present` or `Absent`. Empty is a third state meaning not yet recorded, so a blank cell can never read as present.

**An absent student is a completed record, not a blank one.** Marking a student absent writes `Absent` with five zeros and a total of zero, and those zeros are produced server-side — a request cannot record marks while declaring the student absent, or the reverse. An evaluation reads back as "not yet evaluated" only when the criteria are all empty *and* attendance is unrecorded; attendance alone is enough to count as evaluated, which is what stops a session of no-shows showing marks as permanently outstanding.

A present student who genuinely scored zero on everything is distinguishable from an absent one by the attendance column alone.

The two evaluations, their per-criterion maxima, and the column each field occupies are defined once in [`server/src/config/rubrics.js`](../server/src/config/rubrics.js) — Mid-Point is 5 × 10 = 50, Final is 15/10/15/15/15 = 70. Every column is named there rather than derived as an offset from a starting letter, because an off-by-one in that arithmetic would write into the neighbouring evaluation's columns. The header row written by `scripts/setupSheets.js` comes from the same map, with an assertion that the two cannot disagree in width.

Being written here is not the same as being visible to the student — see `marks_release` above. A marks write and a release are two separate, independent actions.

`U`/`V` hold a student's own presentation link (e.g. a Google Drive share link to their PPT/PDF), one per evaluation, written by the student themselves via `PATCH /students/me/submission` — never by an admin. It is deliberately independent of the marks columns beside it: a student can submit before, during, or after their evaluation is entered, so it is not gated by `marks_release` and is never blank behind an unmarked evaluation. Only a valid `https://` URL is accepted (same check as the admin Meet Link); an empty submission clears the link. Admins see it read-only, on the slot roster and on `GET /admin/students/:userId`.

### `Admin` tab
| username | password | name |
|---|---|---|
Admin-managed directly in the sheet, read live on every admin login. There is no environment-variable fallback — `ADMIN_PASSWORD` no longer gates login. Adding or removing an administrator is a sheet edit, not a redeploy.

`name` is the display label students see on that admin's slots and bookings (`Slot.adminName`, stamped once at release — see above). It rides in the JWT after login rather than being cached anywhere or re-read from the sheet per request, since `GET /admin/me` is called on every admin page load and a live sheet read there would repeat the exact quota risk login throttling exists to prevent. A blank cell falls back to the username rather than blocking login, the same tolerance already given to a student's blank `studentName` in the `Credentials` tab below.

### `Credentials` tab
| username | password | studentName | userId | enrollmentNo | email |
|---|---|---|---|---|---|
Read live on every student login — no DB cache. Rows are generated once from the `Students` tab by `scripts/setupSheets.js`'s companion, `scripts/generateCredentials.js`: one row per `User ID` with a random 8-character password.

That script is **idempotent by construction** — an existing username is the marker that a student is already credentialed, so a re-run appends nothing and rotates no live password. It is an out-of-band script, not part of the running application; the app itself only ever reads this tab.

`userId` duplicates `username`, so the tab is readable standalone. The generator writes both from one source and never rewrites a row, so they cannot drift.

### `BookingLog` tab
| bookingId | date | startTime | studentUsername | bookedAt | source |
|---|---|---|---|---|---|
Mirror of `bookings`, appended asynchronously after each successful booking commit. Rows are also removed (matched by `bookingId`) when an admin deletes a slot, so the tab reflects bookings that still exist — that cleanup is best-effort and never blocks the deletion. MongoDB is the source of truth; this tab is for admin visibility/reporting only.

## Capacity derivation
`bookedCount` on `slots` is the live gate for the 4-student cap (see architecture.md for why it's a maintained counter, not a read-time `COUNT(bookings)`). It should always equal `COUNT(bookings WHERE slotId = X)` — a periodic integrity check job can assert this and flag drift, but the counter itself is never recomputed from bookings on the hot path.
