// Drops the superseded (date, startHour) unique index on `slots`.
//
// Slot documents themselves need no migration: `startMinute` defaults to 0,
// which is exactly what every slot written before quarter-hour start times
// already meant. The index is the part that does not update itself — left in
// place it would reject a 10:15 slot on a date that already has 10:00, which is
// the whole point of the change.
//
// Safe to run repeatedly: a missing index is reported, not an error.
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const mongoose = (await import('mongoose')).default
const { Slot } = await import('../src/models/Slot.js')

const SUPERSEDED_INDEX = 'date_1_startHour_1'

await mongoose.connect(process.env.MONGODB_URI)

try {
  const existing = await Slot.collection.indexes()
  console.log('indexes before:', existing.map((i) => i.name).join(', '))

  if (existing.some((i) => i.name === SUPERSEDED_INDEX)) {
    await Slot.collection.dropIndex(SUPERSEDED_INDEX)
    console.log(`dropped ${SUPERSEDED_INDEX}`)
  } else {
    console.log(`${SUPERSEDED_INDEX} is already gone — nothing to drop`)
  }

  // Creates (date, startHour, startMinute) if it is not there yet.
  await Slot.syncIndexes()

  const after = await Slot.collection.indexes()
  console.log('indexes after: ', after.map((i) => i.name).join(', '))
} finally {
  await mongoose.disconnect()
}
