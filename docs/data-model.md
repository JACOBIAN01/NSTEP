# Data Model

## MongoDB

Database name: `nstep` (set explicitly in `MONGODB_URI`, not left to default to `test`). The test suite (see [architecture.md](architecture.md#testing)) runs against an isolated `nstep_test` database on the same cluster — same schemas, never touched by the running application, never containing real student data.

**Collection naming note**: the section headers below (`admin_config`, `sync_failures`) are the conceptual names used throughout this project's docs and ADRs. Mongoose's default pluralization actually names the underlying collections `adminconfigs` and `syncfailures` (no explicit `collection:` option is set on either schema) — `slots` and `bookings` happen to already match. If you're inspecting the database directly (`mongosh`, Compass), look for the pluralized names.

### `slots`
| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `date` | string (`YYYY-MM-DD`, IST) | must be a Saturday or Sunday |
| `startHour` | number (0-23) | IST |
| `endHour` | number (0-23) | always `startHour + 1` |
| `weekNumber` | number | for grouping into "next 4 weekends" releases |
| `isOpenByAdmin` | boolean | default `false` — nothing is bookable until admin flips this |
| `bookedCount` | number | default `0`; atomically incremented on booking, the concurrency-safe capacity gate (see architecture.md) |
| `createdAt` | Date | |

Unique index: `(date, startHour)`.

### `bookings`
| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `slotId` | ObjectId (ref `slots`) | |
| `studentUsername` | string | matches the Sheets credential row |
| `bookedAt` | Date | |

Unique index: `(slotId, studentUsername)` — prevents the same student double-booking one slot.

### `admin_config`
Single collection holding two document "types" via a `type` field, since both are small admin-authored records:
| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `type` | `'slot_hour_template'` \| `'weekend_release'` | |
| `data` | mixed | template: `[{ startHour, endHour }]`; release: `{ weekNumbers: number[] }` |
| `changedBy` | string | admin identifier |
| `changedAt` | Date | |

### `sync_failures`
| field | type | notes |
|---|---|---|
| `_id` | ObjectId | |
| `bookingId` | ObjectId (ref `bookings`) | |
| `payload` | object | the exact row that failed to append to the `BookingLog` tab — `{ bookingId, date, startHour, studentUsername, bookedAt, source }` |
| `attempts` | number | starts at `1` on first failure; incremented on each failed retry |
| `lastError` | string | message from the most recent failed attempt |
| `resolvedAt` | Date \| null | `null` until a retry succeeds |

Index: `resolvedAt` (supports the retry job's `{ resolvedAt: null }` query). Written by `bookingService.bookSlot` on a failed fire-and-forget append; drained by `sheetsSyncService.retryFailedSyncs`, called from `GET /api/cron/retry-sync` (see [api-spec.md](api-spec.md#cron)).

## Google Sheets

Both tabs live in the "NSTEP MasterSheet" spreadsheet (id in `GOOGLE_SHEETS_SPREADSHEET_ID`). The backend's Google service account has been granted **Editor** access on this spreadsheet, so both the live credential read and the async `BookingLog` append are backed by real permissions — no further sharing step needed before Phase 0.

### `Credentials` tab
| username | password | studentName |
|---|---|---|
Admin-managed directly in the sheet. Read live on every student login — no DB cache.

### `BookingLog` tab
| bookingId | date | startHour | studentUsername | bookedAt | source |
|---|---|---|---|---|---|
Append-only mirror of `bookings`, written asynchronously after each successful booking commit. MongoDB is the source of truth; this tab is for admin visibility/reporting only.

## Capacity derivation
`bookedCount` on `slots` is the live gate for the 5-student cap (see architecture.md for why it's a maintained counter, not a read-time `COUNT(bookings)`). It should always equal `COUNT(bookings WHERE slotId = X)` — a periodic integrity check job can assert this and flag drift, but the counter itself is never recomputed from bookings on the hot path.
