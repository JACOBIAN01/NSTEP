# Database Engineering Rules

## Purpose

These rules define database development standards for the Student Slot Booking System.

The datastore is split by entity across MongoDB and Google Sheets (see [ADR 0001](../../docs/architecture-decision-record/0001-mongodb-and-google-sheets-hybrid-datastore.md)). These rules must preserve data integrity, support the documented business rules, and keep that split clean and unambiguous.

---

## 1. Database Responsibility

**MongoDB** stores application-owned, transactional data:

- Slots (each owned by the admin who released it — see rule 6 for the cross-admin overlap constraint this implies)
- Bookings
- Admin config (slot release batches — one document per admin release action)
- Sync failure records (`sync_failures`)
- Schedule locks (`schedule_locks`) — the per-student, per-quarter-hour claims that make cross-admin time overlap a real database conflict
- Per-admin settings (`admin_settings`) — currently just each admin's own Meet link
- Cohort-wide evaluation settings (`evaluation_settings`) — currently the seat total promised to students, shared by every admin
- Attendance mirror (`evaluation_attendance`) and its refresh claim (`mirror_refreshes`) — a copy of the Sheet's attendance cells that serves the polled slot list and answers for a booking when Sheets cannot; the Sheet stays authoritative whenever it can be read
- Marks release/hold flags (`marks_release`) — one per (student, evaluation), layered on top of the Sheets-authoritative marks below rather than a copy of them; being written to the sheet and being visible to the student are two separate, independently-controlled facts

**Google Sheets** stores admin-managed, low-write-volume data across four tabs:

- Student credentials (`Credentials` tab) — source of truth for login, read live, never cached. Generated once from the `Students` tab by an out-of-band script; the running application only reads it.
- Admin credentials (`Admin` tab) — source of truth for admin login, read live on every attempt. There is no environment-variable fallback.
- The student directory and VIVA marks (`Students` tab) — identity columns `A:D` are admin-owned and never written by the app; the attendance and marks columns `E:T` are **written by the application and authoritative** (see rule 8).
- A mirrored copy of bookings (`BookingLog` tab) — for admin visibility only, never authoritative. Appended on booking, and pruned when a slot deletion removes the bookings behind those rows (see rule 19)

Do not store student credentials in MongoDB. Do not treat the `BookingLog` sheet as authoritative for anything — MongoDB `bookings` is the sole source of truth for booking data.

---

## 2. Before Changing the Data Model

Before modifying a schema, collection, or sheet tab:

1. Inspect the existing model in [docs/data-model.md](../../docs/data-model.md).
2. Search for all usages.
3. Identify related API endpoints.
4. Identify affected frontend consumers.
5. Check existing data relationships.
6. Consider migration or compatibility requirements for existing slot/booking documents.
7. Make the smallest necessary change, and update `docs/data-model.md` to match.

Do not change database structures casually.

---

## 3. Data Model

Keep relationships clear and understandable:

```text
Slot
  ↓
Booking (references slotId, studentUsername)
```

Additional collections may be introduced only when justified by a business requirement (e.g. `sync_failures` exists specifically to make the Sheets sync safely retriable).

Avoid unnecessary collections.

---

## 4. Booking Traceability

A booking must always be traceable to the correct slot and the correct student.

The database model should make it possible to determine:

```text
Which student made this booking?
Which slot does this booking belong to?
Is this slot currently open for booking?
```

`studentUsername` on a `Booking` is not a foreign key into MongoDB (students live in the Google Sheet) — it is the identity string verified at login time via the Sheet.

---

## 5. Data Integrity

Database constraints and application logic must work together to protect the core business rules:

