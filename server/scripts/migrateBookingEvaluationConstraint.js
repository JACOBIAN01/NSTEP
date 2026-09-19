// Backfills evaluationId onto Booking documents written before it existed
// (copied from each booking's own Slot, the same snapshot bookSlot takes at
// booking time), then reports any (studentUsername, evaluationId) pairs that
// would violate the new partial unique index — a student holding two pending
// bookings for the same evaluation across two different batches, exactly the
// gap this constraint closes. Those must be resolved by hand (remove one of
// the conflicting bookings via the admin UI) before Booking.syncIndexes()
// below can succeed; this script does not choose one automatically.
//
// Usage: node scripts/migrateBookingEvaluationConstraint.js
//
// Safe to run repeatedly: a booking that already has an evaluationId is left
// untouched, and syncIndexes() no-ops once the index already exists.
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const mongoose = (await import('mongoose')).default
const { Booking } = await import('../src/models/Booking.js')
const { Slot } = await import('../src/models/Slot.js')

await mongoose.connect(process.env.MONGODB_URI)

try {
  const unbackfilled = await Booking.find({ evaluationId: { $exists: false } }, 'slotId')
  console.log(`bookings missing evaluationId: ${unbackfilled.length}`)

  if (unbackfilled.length > 0) {
    const slots = await Slot.find(
      { _id: { $in: unbackfilled.map((b) => b.slotId) } },
      'evaluationId',
    )
    const evaluationIdBySlot = new Map(slots.map((s) => [s._id.toString(), s.evaluationId ?? null]))

    let backfilled = 0
    for (const booking of unbackfilled) {
      const evaluationId = evaluationIdBySlot.get(booking.slotId.toString()) ?? null
      await Booking.updateOne({ _id: booking._id }, { $set: { evaluationId } })
      backfilled += 1
    }
    console.log(`backfilled ${backfilled} booking(s)`)
  } else {
    console.log('nothing to backfill')
  }

  const conflicts = await Booking.aggregate([
    { $match: { evaluationId: { $ne: null } } },
    { $group: { _id: { studentUsername: '$studentUsername', evaluationId: '$evaluationId' }, count: { $sum: 1 }, bookingIds: { $push: '$_id' } } },
    { $match: { count: { $gt: 1 } } },
  ])

  if (conflicts.length > 0) {
    console.log(`\n${conflicts.length} conflicting pair(s) found — resolve these before the index can be created:`)
    for (const c of conflicts) {
      console.log(`  ${c._id.studentUsername} / ${c._id.evaluationId}: bookings ${c.bookingIds.join(', ')}`)
    }
    console.log('\nRemove one booking from each pair (DELETE /api/admin/bookings/:id) and re-run this script.')
    process.exitCode = 1
  } else {
    console.log('no conflicts — safe to build the index')

    const before = await Booking.collection.indexes()
    console.log('indexes before:', before.map((i) => i.name).join(', '))

    await Booking.syncIndexes()

    const after = await Booking.collection.indexes()
    console.log('indexes after: ', after.map((i) => i.name).join(', '))
  }
} finally {
  await mongoose.disconnect()
}
