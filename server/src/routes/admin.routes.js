import { Router } from 'express'
import { AppError } from '../utils/AppError.js'
import { signToken } from '../auth/jwt.js'
import { setAuthCookie, clearAuthCookie } from '../auth/cookies.js'
import { authGuard } from '../middleware/authGuard.js'
import { adminGuard } from '../middleware/adminGuard.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { requireCredentials } from '../utils/validation.js'
import {
  createSlots,
  setSlotOpenState,
  listSlots,
  deleteSlot,
  getSlotRoster,
} from '../services/slotService.js'
import {
  listSessions,
  removeBooking,
  freeEvaluationBooking,
  hasBookingUnderAdmin,
} from '../services/bookingService.js'
import { getCoverage, getMentorHistory } from '../services/coverageService.js'
import { getMarksDistribution } from '../services/marksDistributionService.js'
import {
  getSeatTotals,
  setSeatTotal,
  currentSeatEvaluationId,
} from '../services/seatTotalService.js'
import { latestReleasedEvaluationId } from '../services/slotService.js'
import { assertNotLocked, recordFailure, clearFailures } from '../services/loginThrottle.js'
import { verifyAdminCredentials } from '../services/sheetsSyncService.js'
import { getStudentProfile, writeMarks } from '../services/studentDirectoryService.js'
import {
  getReleaseMap,
  setReleaseState,
  setReleaseStateForUsernames,
} from '../services/marksReleaseService.js'
import { getMeetLinkFor, setMeetLinkFor } from '../services/settingsService.js'
import { EVALUATIONS, ATTENDANCE, getEvaluation, isAttendance } from '../config/rubrics.js'
import { withRevivaLimits } from '../services/revivaService.js'

const router = Router()

router.get('/me', authGuard, adminGuard, (req, res) => {
  res.json({ role: req.user.role, username: req.user.username, name: req.user.name })
})

router.get(
  '/slots',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const slots = await listSlots(req.user.username)
    res.json({ slots })
  }),
)

router.post(
  '/slots/release',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { days, evaluationId } = req.body ?? {}
    const result = await createSlots({
      days,
      changedBy: req.user.username,
      adminUsername: req.user.username,
      adminName: req.user.name,
      evaluationId,
    })
    res.json({ success: true, ...result })
  }),
)

router.patch(
  '/slots/:id',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { isOpenByAdmin } = req.body ?? {}

    if (typeof isOpenByAdmin !== 'boolean') {
      throw new AppError('isOpenByAdmin must be a boolean.', 400, 'VALIDATION_ERROR')
    }

    const slot = await setSlotOpenState(req.params.id, isOpenByAdmin, req.user.username)
    res.json({ slot })
  }),
)

router.delete(
  '/slots/:id',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { removedBookings } = await deleteSlot(req.params.id, req.user.username)
    res.json({ success: true, removedBookings })
  }),
)

// Removes one student from a slot the slot itself survives — the narrower
// correction that DELETE /slots/:id was far too blunt for.
router.delete(
  '/bookings/:id',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const removed = await removeBooking(req.params.id, req.user.username)
    res.json({ success: true, ...removed })
  }),
)

// Frees a booking for rebooking without deleting it — the roster/history stays
// intact, only the per-evaluation uniqueness key is released. A deliberate,
// separate action from marking attendance (see backend.md rule 15).
router.patch(
  '/bookings/:id/free-evaluation',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const result = await freeEvaluationBooking(req.params.id, req.user.username)
    res.json({ success: true, ...result })
  }),
)

router.get(
  '/sessions',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    // The list colours each row by whether its session is running, so it needs
    // the server's clock — the browser's own may be minutes out.
    res.json({ now: new Date().toISOString(), sessions: await listSessions(req.user.username) })
  }),
)

// One evaluation's coverage across every admin: who still needs a slot, and
// whether enough seats remain for them. Deliberately not scoped to the caller
// (see backend.md rule 8's Coverage exception).
router.get(
  '/coverage',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    res.json(await getCoverage(req.query.evaluationId))
  }),
)

