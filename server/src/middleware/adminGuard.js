import { AppError } from '../utils/AppError.js'

export function adminGuard(req, res, next) {
  if (req.user?.role !== 'admin') {
    return next(new AppError('Admin access required.', 403, 'FORBIDDEN'))
  }
  next()
}
