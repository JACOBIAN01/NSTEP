// One-off remediation: a batch of students were marked Absent for an
// evaluation, then had that Sheet attendance cell cleared back to blank by
// hand — but clearing the Sheet cell alone does not free them to book again.
// Their original Booking document for that evaluation still holds the
// (studentUsername, evaluationId) unique-index key (see
// docs/data-model.md#bookings), since nothing about an attendance change
// touches Mongo. This script finds and frees exactly those stale bookings via
// bookingService.freeEvaluationBooking, which clears evaluationId back to
// null WITHOUT deleting the booking — the roster entry and recorded marks for
// that session are left exactly as they are (see docs/architecture.md,
// "Evaluation-gated makeup batches").
//
// Usage:
//   node scripts/freeStaleEvaluationBookings.js            (report only)
//   node scripts/freeStaleEvaluationBookings.js --apply    (also frees them)
//
// The names below are display names from the Students sheet, not login
// usernames — this script resolves each to its userId via the directory
// before touching anything. A name with no match, or more than one match, is
// reported and skipped, never guessed.
//
// Only a booking whose evaluationId is non-null AND whose Sheet attendance for
// that evaluationId is already blank is touched. A booking still carrying
// recorded attendance is left alone (skip — attendance not cleared): freeing
// it would be pointless, since the Sheet gate would still block a rebooking
// attempt regardless.
//
// Safe to run repeatedly: a booking already freed (evaluationId: null) no
// longer matches the query that finds candidates.
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const mongoose = (await import('mongoose')).default
const { Booking } = await import('../src/models/Booking.js')
const { listAllStudentProfiles } = await import('../src/services/studentDirectoryService.js')
const { getAttendanceMap } = await import('../src/services/evaluationGateService.js')
const { freeEvaluationBooking } = await import('../src/services/bookingService.js')

const APPLY = process.argv.includes('--apply')

// Display names as given for this batch, not login usernames.
const NAMES = [
  'aaditya raj soni',
  'Aaryan Sahu',
  'Aayush Chaturvedi',
  'Abhishek varma',
  'Ansh Baheti',
  'ANURAG SINGH TOMAR',
  'ARUN KUMAR',
  'DEEPTANU BHUNIA',
  'Harsh Raj',
  'Jay Patil',
  'Jeevan B R',
  'Krrish Taneja',
  'Mehebub Alom',
  'Nitin Sahu',
  'Priyanshu verma',
  'R SAI PRANEETH SHARMA',
  'Raghav yadav',
  'Rohit Dahiya',
  'sahil manjhi',
  'Sahil Singh',
  'Sudip Kumar Prasad',
  'Vidhan Pandey',
  'Yash Kishor Mali',
]

function normalize(name) {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

// Resolves each display name to a directory userId. Reports, never guesses,
// when a name matches zero or more than one profile.
function resolveNames(names, profiles) {
  const byNormalizedName = new Map()
  for (const profile of profiles.values()) {
    const key = normalize(profile.name)
    if (!key) continue
    if (!byNormalizedName.has(key)) {
      byNormalizedName.set(key, [])
    }
    byNormalizedName.get(key).push(profile)
  }

  const resolved = []
  const unresolved = []

  for (const name of names) {
    const matches = byNormalizedName.get(normalize(name)) ?? []
    if (matches.length === 1) {
      resolved.push({ name, profile: matches[0] })
    } else {
      unresolved.push({ name, matchCount: matches.length })
    }
  }

  return { resolved, unresolved }
}

await mongoose.connect(process.env.MONGODB_URI)

try {
  const profiles = await listAllStudentProfiles()
  const { resolved, unresolved } = resolveNames(NAMES, profiles)

  if (unresolved.length > 0) {
    console.log(`\n${unresolved.length} name(s) could not be resolved to exactly one student:`)
    for (const { name, matchCount } of unresolved) {
      console.log(`  "${name}" — ${matchCount} match(es)`)
    }
  }

  console.log(`\nresolved ${resolved.length}/${NAMES.length} name(s). Checking each...\n`)

  const candidates = []
  const alreadyBlocked = []

  for (const { name, profile } of resolved) {
    const userId = profile.userId
    const attendance = await getAttendanceMap(userId)

    const bookings = await Booking.find(
      { studentUsername: userId, evaluationId: { $ne: null } },
      'evaluationId slotId',
    ).populate('slotId', 'date startHour startMinute adminUsername')

    for (const booking of bookings) {
      const row = {
        name,
        userId,
        evaluationId: booking.evaluationId,
        attendance: attendance[booking.evaluationId],
        bookingId: booking._id.toString(),
        slot: booking.slotId
          ? `${booking.slotId.date} ${String(booking.slotId.startHour).padStart(2, '0')}:${String(booking.slotId.startMinute ?? 0).padStart(2, '0')} (admin: ${booking.slotId.adminUsername})`
          : '(slot missing)',
        adminUsername: booking.slotId?.adminUsername ?? null,
      }

      if (attendance[booking.evaluationId] === null) {
        candidates.push(row)
      } else {
        alreadyBlocked.push(row)
      }
    }
  }

  console.log(`stale bookings found (attendance already cleared): ${candidates.length}`)
  for (const row of candidates) {
    console.log(
      `  [WOULD FREE] ${row.name} (${row.userId}) — ${row.evaluationId} — booking ${row.bookingId} — ${row.slot}`,
    )
  }

  if (alreadyBlocked.length > 0) {
    console.log(`\nbookings left alone — Sheet attendance not yet cleared: ${alreadyBlocked.length}`)
    for (const row of alreadyBlocked) {
      console.log(
        `  [SKIP] ${row.name} (${row.userId}) — ${row.evaluationId} — attendance still "${row.attendance}" — booking ${row.bookingId} — ${row.slot}`,
      )
    }
  }

  if (!APPLY) {
    console.log('\nDry run only — no changes made. Re-run with --apply to free the bookings listed above.')
  } else if (candidates.length === 0) {
    console.log('\nNothing to apply.')
  } else {
    console.log(`\nApplying: freeing ${candidates.length} booking(s)...`)
    let freed = 0
    let failed = 0

    for (const row of candidates) {
      try {
        await freeEvaluationBooking(row.bookingId, row.adminUsername)
        console.log(`  freed: ${row.name} (${row.userId}) — ${row.evaluationId} — booking ${row.bookingId}`)
        freed += 1
      } catch (err) {
        console.log(`  FAILED: ${row.name} (${row.userId}) — booking ${row.bookingId} — ${err.message}`)
        failed += 1
      }
    }

    console.log(`\nfreed: ${freed}, failed: ${failed}`)
  }
} finally {
  await mongoose.disconnect()
}