// Each mentor's complete record for one evaluation — slots released, students
// evaluated, present and absent. Cross-admin, like Coverage above.
router.get(
  '/coverage/mentors',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    res.json(await getMentorHistory(req.query.evaluationId))
  }),
)

// How marks are spread, as counts per 10-mark range. Like Coverage, any admin
// may view another mentor's spread, but only counts are returned — never a
// name or an individual mark (backend.md rule 8). Defaults to the caller.
router.get(
  '/marks-distribution',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { evaluationId, mentor, date } = req.query
    res.json(await getMarksDistribution(req.user.username, { evaluationId, mentor, date }))
  }),
)

router.get('/rubrics', authGuard, adminGuard, (req, res) => {
  res.json({ evaluations: EVALUATIONS })
})

// Scoped to req.user.username only, with no id in the route — an admin can
// read or write only their own link, never one supplied by the client.
router.get(
  '/settings/meet-link',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    res.json({ meetLink: await getMeetLinkFor(req.user.username) })
  }),
)

router.put(
  '/settings/meet-link',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { url } = req.body ?? {}
    const meetLink = await setMeetLinkFor(req.user.username, url)
    res.json({ meetLink })
  }),
)

// The promised seat total per evaluation. Shared across admins, like Coverage,
// because the promise is made to the whole cohort (backend.md rule 8).
router.get(
  '/settings/seat-totals',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    // The form opens on the evaluation students are already counting against,
    // or the latest release when no total is set yet.
    const currentEvaluationId =
      (await currentSeatEvaluationId()) ?? (await latestReleasedEvaluationId())
    res.json({ seatTotals: await getSeatTotals(), currentEvaluationId })
  }),
)

router.put(
  '/settings/seat-totals',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { evaluationId, totalSeats } = req.body ?? {}
    res.json(await setSeatTotal(evaluationId, totalSeats, req.user.username))
  }),
)

router.get(
  '/slots/:id/roster',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    res.json({
      now: new Date().toISOString(),
      ...(await getSlotRoster(req.params.id, req.user.username)),
    })
  }),
)

router.post(
  '/slots/:id/marks',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { evaluationId, marks } = req.body ?? {}

    // The roster is the authority on who may be marked here: it stops a request
    // writing marks for a student who is not actually in this slot.
    const { students } = await getSlotRoster(req.params.id, req.user.username)
    const inSlot = new Map(students.map((s) => [s.userId, s]))

    if (!Array.isArray(marks) || marks.length === 0) {
      throw new AppError('marks must be a non-empty array.', 400, 'VALIDATION_ERROR')
    }

    for (const entry of marks) {
      if (!inSlot.has(String(entry?.userId))) {
        throw new AppError(
          `"${entry?.userId}" is not booked into this slot.`,
          400,
          'VALIDATION_ERROR',
        )
      }

      // A booking freed for rebooking is marked on the student's new slot.
      // Re-saving this old roster must not overwrite that result.
      if (inSlot.get(String(entry.userId)).freedFor === evaluationId) {
        throw new AppError(
          `"${entry.userId}" was freed for rebooking. Mark them on their new slot.`,
          409,
          'FREED_FOR_REBOOKING',
        )
      }

      // Absent is the only value that changes what gets written, and the
      // service replaces an absent student's scores with zeros itself. An
      // omitted attendance means present, so an existing client still works.
      if (entry.attendance !== undefined && !isAttendance(entry.attendance)) {
        throw new AppError(
          `"${entry.userId}" has an unrecognised attendance value.`,
          400,
          'VALIDATION_ERROR',
        )
      }

      // A re-viva is marked on the same criteria, but its total is capped at
      // the full marks less the evaluation's deduction (out of 50 for Final).
      const reviva = inSlot.get(String(entry.userId)).reviva
      if (reviva?.evaluationId === evaluationId && entry.attendance !== ATTENDANCE.absent) {
        const total = getEvaluation(evaluationId).criteria.reduce(
          (sum, criterion) => sum + (Number(entry.scores?.[criterion.key]) || 0),
          0,
        )

        if (total > reviva.maxTotal) {
          throw new AppError(
            `"${entry.userId}" is a re-viva, marked out of ${reviva.maxTotal}. Their total is ${total}.`,
            400,
            'VALIDATION_ERROR',
          )
        }
      }
    }

    const result = await writeMarks(evaluationId, marks)
    res.json({ success: true, ...result })
  }),
)

