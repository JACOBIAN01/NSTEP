import { EvaluationSetting } from '../models/EvaluationSetting.js'
import { Slot } from '../models/Slot.js'
import { getEvaluation } from '../config/rubrics.js'
import { AppError } from '../utils/AppError.js'

// Generous for any real cohort; it only catches a mistyped extra digit.
export const MAX_TOTAL_SEATS = 10000

function assertEvaluation(evaluationId) {
  const evaluation = getEvaluation(evaluationId)

  if (!evaluation) {
    throw new AppError('Unknown evaluation.', 400, 'VALIDATION_ERROR')
  }

  return evaluation
}

// Every evaluation's promised seat total, keyed by evaluation id. An evaluation
// with no total set is simply absent.
export async function getSeatTotals() {
  const settings = await EvaluationSetting.find({}, 'evaluationId totalSeats').lean()

  return Object.fromEntries(settings.map((setting) => [setting.evaluationId, setting.totalSeats]))
}

export async function setSeatTotal(evaluationId, totalSeats, adminUsername) {
  assertEvaluation(evaluationId)

  if (!Number.isInteger(totalSeats) || totalSeats < 1 || totalSeats > MAX_TOTAL_SEATS) {
    throw new AppError(
      `Total seats must be a whole number from 1 to ${MAX_TOTAL_SEATS}.`,
      400,
      'VALIDATION_ERROR',
    )
  }

  await EvaluationSetting.updateOne(
    { evaluationId },
    { $set: { totalSeats, updatedBy: adminUsername, updatedAt: new Date() } },
    { upsert: true },
  )

  return { evaluationId, totalSeats }
}

// Pure arithmetic, kept apart from the queries so it can be tested directly.
export function seatsLeft(total, booked) {
  return Math.max(total - booked, 0)
}

/**
 * How many of an evaluation's promised seats are still unbooked, across every
 * admin's slots. Null until an admin sets a total, so nothing is shown to
 * students before there is a promise to count against.
 */
export async function seatsLeftFor(evaluationId) {
  const evaluation = getEvaluation(evaluationId)
  const setting =
    evaluation && (await EvaluationSetting.findOne({ evaluationId }, 'totalSeats').lean())

  if (!setting) {
    return null
  }

  const [row] = await Slot.aggregate([
    { $match: { evaluationId } },
    { $group: { _id: null, booked: { $sum: '$bookedCount' } } },
  ])
  const booked = row?.booked ?? 0

  return {
    evaluationId,
    label: evaluation.label,
    total: setting.totalSeats,
    booked,
    left: seatsLeft(setting.totalSeats, booked),
  }
}
