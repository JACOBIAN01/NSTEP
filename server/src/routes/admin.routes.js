import { Router } from 'express'
import { AppError } from '../utils/AppError.js'
import { secureCompare } from '../utils/secureCompare.js'
import { signToken } from '../auth/jwt.js'
import { setAuthCookie, clearAuthCookie } from '../auth/cookies.js'
import { authGuard } from '../middleware/authGuard.js'
import { adminGuard } from '../middleware/adminGuard.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { createSlots, setSlotOpenState, listSlots, deleteSlot } from '../services/slotService.js'
import { listAllBookings } from '../services/bookingService.js'

const router = Router()

router.get('/me', authGuard, adminGuard, (req, res) => {
  res.json({ role: req.user.role })
})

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
    const { days } = req.body ?? {}
    const result = await createSlots({ days, changedBy: req.user.role })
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

    const slot = await setSlotOpenState(req.params.id, isOpenByAdmin)
    res.json({ slot })
  }),
)

router.delete(
  '/slots/:id',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { removedBookings } = await deleteSlot(req.params.id, req.user.role)
    res.json({ success: true, removedBookings })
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
