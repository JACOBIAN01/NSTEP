// One-off backfill: tags every currently open slot that predates the
// evaluationId requirement (Phase 141) as belonging to Mid-Point.
//
// These are slot documents whose (adminUsername, date, startHour, startMinute)
// already existed before evaluationId existed — re-opening or re-releasing an
// already-existing slot time never retroactively stamps a tag onto it, since
// upsertSlot only sets evaluationId via $setOnInsert on a genuine insert. Left
// alone, these slots stay an unrestricted escape hatch from the whole
// evaluation-gating feature: a student already marked Present/Absent for
// midPoint can freely book any of them, since the gate only ever fires for a
// slot that actually carries a matching evaluationId.
//
// Usage: node scripts/backfillOpenSlotsEvaluationId.js
//
// Only touches currently OPEN slots with no evaluationId — closed slots are
// left untouched since they aren't bookable regardless. Safe to run
// repeatedly: a slot that already has an evaluationId is never matched.
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const mongoose = (await import('mongoose')).default
const { Slot } = await import('../src/models/Slot.js')

await mongoose.connect(process.env.MONGODB_URI)

try {
  const filter = { isOpenByAdmin: true, evaluationId: { $in: [null] } }

  const matching = await Slot.find(filter, 'date startHour startMinute adminUsername').sort({ date: 1, startHour: 1 })
  console.log(`open, untagged slots found: ${matching.length}`)
  for (const s of matching) {
    console.log(`  ${s.date} ${String(s.startHour).padStart(2, '0')}:${String(s.startMinute).padStart(2, '0')} (${s.adminUsername})`)
  }

  if (matching.length === 0) {
    console.log('nothing to backfill')
  } else {
    const result = await Slot.updateMany(filter, { $set: { evaluationId: 'midPoint' } })
    console.log(`matched: ${result.matchedCount}, modified: ${result.modifiedCount}`)
  }

  const remaining = await Slot.countDocuments({ isOpenByAdmin: true, evaluationId: { $in: [null] } })
  const nowMidPoint = await Slot.countDocuments({ isOpenByAdmin: true, evaluationId: 'midPoint' })
  console.log(`remaining untagged open slots: ${remaining} | open midPoint slots now: ${nowMidPoint}`)
} finally {
  await mongoose.disconnect()
}