// Bulk form of PATCH /students/:userId/marks-release, scoped to one slot's
// roster instead of one student. getSlotRoster is the same authority the
// marks-writing route above already leans on: it 404s a slot that isn't the
// caller's, so no separate ownership check is needed here.
router.patch(
  '/slots/:id/marks-release',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { evaluationId, released } = req.body ?? {}

    if (typeof released !== 'boolean') {
      throw new AppError('released must be a boolean.', 400, 'VALIDATION_ERROR')
    }

    const { students } = await getSlotRoster(req.params.id, req.user.username)
    // Only students with a directory row can ever have marks to release —
    // mirrors the roster card's own "marks cannot be recorded for them" guard.
    const usernames = students.filter((s) => s.inDirectory).map((s) => s.userId)

    await setReleaseStateForUsernames(usernames, evaluationId, released, req.user.username)

    res.json({
      success: true,
      slotId: req.params.id,
      evaluationId,
      released,
      count: usernames.length,
    })
  }),
)

router.get(
  '/students/:userId',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    // The directory itself is shared, admin-agnostic data (Students tab), so
    // the boundary is booking history: an admin may view a student's profile
    // only if that student has held a booking under them. 404 either way, so
    // a fishing request can't tell "wrong admin" from "no such student".
    if (!(await hasBookingUnderAdmin(req.params.userId, req.user.username))) {
      throw new AppError('Student record not found.', 404, 'NOT_FOUND')
    }

    const profile = await getStudentProfile(req.params.userId)

    if (!profile) {
      throw new AppError('Student record not found.', 404, 'NOT_FOUND')
    }

    // Unlike /students/me, the admin sees the true marks regardless of hold
    // state — they need to know what's actually recorded to decide whether
    // to release it.
    const released = (await getReleaseMap([req.params.userId])).get(req.params.userId)

    res.json({ profile: { ...(await withRevivaLimits(profile)), released } })
  }),
)

// Same ownership shape as GET /admin/students/:userId just above: a student
// who has never booked under this admin reads as 404, identical to a user id
// that doesn't exist, so this can't be used to fish for another admin's
// students.
router.patch(
  '/students/:userId/marks-release',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    if (!(await hasBookingUnderAdmin(req.params.userId, req.user.username))) {
      throw new AppError('Student record not found.', 404, 'NOT_FOUND')
    }

    const { evaluationId, released } = req.body ?? {}

    if (typeof released !== 'boolean') {
      throw new AppError('released must be a boolean.', 400, 'VALIDATION_ERROR')
    }

    await setReleaseState(req.params.userId, evaluationId, released, req.user.username)

    res.json({ success: true, userId: req.params.userId, evaluationId, released })
  }),
)

router.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    const { username, password } = requireCredentials(req.body)

    // Verified against the Admin sheet tab, so an administrator can be added or
    // removed without a redeploy. There is deliberately no env-var fallback:
    // a second working password outside the sheet is the thing this replaced.
    // The admin path is separate from the student one, so throttling only one
    // would leave the other as the soft target.
    await assertNotLocked('admin', username)

    const admin = await verifyAdminCredentials(username, password)

    if (!admin) {
      await recordFailure('admin', username)
      throw new AppError('Invalid credentials.', 401, 'INVALID_CREDENTIALS')
    }

    await clearFailures('admin', username)

    // The display name rides in the JWT rather than being re-read from the
    // sheet or cached in Mongo — /admin/me is hit on every admin page load, so
    // a live sheet read there would repeat the exact quota risk throttling
    // exists to prevent. It goes stale only until the admin's next login,
    // same as how a student's name already works.
    const token = signToken({ role: 'admin', username: admin.username, name: admin.name })
    setAuthCookie(res, token)

    res.json({ success: true, role: 'admin', username: admin.username, name: admin.name })
  }),
)

router.post('/auth/logout', (req, res) => {
  clearAuthCookie(res)
  res.json({ success: true })
})

export default router
