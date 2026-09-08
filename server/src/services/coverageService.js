import { AdminConfig } from '../models/AdminConfig.js'
import { Slot } from '../models/Slot.js'
import { Booking } from '../models/Booking.js'
import { AppError } from '../utils/AppError.js'
import { assertValidObjectId } from '../utils/validation.js'
import { SLOT_CAPACITY } from './vivaSchedule.js'
import { listAllStudentProfiles } from './studentDirectoryService.js'

/**
 * Every slot release, newest first, with enough detail to pick one by name.
 *
 * `admin_config` has only ever been written until now, never read back, so this
 * is the first time a release is addressable after the call that created it.
 *
 * Slot counts come from the slots themselves rather than from the release
 * payload: re-releasing a date+hour that already exists keeps the original
 * batch (`$setOnInsert`), so the payload can claim slots that belong to an
 * earlier batch.
 */
// Scoped to the calling admin — each admin releases (and sees) their own
// batches only, via the changedBy already stamped on every admin_config doc.
export async function listBatches(adminUsername) {
  const releases = await AdminConfig.find({ type: 'slot_release', changedBy: adminUsername }).sort({
    changedAt: -1,
  })

  const counts = await Slot.aggregate([
    { $group: { _id: '$batchId', slotCount: { $sum: 1 }, bookedCount: { $sum: '$bookedCount' } } },
  ])
  const countsByBatch = new Map(counts.map((c) => [String(c._id), c]))

  return releases.map((release) => {
    const dates = (release.data?.days ?? []).map((day) => day.date).filter(Boolean).sort()
    const counted = countsByBatch.get(String(release._id)) ?? { slotCount: 0, bookedCount: 0 }

    return {
      batchId: release._id,
      releasedAt: release.changedAt,
      releasedBy: release.changedBy,
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      slotCount: counted.slotCount,
      seatCount: counted.slotCount * SLOT_CAPACITY,
      seatsTaken: counted.bookedCount,
    }
  })
}

/**
 * Total slots and seats per calendar date, across every batch the admin has
 * released — the simple question "how much capacity exists on this day",
 * independent of which release action created it. `getCoverage` deliberately
 * stays scoped to one batch (rule 13); this is the day-level rollup on top.
 */
// Scoped to the calling admin via the same adminUsername match every other
// coverage/slot read uses — never another admin's slots.
export async function getDailyCoverage(adminUsername) {
  const rows = await Slot.aggregate([
    { $match: { adminUsername } },
    { $group: { _id: '$date', slotCount: { $sum: 1 }, bookedCount: { $sum: '$bookedCount' } } },
    { $sort: { _id: 1 } },
  ])

  return rows.map((row) => ({
    date: row._id,
    slotCount: row.slotCount,
    seatCount: row.slotCount * SLOT_CAPACITY,
    bookedCount: row.bookedCount,
    seatsFree: row.slotCount * SLOT_CAPACITY - row.bookedCount,
  }))
}

/**
 * Who holds no booking in one release, and who does.
 *
 * A single pass over every student in the directory splits them into
 * `unbooked` and `bookedStudents` by whether they hold a booking in this
 * batch. One sheet read and one Mongo query, so the cost is flat regardless
 * of cohort size.
 *
 * The two id spaces come from different sheets — a booking's `studentUsername`
 * is a `Credentials` row, while a profile keys on `Students` — so any booked id
 * with no directory row is reported in `unknownBooked` rather than silently
 * dropped. A non-empty list there means the two tabs have drifted apart, and
 * the unbooked count below it cannot be trusted until they are reconciled.
 */
// Scoped to the calling admin — a batch that exists but belongs to another
// admin reports the same 404 as one that doesn't exist at all, since
// listBatches never surfaces another admin's batchId to begin with.
export async function getCoverage(batchId, adminUsername) {
  assertValidObjectId(batchId, 'batch')

  const release = await AdminConfig.findOne({ _id: batchId, type: 'slot_release', changedBy: adminUsername })

  if (!release) {
    throw new AppError('Release not found.', 404, 'NOT_FOUND')
  }

  const [slots, bookings, profiles] = await Promise.all([
    Slot.find({ batchId }, 'bookedCount'),
    Booking.find({ batchId }, 'studentUsername'),
    listAllStudentProfiles(),
  ])

  const booked = new Set(bookings.map((b) => b.studentUsername))

  const unbooked = []
  const bookedStudents = []
  for (const [userId, profile] of profiles) {
    const entry = { userId, name: profile.name, email: profile.email }
    if (booked.has(userId)) {
      bookedStudents.push(entry)
    } else {
      unbooked.push(entry)
    }
  }

  const unknownBooked = [...booked].filter((id) => !profiles.has(id))

  return {
    batchId: release._id,
    releasedAt: release.changedAt,
    firstDate: (release.data?.days ?? []).map((d) => d.date).sort()[0] ?? null,
    slotCount: slots.length,
    seatCount: slots.length * SLOT_CAPACITY,
    seatsTaken: bookings.length,
    studentCount: profiles.size,
    bookedCount: booked.size,
    unbookedCount: unbooked.length,
    unbooked,
    bookedStudents,
    unknownBooked,
  }
}
