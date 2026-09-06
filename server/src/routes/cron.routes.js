import { Router } from 'express'
import { asyncHandler } from '../utils/asyncHandler.js'
import { AppError } from '../utils/AppError.js'
import { secureCompare } from '../utils/secureCompare.js'
import { retryFailedSyncs } from '../services/sheetsSyncService.js'

const router = Router()

router.get(
  '/retry-sync',
  asyncHandler(async (req, res) => {
    const [scheme, token] = (req.headers.authorization ?? '').split(' ')

    if (scheme !== 'Bearer' || !secureCompare(token, process.env.CRON_SECRET)) {
      throw new AppError('Unauthorized.', 401, 'UNAUTHENTICATED')
    }

    const result = await retryFailedSyncs()
    res.json({ success: true, ...result })
  }),
)

export default router
