# 0005 - Best-Effort, Asynchronous Booking-Log Sync to Google Sheets

Status: Accepted

## Context
Every successful booking is mirrored to a `BookingLog` tab in the same Google Sheet as student credentials (see [0001](0001-mongodb-and-google-sheets-hybrid-datastore.md)), purely for admin visibility — it is never read back by the application. The Google Sheets API has its own rate limits, latency, and failure modes, all independent of MongoDB. If this mirror write were synchronous and on the critical path, a Sheets outage or quota exhaustion would turn into a failed or slow booking response — even though MongoDB, the actual source of truth, already committed successfully.

## Decision
The mirror write is fire-and-forget, started only after the booking transaction has already committed and the response is ready to return:
1. `bookingService.bookSlot` returns to the caller as soon as the MongoDB transaction commits — it does not `await` the Sheets append.
2. `sheetsSyncService.appendBookingLog(...)` runs in the background; its promise is deliberately un-awaited.
3. On failure, the failure is recorded as a `sync_failures` document (`bookingId`, `payload`, `attempts`, `lastError`, `resolvedAt: null`) instead of being thrown anywhere the student or admin request could observe it.
4. A scheduled job (`GET /api/cron/retry-sync`, driven by Vercel Cron, guarded by a `CRON_SECRET` bearer token) periodically retries unresolved `sync_failures` rows and marks each one resolved on success.

## Consequences
- A booking can never fail, slow down, or roll back because of Google Sheets — the two systems' availability is fully decoupled on the write path.
- The `BookingLog` tab can lag behind MongoDB during a Sheets outage, by however long it takes the retry job to drain the backlog once Sheets recovers. This is acceptable because the tab is explicitly a reporting mirror, not a system of record.
- `sync_failures` needs no alerting in v1 — a stuck failure is only discovered by an admin noticing a missing BookingLog row or by inspecting the collection directly. Acceptable at this project's scale (one admin, one semester); would need monitoring if adopted somewhere with less direct admin attention.

  *Update, multi-admin support:* the original "one admin" premise no longer holds, but `sync_failures` still has no per-admin scoping and is never surfaced through any admin-facing endpoint — it remains something inspected directly in the database, by whoever has that access, regardless of how many admins the system has. The decision itself is unaffected; only the parenthetical is now stale.
