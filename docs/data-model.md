# Data Model

## MongoDB

Database name: `nstep` (set explicitly in `MONGODB_URI`, not left to default to `test`). The test suite (see [architecture.md](architecture.md#testing)) runs against an isolated `nstep_test` database on the same cluster — same schemas, never touched by the running application, never containing real student data.

**Collection naming note**: the section headers below (`admin_config`, `sync_failures`) are the conceptual names used throughout this project's docs and ADRs. Mongoose's default pluralization actually names the underlying collections `adminconfigs` and `syncfailures` (no explicit `collection:` option is set on either schema) — `slots` and `bookings` happen to already match. If you're inspecting the database directly (`mongosh`, Compass), look for the pluralized names.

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
| `isOpenByAdmin` | boolean | default `false` — nothing is bookable until admin flips this |
| `bookedCount` | number | default `0`; atomically incremented on booking, the concurrency-safe capacity gate (see architecture.md) |
| `createdAt` | Date | |

Unique index: `(date, startHour, startMinute)`. This supersedes a `(date, startHour)` index, which would reject a 10:15 slot on a date that already has a 10:00 one — `server/scripts/migrateSlotStartMinute.js` drops it.

`startMinute` defaults to `0`, so a slot document written before quarter-hour starts existed still means exactly what it meant. Slots may now overlap (10:00 and 10:15 are both an hour long); the admin decides what to release, and nothing rejects an overlap.

### `bookings`
| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `slotId` | ObjectId (ref `slots`) | |
| `studentUsername` | string | matches the Sheets credential row |
| `batchId` | ObjectId (ref `admin_config`) | copied from the slot's `batchId` at booking time |
| `bookedAt` | Date | |

Unique index: `(batchId, studentUsername)` — a student may hold at most one booking per release batch. This is a strict superset of "no double-booking one slot" (a slot's batch never changes after creation, so the same slot always implies the same batch), which is why one index covers both rules.

### `admin_config`
An append-only record of admin actions. Two document types share the collection, distinguished by `type`:

| field | type | notes |
|---|---|---|
| `_id` | ObjectId | for a `slot_release`, doubles as the batch's `batchId`, referenced by every `Slot`/`Booking` it produced |
| `type` | `'slot_release'` \| `'slot_deletion'` | |
| `data` | mixed | shape depends on `type` — see below |
| `changedBy` | string | admin identifier |
| `changedAt` | Date | |

`slot_release` — `data` is the exact submitted payload:
```
{ days: [{ date, hourBlocks: [{ startHour, endHour, startMinute, endMinute }] }] }
```

`slot_deletion` — `data` records what a slot deletion destroyed:
```
{ slotId, date, startHour, endHour, startMinute, endMinute, removedBookings: [{ studentUsername, bookedAt }] }
```

`booking_removal` — one student dropped from a slot that survives:
```
{ bookingId, slotId, date, startHour, startMinute, studentUsername, bookedAt }
```
Written inside the delete transaction, before the bookings are removed. It exists because deletion is the one path that destroys booking records: once they are gone, nothing else records who held them. A rolled-back deletion rolls this doc back with it.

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

`User ID` is the identity the whole system keys on: it becomes a student's login username and therefore the `studentUsername` on every booking.

A marks write updates exactly one evaluation's own eight columns on one located row, so the identity columns are never inside a write range. Totals are always recomputed server-side from the criteria; a client-supplied total is ignored.

`Attendance` holds `Present` or `Absent`. Empty is a third state meaning not yet recorded, so a blank cell can never read as present.

**An absent student is a completed record, not a blank one.** Marking a student absent writes `Absent` with five zeros and a total of zero, and those zeros are produced server-side — a request cannot record marks while declaring the student absent, or the reverse. An evaluation reads back as "not yet evaluated" only when the criteria are all empty *and* attendance is unrecorded; attendance alone is enough to count as evaluated, which is what stops a session of no-shows showing marks as permanently outstanding.

A present student who genuinely scored zero on everything is distinguishable from an absent one by the attendance column alone.

The two evaluations, their per-criterion maxima, and the column each field occupies are defined once in [`server/src/config/rubrics.js`](../server/src/config/rubrics.js) — Mid-Point is 5 × 10 = 50, Final is 15/10/15/15/15 = 70. Every column is named there rather than derived as an offset from a starting letter, because an off-by-one in that arithmetic would write into the neighbouring evaluation's columns. The header row written by `scripts/setupSheets.js` comes from the same map, with an assertion that the two cannot disagree in width.

### `Admin` tab
| username | password |
|---|---|
Admin-managed directly in the sheet, read live on every admin login. There is no environment-variable fallback — `ADMIN_PASSWORD` no longer gates login. Adding or removing an administrator is a sheet edit, not a redeploy.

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
`bookedCount` on `slots` is the live gate for the 5-student cap (see architecture.md for why it's a maintained counter, not a read-time `COUNT(bookings)`). It should always equal `COUNT(bookings WHERE slotId = X)` — a periodic integrity check job can assert this and flag drift, but the counter itself is never recomputed from bookings on the hot path.
