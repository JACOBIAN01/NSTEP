import mongoose from 'mongoose'
import { AdminConfig } from '../models/AdminConfig.js'
import { Slot } from '../models/Slot.js'
import { AppError } from '../utils/AppError.js'

function toSlotDTO(slot) {
  return {
    id: slot._id,
    date: slot.date,
    startHour: slot.startHour,
    endHour: slot.endHour,
    isOpenByAdmin: slot.isOpenByAdmin,
    bookedCount: slot.bookedCount,
  }
}

// First bookable Saturday on/after 12 Sept 2025 (business rule 3) — weekNumber 1's Saturday.
const ANCHOR_SATURDAY = '2025-09-13'

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function weekendDatesFor(weekNumber) {
  const saturday = addDays(ANCHOR_SATURDAY, (weekNumber - 1) * 7)
  const sunday = addDays(saturday, 1)
  return [saturday, sunday]
}

export async function getSlotHourTemplate() {
  const latest = await AdminConfig.findOne({ type: 'slot_hour_template' }).sort({ changedAt: -1 })
  return latest ? latest.data : []
}

export async function setSlotHourTemplate(hourBlocks, changedBy) {
  validateHourBlocks(hourBlocks)

  const sorted = [...hourBlocks].sort((a, b) => a.startHour - b.startHour)

  const config = await AdminConfig.create({
    type: 'slot_hour_template',
    data: sorted,
    changedBy,
  })

  return config.data
}

export async function releaseNextWeekends(count, changedBy) {
  const hourBlocks = await getSlotHourTemplate()

  if (hourBlocks.length === 0) {
    throw new AppError('Set the slot-hour template before releasing weekends.', 400, 'TEMPLATE_NOT_SET')
  }

  const releases = await AdminConfig.find({ type: 'weekend_release' })
  const releasedWeekNumbers = releases.flatMap((r) => r.data?.weekNumbers ?? [])
  const maxReleased = releasedWeekNumbers.length > 0 ? Math.max(...releasedWeekNumbers) : 0

  const weekNumbersToRelease = Array.from({ length: count }, (_, i) => maxReleased + i + 1)

  for (const weekNumber of weekNumbersToRelease) {
    const [saturday, sunday] = weekendDatesFor(weekNumber)

    for (const date of [saturday, sunday]) {
      for (const { startHour, endHour } of hourBlocks) {
        await Slot.findOneAndUpdate(
          { date, startHour },
          { $setOnInsert: { endHour, weekNumber }, $set: { isOpenByAdmin: true } },
          { upsert: true },
        )
      }
    }
  }

  await AdminConfig.create({
    type: 'weekend_release',
    data: { weekNumbers: weekNumbersToRelease },
    changedBy,
  })

  return weekNumbersToRelease
}

export async function listSlots() {
  const slots = await Slot.find().sort({ date: 1, startHour: 1 })
  return slots.map(toSlotDTO)
}

export async function listOpenSlots() {
  const slots = await Slot.find({ isOpenByAdmin: true }).sort({ date: 1, startHour: 1 })

  const byDate = new Map()

  for (const slot of slots) {
    if (!byDate.has(slot.date)) {
      byDate.set(slot.date, [])
    }

    byDate.get(slot.date).push({
      id: slot._id,
      startHour: slot.startHour,
      endHour: slot.endHour,
      bookedCount: slot.bookedCount,
    })
  }

  return Array.from(byDate, ([date, slots]) => ({ date, slots }))
}

export async function setSlotOpenState(slotId, isOpenByAdmin) {
  if (!mongoose.isValidObjectId(slotId)) {
    throw new AppError('Invalid slot id.', 400, 'VALIDATION_ERROR')
  }

  const slot = await Slot.findByIdAndUpdate(slotId, { isOpenByAdmin }, { new: true })

  if (!slot) {
    throw new AppError('Slot not found.', 404, 'NOT_FOUND')
  }

  return toSlotDTO(slot)
}

function validateHourBlocks(hourBlocks) {
  // An empty array is valid — it means "no hours configured yet" (or cleared back to
  // that state). releaseNextWeekends separately rejects releasing with an empty template.
  if (!Array.isArray(hourBlocks)) {
    throw new AppError('hourBlocks must be an array.', 400, 'VALIDATION_ERROR')
  }

  const seenStartHours = new Set()

  for (const block of hourBlocks) {
    const { startHour, endHour } = block ?? {}

    // Capped at 22 so endHour (startHour + 1) never exceeds the Slot model's max of 23.
    if (
      !Number.isInteger(startHour) ||
      !Number.isInteger(endHour) ||
      startHour < 0 ||
      startHour > 22 ||
      endHour !== startHour + 1
    ) {
      throw new AppError(
        'Each hour block must have an integer startHour (0-22) and endHour = startHour + 1.',
        400,
        'VALIDATION_ERROR',
      )
    }

    if (seenStartHours.has(startHour)) {
      throw new AppError(`Duplicate hour block for startHour ${startHour}.`, 400, 'VALIDATION_ERROR')
    }

    seenStartHours.add(startHour)
  }
}