* A booking must never take a slot's `bookedCount` above 4. Slots filled under the earlier cap of 5 keep their students: they count as full, keep their 12-minute windows, and Coverage counts their five seats.
* A slot is not bookable unless `isOpenByAdmin: true`.
* A student cannot hold more than one booking per release batch (which also covers "cannot book the same slot twice," since a slot's batch never changes).
* `bookedCount` must always stay consistent with the actual number of `Booking` documents for that slot (see rule 6 on atomic operations).

---

## 6. Booking Uniqueness

`(batchId, studentUsername)` is the primary uniqueness constraint for a booking — a student may hold at most one booking per admin release batch, not per slot. Since a slot's `batchId` is fixed at creation and never changes, this also blocks the narrower case of double-booking the same slot; one index covers both.

A duplicate booking attempt (double-click, retry, concurrent request, or a second attempt at a different slot in the same batch) must not create a second `Booking` document for the same student in the same batch.

Prefer a database-level unique index over an application-level check alone:

```text
Bookings.createIndex({ batchId: 1, studentUsername: 1 }, { unique: true })
```

**Cross-admin time overlap gets the same treatment, via a second collection.** With multiple independent admins, a student must never hold two bookings whose 1-hour windows overlap, regardless of which admin owns either slot — but that spans *multiple* `Slot` documents per student, so it cannot be expressed as one document's conditional update, and a plain "read the student's other bookings, compare times, then write" — even inside a transaction — is not actually serialized by MongoDB's snapshot isolation: two concurrent bookings for two *different* slots don't touch any of the same documents, so neither transaction sees the other's write. `schedule_locks` closes that race the same way as above — one row per quarter-hour tick a booking occupies, unique on `(studentUsername, date, tick)`, inserted inside the same transaction as the booking. A duplicate-key error is a real conflict and aborts the whole transaction, capacity increment included. See [data-model.md](../../docs/data-model.md#schedule_locks).

---

## 7. Historical Booking Records

A committed booking is the record of a student's slot reservation and the basis for the admin's bookings view.

Normal application operations must never allow:

* A booking to be silently edited or deleted outside an explicit admin action
* `bookedAt` to be changed after the fact
* A slot's `bookedCount` to drift from its actual `Booking` document count

Any admin correction (e.g. removing a student from a slot) must be an explicit, auditable operation — not an implicit side effect of another write.

---

## 8. External Data (Google Sheets)

Credentials — student and admin alike — originate from the Google Sheet. The running application never writes to the `Credentials` or `Admin` tabs; the only writer is the out-of-band `scripts/generateCredentials.js`, run once.

VIVA marks are the exception to "Sheets data is admin-owned". The `Students` tab's marks columns are written by the application and are the authoritative record of an evaluation — there is no MongoDB copy. The identity columns beside them are not, and must never appear in a write range.

Being recorded and being visible to the student are not the same fact. `marks_release` (MongoDB) gates whether a written evaluation is shown to the student at all — held by default, until an admin explicitly releases it — and is consulted only on the student-facing read (`GET /students/me`). The admin-facing reads (`GET /admin/students/:userId`, `GET /admin/slots/:id/roster`) always show the true, unfiltered marks plus the release flags themselves, since an admin needs to see what's actually recorded to decide whether to release it.

Clearly distinguish:

```text
Sheets-owned, app never writes → Credentials, Admin, Students A:D (identity)
Application-owned              → Slots, Bookings, AdminConfig (MongoDB, read/write)
Application-written, authoritative → Students E:T (VIVA attendance + marks)
Application-pushed mirror      → BookingLog (write-only, best-effort)
```

Two rules follow from putting authoritative data in a spreadsheet:

- **A marks write targets one evaluation's own columns on one located row** — never a whole-row write, never an append. That is what makes a range mistake cosmetic rather than a corrupted directory. Those columns are *named* in the rubric config, not derived as offsets from a starting letter, because an off-by-one there lands in the neighbouring evaluation.
- **Totals are recomputed server-side on every write.** A client-supplied total is ignored, and a stored total is only trusted on read if it parses.

Do not create a MongoDB copy of the Credentials sheet "for convenience" — this was an explicit decision (see rule 1 and the ADR), not an oversight.

---

## 9. Timestamps

Use consistent timestamps:

```text
createdAt   (slots, admin_config)
bookedAt    (bookings)
changedAt   (admin_config edits)
resolvedAt  (sync_failures, null until retried successfully)
```

All timestamps represent IST (Asia/Kolkata) wall-clock meaning even if stored as UTC `Date` — be explicit about this in any date-formatting code.

Do not manually construct timestamps when Mongoose/MongoDB can reliably manage them.

---

## 10. Null and Optional Data

Use optional fields intentionally.

Do not store meaningless placeholder values such as `""`, `"N/A"`, or `"unknown"` when a field should be absent or `null` — e.g. `sync_failures.resolvedAt` should be `null` until resolved, never an empty string.

---

## 11. Schema Validation

Validate important data before persistence:

* `date` is a valid calendar date, not in the past (IST) — any day of the week is allowed
* `startHour`/`endHour` form exactly a 1-hour block, and `startMinute`/`endMinute` are equal and on a quarter hour (`0`/`15`/`30`/`45`)
* `studentUsername` is non-empty and matches the format used in the Credentials sheet
* `slotId` is a valid ObjectId referencing an existing slot

Database-level schema validation (Mongoose schema types/required fields) should be used alongside application-level validation, not instead of it.

---

## 12. Slot Lifecycle / Status

A slot's effective status is derived, not stored as a separate free-text field:

```text
Not yet generated   → no slot document exists for that date+hour
Closed              → isOpenByAdmin: false
Closed (by time)    → the slot's start instant has passed, whatever isOpenByAdmin says
Open                → isOpenByAdmin: true, bookedCount < 4
Full                → isOpenByAdmin: true, bookedCount >= 4
```

Closed-by-time is computed on every read (`hasSlotStarted` in `vivaSchedule.js`) and enforced in `bookSlot`; nothing is stored and `isOpenByAdmin` is never overwritten, so there is no cron to lag behind.

Do not introduce an additional `status` string field that duplicates what `isOpenByAdmin` + `bookedCount` already express — that would let the two go out of sync.

---

## 13. Slot Release Batches

One admin release action (`POST /admin/slots/release`) creates one `admin_config` document (`type: 'slot_release'`) holding the exact `{date, hourBlocks}` payload submitted. That document's `_id` is the batch's `batchId`, stamped onto every `Slot` the call produces (via `$setOnInsert`, so a later re-release of the same date+hour never reassigns it) — not computed from a hardcoded anchor date or a `weekNumber` counter.

Do not introduce multiple representations of the same release state.

---

## 14. Indexes

Add indexes that support real query patterns:

```text
slots:     (date, startHour, startMinute) unique
bookings:  (batchId, studentUsername) unique
sync_failures: resolvedAt (for the retry job's query)
```

Only create indexes with a meaningful query or uniqueness purpose. Avoid excessive indexes.

---

## 15. Query Design

Database queries should:

* Request only required data where practical (e.g. project the fields the admin bookings view actually needs)
* Use the indexes above
* Avoid unnecessary repeated queries
* Respect ownership (a student's "my bookings" query must always filter by their own `studentUsername`)
* Avoid fetching large unbounded result sets — paginate the admin bookings view once volume grows

Do not optimize prematurely.

---

## 16. Relationships

Maintain the clear relationship chain:

```text
Google Sheet Credentials row (studentUsername)
  ↓
Booking (slotId, studentUsername, batchId)
  ↓
Slot (date, startHour, endHour, startMinute, endMinute, batchId)
  ↓
AdminConfig (type: 'slot_release') — the release that created the slot; its _id is the batchId
```

A booking should always be traceable to the correct slot and student. Do not create ambiguous relationships (e.g. never store a booking without a valid `slotId`).

---

## 17. Atomic Operations

The booking write is the one place a MongoDB transaction is required: the capacity-gated `Slot.findOneAndUpdate` (checking `bookedCount < 4` and `isOpenByAdmin: true`, then `$inc`) and the `Booking.create` insert must commit or abort together.

```text
session.startTransaction()
  Slot.findOneAndUpdate({ _id, isOpenByAdmin: true, bookedCount: { $lt: 4 } }, { $inc: { bookedCount: 1 } })
  Booking.create({ slotId, studentUsername, batchId, bookedAt })
session.commitTransaction()
```

Do not use transactions for independent, single-document operations (e.g. toggling `isOpenByAdmin` alone) without a clear reason.

---

## 18. Updates

Updates should modify only the fields that are intentionally changing.

Be particularly careful with `bookedCount` — it must only ever change via the atomic increment inside the booking transaction (or an explicit, audited admin correction), never as a side effect of an unrelated update.

---

## 19. Deletes

Deletion must be treated carefully.

Never allow a normal student booking flow to delete:

* Booking records
* Slot documents that have existing bookings
* Admin release-log entries

There are exactly two deletion paths, both explicit admin actions. `slotService.deleteSlot` (`DELETE /api/admin/slots/:id`) removes a released slot together with every booking on it. Its rules:

* The audit doc, the booking deletes, and the slot delete all commit in **one transaction** — a partial failure must leave the slot and every booking intact.
* A `slot_deletion` doc is written to `admin_config` **before** the bookings are destroyed, recording each removed `studentUsername` and `bookedAt`. Nothing else preserves that once the bookings are gone.
* `bookedCount` needs no decrement here, because the slot document carrying it is deleted in the same transaction.
* Deleting frees each affected student's `(batchId, studentUsername)` key, so they can book another slot in the same release. That is the point of the feature, not a side effect.
* The deleted bookings' unresolved `sync_failures` rows are removed **in the same transaction**. Leaving them would let the retry job re-append those bookings to the sheet after the cleanup below had already run.
* Each deleted booking's `schedule_locks` rows are removed **in the same transaction** too (`deleteMany({ bookingId: { $in: ... } })`), or the freed ticks would stay claimed and block a legitimate future booking at that time.
* The `BookingLog` sheet rows are removed too, but **outside** the transaction, best-effort, after it commits. The mirror is not authoritative, so a Sheets failure there is logged and ignored — it must never fail a committed deletion (see [backend.md](backend.md) rule 17).

`bookingService.removeBooking` (`DELETE /api/admin/bookings/:id`) is the narrower one: it drops **one** student while the slot survives, so correcting a mistaken booking no longer destroys the others. Same shape, with one addition:

* `bookedCount` **must** be decremented atomically, in the same transaction as the booking delete — never two separate writes — because here the slot document survives. Guard the update with `bookedCount: { $gt: 0 }`: the schema's `min: 0` is a document validator and does not apply to an `updateOne`, so nothing else stops a double removal driving the count negative.
* The removed booking's `schedule_locks` rows are freed in the same transaction, same reason as the deletion path above.
* Removing one student **compacts the session**: viva windows are derived from booking order, so every student behind them moves fifteen minutes earlier. That is accepted rather than prevented — the windows stay derived and the student portal always shows the live time — but the admin is told how many students move before confirming, because they may already have been given their old time.

Student-initiated booking cancellation remains out of scope for v1 (see [.claude/product-requirements.md](../product-requirements.md)) — only the admin can remove a booking.

---

## 20. Migrations and Existing Data

When changing an existing schema (e.g. adding a field to `slots`):

1. Identify existing slot/booking documents affected.
2. Determine whether old records remain compatible (e.g. a new optional field defaults sensibly for existing rows).
3. Plan any required backfill.
4. Avoid silently breaking existing bookings.
5. Verify the booking flow still works against pre-existing data.

Do not assume the database contains only newly created data once the system has been live for a weekend or two.

---

## 21. Sensitive Data

Do not store sensitive information unless required.

* Student and admin passwords are never stored in MongoDB — they exist only in the Google Sheet, read live (see rule 1).
* Those passwords are stored in plaintext in the sheet, which makes **sheet access equivalent to login access for every account**. Restricting who can view the spreadsheet is a security control, not an administrative preference.
* VIVA marks are personal data about a named student. A student may read only their own; the endpoint that serves them derives the identity from the verified JWT and never from a request parameter.
* The JWT secret and Google service-account key are environment configuration, never database fields.
* Do not store more student personal information than the product needs (username, name — nothing else).

---

## 22. Database Errors

Database errors should be handled at the backend boundary (see [backend.md](backend.md)).

Do not expose raw MongoDB errors (e.g. duplicate-key error text) to users — translate them into application-level errors like `ALREADY_BOOKED`.

Log useful diagnostic information without exposing secrets.

---

## 23. Performance

Prefer simple and predictable database operations.

Avoid:

* N+1 queries (e.g. fetching bookings per slot in a loop instead of one aggregated query)
* Unnecessary full-collection scans
* Repeated identical queries
* Unbounded large result sets

Use pagination where datasets can reasonably become large (the admin bookings view, over a full semester).

---

## 24. Database Configuration

Database connection configuration must come from environment variables.

```text
MONGODB_URI
```

Never hardcode connection strings, and never commit real credentials for the Mongo instance or the Google service account.

---

## 25. Testing

Database-related tests should prioritize:

* Booking creation under the capacity cap
* Concurrency: parallel booking attempts on one slot never exceed 4, and never create a duplicate `(batchId, studentUsername)` pair
* Rejection of bookings on unopened slots
* `bookedCount` staying consistent with actual `Booking` document counts after concurrent writes
* Invalid input handling
* Database failure handling (connection loss mid-transaction)

Test important constraints rather than every trivial database operation.

---

## 26. Completion Checklist

Before completing database work, verify:

* The data model remains consistent with [docs/data-model.md](../../docs/data-model.md).
* The MongoDB/Sheets split is respected: no credential caching, no application write to the `Credentials` or `Admin` tabs, and no write to the `Students` identity columns.
* Any marks write is confined to one evaluation's columns, with the total recomputed server-side, and an absent student's zeros produced server-side rather than accepted from the caller.
* Important business rules (capacity cap, admin-open check, no double-booking) are enforced.
* Duplicate bookings cannot be created.
* `bookedCount` stays consistent with `Booking` documents.
* Required indexes exist.
* Queries are appropriate and respect booking ownership.
* Sensitive data (credentials, secrets) is protected and never duplicated into MongoDB.
* Existing data is not unnecessarily broken.
* Relevant tests/checks pass.
* No unnecessary database complexity was introduced.
