import { Router } from 'express'
import { AppError } from '../utils/AppError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { requireCredentials } from '../utils/validation.js'
import { verifyCredentials } from '../services/sheetsSyncService.js'
import { assertNotLocked, recordFailure, clearFailures } from '../services/loginThrottle.js'
import { listOpenSlots, pickSlotFields } from '../services/slotService.js'
import { currentSeatsLeft } from '../services/seatTotalService.js'
import { bookSlot, listMyBookingsWithViva } from '../services/bookingService.js'
import { instantFor } from '../services/vivaSchedule.js'
import { getStudentProfile, writeSubmissionLink } from '../services/studentDirectoryService.js'
import { getReleaseMap, filterReleasedEvaluations } from '../services/marksReleaseService.js'
import { getMeetLinksFor } from '../services/settingsService.js'
import { withRevivaLimits } from '../services/revivaService.js'
import { signToken } from '../auth/jwt.js'
import { setAuthCookie, clearAuthCookie } from '../auth/cookies.js'
import { authGuard } from '../middleware/authGuard.js'

const router = Router()

router.get(
  '/students/me',
  authGuard,
  asyncHandler(async (req, res) => {
    if (req.user.role !== 'student') {
      throw new AppError('Only students have a profile.', 403, 'FORBIDDEN')
    }

    // The id comes from the verified token, never from the request, so there is
    // no parameter a student could change to read someone else's marks.
    const profile = await getStudentProfile(req.user.username)

    if (!profile) {
      throw new AppError('Student record not found.', 404, 'NOT_FOUND')
    }

    // Marks are held by default (Phase 137) — an unreleased evaluation reads
    // identically to one that was never entered, so no new UI state is needed.
    const releaseState = (await getReleaseMap([req.user.username])).get(req.user.username)
    profile.evaluations = filterReleasedEvaluations(profile.evaluations, releaseState)

    res.json({ profile: await withRevivaLimits(profile) })
  }),
)

router.patch(
  '/students/me/submission',
  authGuard,
  asyncHandler(async (req, res) => {
    if (req.user.role !== 'student') {
      throw new AppError('Only students can submit a presentation link.', 403, 'FORBIDDEN')
    }

    const { evaluationId, url } = req.body ?? {}

    if (typeof evaluationId !== 'string' || evaluationId.length === 0 || typeof url !== 'string') {
      throw new AppError('evaluationId and url are required.', 400, 'VALIDATION_ERROR')
    }

    // The identity comes from the verified token, never the request body, so
    // a student can only ever write their own directory row.
    const result = await writeSubmissionLink(req.user.username, evaluationId, url)

    res.json(result)
  }),
)

router.get('/auth/me', authGuard, (req, res) => {
  res.json({ role: req.user.role, username: req.user.username })
})

router.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    const { username, password } = requireCredentials(req.body)

    // Before the credential check, so a locked account costs no Sheets read —
    // every attempt reads the credentials sheet live, and an unthrottled run
    // would exhaust the quota and take everyone else's login down with it.
    await assertNotLocked('student', username)

    const student = await verifyCredentials(username, password)

    if (!student) {
      await recordFailure('student', username)
      throw new AppError('Invalid credentials.', 401, 'INVALID_CREDENTIALS')
    }

    await clearFailures('student', username)

    const token = signToken({ role: 'student', username: student.username })
    setAuthCookie(res, token)

    res.json({ success: true, role: 'student', studentName: student.studentName })
  }),
)

router.post('/auth/logout', (req, res) => {
  clearAuthCookie(res)
  res.json({ success: true })
})

router.get(
  '/slots',
  authGuard,
  asyncHandler(async (req, res) => {
    const slots = await listOpenSlots(req.user.username)
    // The cohort-wide count against the promised total, polled with the list.
    const seats = await currentSeatsLeft()
    res.json({ slots, seats })
  }),
)

router.post(
  '/bookings',
  authGuard,
  asyncHandler(async (req, res) => {
    if (req.user.role !== 'student') {
      throw new AppError('Only students can book slots.', 403, 'FORBIDDEN')
    }

    const { slotId } = req.body ?? {}

    if (typeof slotId !== 'string' || slotId.length === 0) {
      throw new AppError('slotId is required.', 400, 'VALIDATION_ERROR')
    }

    const booking = await bookSlot(slotId, req.user.username)

    res.status(201).json({
      success: true,
      booking: { id: booking._id, slotId: booking.slotId, bookedAt: booking.bookedAt },
    })
  }),
)

router.get(
  '/bookings/me',
  authGuard,
  asyncHandler(async (req, res) => {
    const bookings = await listMyBookingsWithViva(req.user.username)
    // One batched lookup for the whole page — a student can hold bookings
    // under several admins, each with their own link.
    const meetLinks = await getMeetLinksFor(
      bookings.filter((b) => b.booking.slotId).map((b) => b.booking.slotId.adminUsername),
    )

    res.json({
      // The client counts down to a viva window, so it needs a clock it can
      // trust: it holds the offset between this and its own Date.now(), and a
      // browser whose clock is minutes off still shows the right remaining time.
      now: new Date().toISOString(),
      bookings: bookings.map(({ booking: b, viva }) => ({
        id: b._id,
        bookedAt: b.bookedAt,
        slot: b.slotId
          ? {
              ...pickSlotFields(b.slotId),
              adminName: b.slotId.adminName,
              // Live only during this booking's own window — VivaBar and My
              // Bookings gate it client-side on the same countdown phase they
              // already compute; showing it a few minutes early isn't a
              // security boundary, so no server-side gating is needed here.
              meetLink: meetLinks.get(b.slotId.adminUsername) || null,
            }
          : null,
        viva: viva && {
          position: viva.position,
          startLabel: viva.startLabel,
          endLabel: viva.endLabel,
          startsAt: instantFor(b.slotId.date, viva.startMinutes),
          endsAt: instantFor(b.slotId.date, viva.endMinutes),
        },
      })),
    })
  }),
)

export default router
