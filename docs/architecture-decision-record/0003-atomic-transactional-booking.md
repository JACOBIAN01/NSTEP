# 0003 - Atomic, Transactional Capacity-Gated Booking

Status: Accepted

## Context
The hard cap of 4 students (originally 5) per slot must hold under real concurrency — a release can draw 100+ near-simultaneous booking attempts against the same popular slot. A read-then-write approach (read `bookedCount`, check `< 4` in application code, then insert) is a classic race: two requests can both read "3 booked", both decide to proceed, and both insert, producing 5.

## Decision
Enforce the cap as a single atomic conditional database operation, not application logic:
```js
Slot.findOneAndUpdate(
  { _id: slotId, isOpenByAdmin: true, bookedCount: { $lt: 4 } },
  { $inc: { bookedCount: 1 } },
)
```
MongoDB evaluates the filter and the increment as one indivisible operation — only one of two concurrent requests against a slot at `bookedCount: 3` can match and increment it to 4; the other's filter no longer matches and it returns `null`, which the service maps to `FULL` or `NOT_OPEN`.

This increment and the subsequent `Booking.create` (blocked by the unique `(batchId, studentUsername)` index — see [ADR 0006](0006-batch-scoped-arbitrary-date-slot-release.md) for why the constraint is scoped to a release batch rather than a single slot) run inside one MongoDB multi-document transaction (`session.withTransaction`). If the insert fails — most commonly a duplicate-key error from a double-booking attempt, or from booking a second slot in a batch the student already has a booking in — the whole transaction aborts and the increment is rolled back automatically, so `bookedCount` never drifts from the real number of `Booking` documents. A slot's batch never changes after creation, so the same slot always implies the same batch, meaning this one index still fully covers same-slot double-booking too.

## Consequences
- Requires a MongoDB replica set for multi-document transactions — standard on Atlas (used here) and most managed Mongo offerings, but would need `rs.initiate()` on a bare single-node `mongod`.
- Adds transaction overhead per booking (observed ~150-200ms round-trip against Atlas in testing) — acceptable for a once-per-weekend booking action, not a high-frequency hot path.
- No external lock manager (e.g. Redis-based distributed lock) is needed — the database's own atomicity guarantee is the concurrency control, which is simpler to reason about and has one fewer moving part to operate.
