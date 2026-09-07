// Backfills adminUsername/adminName onto any slot documents written before
// multi-admin support existed, then swaps the slot uniqueness index from
// (date, startHour, startMinute) to (adminUsername, date, startHour,
// startMinute) — the old index would otherwise let only one admin ever
// release a given date and time, which is exactly what multi-admin support
// requires two different admins to be able to do independently.
//
// Usage: node scripts/migrateSlotAdminOwnership.js <adminUsername> <adminName>
// The two arguments are only required if slots without an owner actually
// exist — if none do, the script skips straight to the index swap.
//
// Safe to run repeatedly: a missing index is reported, not an error, and a
// slot that already has an owner is left untouched.
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const mongoose = (await import('mongoose')).default
const { Slot } = await import('../src/models/Slot.js')

const SUPERSEDED_INDEX = 'date_1_startHour_1_startMinute_1'
const [adminUsername, adminName] = process.argv.slice(2)

await mongoose.connect(process.env.MONGODB_URI)

try {
  const unowned = await Slot.countDocuments({ adminUsername: { $exists: false } })
  console.log(`slots without an owner: ${unowned}`)

  if (unowned > 0) {
    if (!adminUsername || !adminName) {
      throw new Error(
        `${unowned} slot(s) have no adminUsername. Re-run as: ` +
          `node scripts/migrateSlotAdminOwnership.js <adminUsername> <adminName>`,
      )
    }

    const result = await Slot.updateMany(
      { adminUsername: { $exists: false } },
      { $set: { adminUsername, adminName } },
    )
    console.log(`backfilled ${result.modifiedCount} slot(s) to ${adminUsername} (${adminName})`)
  } else {
    console.log('nothing to backfill')
  }

  const existing = await Slot.collection.indexes()
  console.log('indexes before:', existing.map((i) => i.name).join(', '))

  if (existing.some((i) => i.name === SUPERSEDED_INDEX)) {
    await Slot.collection.dropIndex(SUPERSEDED_INDEX)
    console.log(`dropped ${SUPERSEDED_INDEX}`)
  } else {
    console.log(`${SUPERSEDED_INDEX} is already gone — nothing to drop`)
  }

  // Creates (adminUsername, date, startHour, startMinute) if it is not there yet.
  await Slot.syncIndexes()

  const after = await Slot.collection.indexes()
  console.log('indexes after: ', after.map((i) => i.name).join(', '))
} finally {
  await mongoose.disconnect()
}
