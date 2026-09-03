import { AdminConfig } from '../models/AdminConfig.js'
import { AppError } from '../utils/AppError.js'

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

function validateHourBlocks(hourBlocks) {
  if (!Array.isArray(hourBlocks) || hourBlocks.length === 0) {
    throw new AppError('hourBlocks must be a non-empty array.', 400, 'VALIDATION_ERROR')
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
