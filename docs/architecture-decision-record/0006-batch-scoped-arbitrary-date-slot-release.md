# 0006 - Batch-Scoped, Arbitrary-Date Slot Release

Status: Accepted

## Context
The original design released slots on a rigid, hardcoded model: a single anchor date (`ANCHOR_SATURDAY = '2025-09-13'`) and a `weekNumber` counter derived from it meant every released slot fell on a computed Saturday or Sunday, and the admin's only control was a bare count ("release the next N weekends"). This had two real costs in practice:
- **The admin UI was confusing.** A separate, global "hour-block template" page had to be edited before a release, and the release form itself gave the admin no visibility into which actual calendar dates a given count would produce until after clicking Release.
- **The one-booking-per-student rule was tied to a single slot**, via a unique `(slotId, studentUsername)` index — nothing stopped a student from booking a second, different slot, since there was no concept larger than "one slot" to scope a limit to.

## Decision
Replace the anchor/weekNumber model with admin-picked, arbitrary calendar dates, and introduce a **batch**: one `POST /admin/slots/release` call, identified by the `_id` of the `admin_config` document (`type: 'slot_release'`) it creates. That `_id` becomes a `batchId`, stamped (via `$setOnInsert`, so a later re-release of the same date+hour never reassigns it) onto every `Slot` the call produces.

`Booking` gains its own `batchId`, copied from the slot at booking time, and the uniqueness constraint moves from `(slotId, studentUsername)` to `(batchId, studentUsername)` — a strict superset of the old rule, since a slot's batch never changes after creation (same slot always implies same batch). A student may now hold at most one booking per batch, and can book again once the admin releases a different batch — not one booking ever, and not one booking per slot.

The admin's day-of-week and hour-block choices per release are entirely client-side conveniences (a bulk-vs-per-day toggle) — the server only ever accepts an explicit `{days: [{date, hourBlocks}]}` array and never branches on how the client assembled it.

## Consequences
- **A slot's batch is fixed at first creation, forever.** If a later, unrelated release call happens to target the exact same `{date, startHour}` an earlier batch already created (e.g. two overlapping ranges), the slot silently keeps the *first* batch's id — the second release's own `admin_config` record still lists that date/hour as something it "released," even though the live `Slot` document belongs to the earlier batch. This doesn't affect bookability (the admin-facing slot table always reflects live state), only which batch a booking-limit calculation attributes the slot to.
- **A genuine, newly-reachable race.** Two concurrent releases targeting the same not-yet-existing slot can both attempt the initiating insert; the loser now gets a real `E11000` from the database instead of the near-impossible collision the old strictly-incrementing `weekNumber` counter made practically unreachable. `slotService.createSlots` catches this and retries once as a plain update, so the losing request still succeeds (reopening the slot the other request just created) instead of surfacing an error.
- **No more Saturday/Sunday restriction.** This was a deliberate, explicit product decision (not a side effect) — the admin can now release slots for any calendar date.
- Removes an entire layer of indirection (anchor date, `weekNumber`, a separate global hour-template) in favor of one uniform, explicit release payload — fewer moving parts, and the admin sees exactly which dates and hours they're releasing before submitting, addressing the original UI-confusion complaint directly.
