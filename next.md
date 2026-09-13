# Next: Evaluation-gated makeup batches

## Problem
Any student can rebook once a new batch releases, regardless of attendance — eligibility is per-batch only, and attendance (Sheets) has no link to bookings (Mongo). Want: a student marked **Present** for an evaluation should be blocked from a makeup release tagged for that evaluation; **Absent**/unmarked students can still book. Opt-in per release — untagged releases unchanged.

## Design
Add optional `evaluationId` (`midPoint`/`final`/`null`), propagated like `batchId` (`AdminConfig` → `Slot` via `$setOnInsert`, never overwritten on re-release). `bookSlot` pre-checks it (one `getStudentProfile` Sheets read) before its transaction — reject `409 ALREADY_EVALUATED` if `Present`.

## Touch points
- `Slot.js` / `AdminConfig.js` — new `evaluationId` field.
- `slotService.js` — validate + propagate on release; `listOpenSlots` gets `alreadyEvaluated` status.
- `admin.routes.js` — pass `evaluationId` through on release.
- `bookingService.js` — the gate check in `bookSlot`.
- `AdminSlotGrid.jsx` — optional evaluation picker on release form.
- `BookSlot.jsx` — new `alreadyEvaluated` badge (closed tone).
- Docs: `data-model.md`, `api-spec.md`, `phases.md`.

## Key decisions
- Sheets failure on booking gate → generic 500. On list gate → fail closed per-slot only.
- One `evaluationId` per release call (not per hour-block).
- Show the gate on the admin's slot table so it's not invisible.

## Tests
Present→409, Absent/unmarked→201, ungated→unaffected, re-release keeps original `evaluationId`, concurrency test untouched.
