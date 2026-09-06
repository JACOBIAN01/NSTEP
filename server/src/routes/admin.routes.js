import { Router } from 'express'
import { AppError } from '../utils/AppError.js'
import { secureCompare } from '../utils/secureCompare.js'
import { signToken } from '../auth/jwt.js'
import { setAuthCookie, clearAuthCookie } from '../auth/cookies.js'
import { authGuard } from '../middleware/authGuard.js'
import { adminGuard } from '../middleware/adminGuard.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import {
  getSlotHourTemplate,
  setSlotHourTemplate,
  releaseNextWeekends,
  setSlotOpenState,
  listSlots,
} from '../services/slotService.js'
import { listAllBookings } from '../services/bookingService.js'

const router = Router()

router.get('/me', authGuard, adminGuard, (req, res) => {
  res.json({ role: req.user.role })
})

router.get(
  '/slot-template',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const hourBlocks = await getSlotHourTemplate()
    res.json({ hourBlocks })
  }),
)

router.put(
  '/slot-template',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { hourBlocks } = req.body ?? {}
    const saved = await setSlotHourTemplate(hourBlocks, req.user.role)
    res.json({ hourBlocks: saved })
  }),
)

router.get(
  '/slots',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const slots = await listSlots()
    res.json({ slots })
  }),
)

router.post(
  '/slots/release',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const count = Number.isInteger(req.body?.count) ? req.body.count : 4
    const weekNumbers = await releaseNextWeekends(count, req.user.role)
    res.json({ weekNumbers })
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

    const slot = await setSlotOpenState(req.params.id, isOpenByAdmin)
    res.json({ slot })
  }),
)

router.get(
  '/bookings',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const bookings = await listAllBookings()

    res.json({
      bookings: bookings.map((b) => ({
        id: b._id,
        studentUsername: b.studentUsername,
        bookedAt: b.bookedAt,
        slot: b.slotId
          ? { id: b.slotId._id, date: b.slotId.date, startHour: b.slotId.startHour, endHour: b.slotId.endHour }
          : null,
      })),
    })
  }),
)

router.post('/auth/login', (req, res) => {
  const { password } = req.body ?? {}

  if (typeof password !== 'string' || password.length === 0) {
    throw new AppError('Password is required.', 400, 'VALIDATION_ERROR')
  }

  if (!secureCompare(password, process.env.ADMIN_PASSWORD)) {
    throw new AppError('Invalid credentials.', 401, 'INVALID_CREDENTIALS')
  }

  const token = signToken({ role: 'admin' })
  setAuthCookie(res, token)

  res.json({ success: true, role: 'admin' })
})

router.post('/auth/logout', (req, res) => {
  clearAuthCookie(res)
  res.json({ success: true })
})

export default router
