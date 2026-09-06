import crypto from 'node:crypto'

// Hashing both sides to a fixed length first lets us use timingSafeEqual (which
// requires equal-length buffers) without leaking anything about the actual
// input lengths, and avoids a plain !== comparison's early-exit timing signal.
export function secureCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false
  }

  const hashA = crypto.createHash('sha256').update(a).digest()
  const hashB = crypto.createHash('sha256').update(b).digest()

  return crypto.timingSafeEqual(hashA, hashB)
}
