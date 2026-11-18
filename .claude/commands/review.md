Review the current diff against this project's non-negotiable invariants for the Student Slot Booking System. For each invariant, check the changed code and report any violation with file:line.

1. **No overbooking**: a slot must never end up with more than 4 students, even under concurrent requests. Any booking write must be atomic (e.g. a single conditional update keyed on current count < 4), never a read-then-write pair of separate operations.
2. **No booking on unopened slots**: a slot must not be bookable unless `is_open_by_admin` (or equivalent) is true at the moment of the write, checked server-side as part of the same atomic operation — not just filtered out of the UI list.
3. **No client-trusted capacity or eligibility checks**: any capacity, "is open", or "already booked" check done in the frontend/client must be re-verified server-side before committing a write. Treat all client input as untrusted.
4. **No double-booking by the same student**: a student must not be able to end up in the same slot twice (e.g. via a unique index or equivalent constraint on (slot, student), not just an application-level check).
5. **Google Sheets sync never blocks or loses a booking**: any write to the Google Sheets booking-log mirror must be best-effort and asynchronous relative to the booking response. A booking must never fail, hang, or roll back because of a Sheets API error, rate limit, or timeout. Failed syncs must be logged/retried, not silently dropped without a trace.
6. **Credentials are never cached stale**: student *and admin* login must read live from the Google Sheet on each attempt, not from a stale in-memory or DB cache, per the agreed design (unless a caching change has been explicitly approved and documented).
6b. **Sheet writes stay in their lane**: the app may write only `BookingLog` (best-effort mirror) and `Students!E:R` (VIVA marks). It must never write the `Credentials` or `Admin` tabs, nor the `Students` identity columns `A:D`. A marks write must target one evaluation's own columns on one located row, with the total recomputed server-side.
7. **Typed errors, no thrown strings**: error handling follows the project convention of typed/structured errors.

Report findings ranked most-severe first. If no violations are found for an invariant, do not mention it — only report actual findings.
