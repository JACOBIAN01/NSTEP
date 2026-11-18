import { Slot } from '../models/Slot.js'
import { Booking } from '../models/Booking.js'
import { SLOT_CAPACITY, seatsFor } from './vivaSchedule.js'
import { listAllCredentialProfiles } from './sheetsSyncService.js'

// seatsFor() as an aggregation expression: a slot filled under an earlier,
// higher cap counts all its seats, so free seats can never go negative.
const SEATS_IN_SLOT = { $max: [SLOT_CAPACITY, '$bookedCount'] }

/**
 * Total slots and seats per calendar date, summed across every admin — the
 * simple question "how much capacity exists on this day", independent of who
 * released it or which batch it belongs to.
 */
// Deliberately global, not admin-scoped — see backend.md rule 8's Coverage
// exception. Every other admin-scoped read in this codebase still filters by
// adminUsername; this is the one reporting view that intentionally doesn't.
export async function getGlobalDailyCoverage() {
  const rows = await Slot.aggregate([
    {
      $group: {
        _id: '$date',
        slotCount: { $sum: 1 },
        seatCount: { $sum: SEATS_IN_SLOT },
        bookedCount: { $sum: '$bookedCount' },
      },
    },
    { $sort: { _id: 1 } },
  ])

  return rows.map((row) => ({
    date: row._id,
    slotCount: row.slotCount,
    seatCount: row.seatCount,
    bookedCount: row.bookedCount,
    seatsFree: row.seatCount - row.bookedCount,
  }))
}

/**
 * Who holds no booking anywhere, and who does — across every admin's slots,
 * not just one release. A student counts as covered the moment they hold a
 * single booking with any admin, ever, since the question this answers is
 * institution-wide ("has every student got a slot with *someone*"), not
 * per-admin.
 *
 * A single pass over every student in the directory splits them into
 * `unbooked` and `bookedStudents`. One sheet read and one Mongo query, so the
 * cost is flat regardless of cohort size.
 *
 * The directory here is `Credentials`, not `Students` — a booking's
 * `studentUsername` is a `Credentials` row, and `Credentials` is the narrower,
 * more current answer to "who can actually log in and book right now" (a
 * student can be added to `Students` before `generateCredentials.js` has been
 * (re-)run over them). Both sides of the comparison therefore come from the
 * same tab, so any booked id with no matching row would mean a row was
 * removed from `Credentials` after that student booked — reported in
 * `unknownBooked` rather than silently dropped, though it should normally be
 * empty.
 *
 * `byAdmin` is the per-admin breakdown underneath the totals — sourced
 * straight from Slot (adminName is stamped on every slot at release, so no
 * extra Sheets read is needed) rather than from a separate admin listing,
 * since none exists.
 */
// Deliberately global — see the same Coverage exception noted above.
export async function getGlobalCoverage() {
  const [slots, bookings, profiles, byAdminRows] = await Promise.all([
    Slot.find({}, 'bookedCount'),
    Booking.find({}, 'studentUsername'),
    listAllCredentialProfiles(),
    Slot.aggregate([
      {
        $group: {
          _id: '$adminUsername',
          adminName: { $first: '$adminName' },
          slotCount: { $sum: 1 },
          seatCount: { $sum: SEATS_IN_SLOT },
          bookedCount: { $sum: '$bookedCount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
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

  const byAdmin = byAdminRows.map((row) => ({
    adminUsername: row._id,
    adminName: row.adminName,
    slotCount: row.slotCount,
    seatCount: row.seatCount,
    bookedCount: row.bookedCount,
    seatsFree: row.seatCount - row.bookedCount,
  }))

  return {
    slotCount: slots.length,
    seatCount: slots.reduce((sum, slot) => sum + seatsFor(slot.bookedCount), 0),
    seatsTaken: bookings.length,
    studentCount: profiles.size,
    bookedCount: booked.size,
    unbookedCount: unbooked.length,
    unbooked,
    bookedStudents,
    unknownBooked,
    byAdmin,
  }
}
