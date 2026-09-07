import mongoose from 'mongoose'
import { AppError } from './AppError.js'

// Shared by every multi-document write that must commit atomically: bookSlot
// and removeBooking (bookingService.js), createSlots and deleteSlot
// (slotService.js). session.withTransaction() retries a write-conflicted
// transaction for up to two minutes by default — under real contention that
// turns a losing request into a multi-minute hang instead of a fast, clear
// rejection. Bounding it here makes contention fail fast with a typed,
// retryable error instead.
export async function runTransaction(fn, { timeoutMS, contentionMessage, contentionCode }) {
  const session = await mongoose.startSession()

  try {
    let result

    await session.withTransaction(
      async () => {
        result = await fn(session)
      },
      { timeoutMS },
    )

    return result
  } catch (err) {
    if (err.name === 'MongoOperationTimeoutError') {
      throw new AppError(contentionMessage, 503, contentionCode)
    }
    throw err
  } finally {
    await session.endSession()
  }
}
