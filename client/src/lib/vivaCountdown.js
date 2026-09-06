// A countdown is only worth showing when it can change what a student does.
// "In 3 days 4 hours" cannot, so nothing ticks until the window is this close.
export const LIVE_WINDOW_MS = 2 * 60 * 60 * 1000

/**
 * Which of the four states a viva window is in, relative to `now` (epoch ms).
 *
 * `open` deliberately means the student's *window* has opened, not that their
 * turn has begun: the windows are derived from booking order and real vivas
 * overrun, so the schedule cannot claim to know when an examiner actually
 * calls someone.
 */
export function countdownStateFor(viva, now) {
  const start = Date.parse(viva?.startsAt)
  const end = Date.parse(viva?.endsAt)

  if (Number.isNaN(start) || Number.isNaN(end)) {
    return { phase: 'unknown', remainingMs: 0 }
  }

  if (now >= end) {
    return { phase: 'elapsed', remainingMs: 0 }
  }

  if (now >= start) {
    return { phase: 'open', remainingMs: end - now }
  }

  const remainingMs = start - now

  return { phase: remainingMs > LIVE_WINDOW_MS ? 'scheduled' : 'soon', remainingMs }
}

// Inside this much, seconds start to matter — a student is deciding whether
// they have time to walk somewhere, not whether to plan their afternoon.
export const PRECISE_WINDOW_MS = 15 * 60 * 1000

/**
 * Coarse far out, precise close in — a number that changes every second for an
 * hour reads as noise, and the same number in the last quarter hour reads as
 * urgency.
 */
export function formatRemaining(remainingMs) {
  const seconds = Math.ceil(Math.max(remainingMs, 0) / 1000)

  if (seconds < 60) {
    return `${seconds}s`
  }

  const minutes = Math.floor(seconds / 60)

  if (seconds <= PRECISE_WINDOW_MS / 1000) {
    return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`
  }

  if (minutes < 60) {
    return `${minutes}m`
  }

  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

/**
 * How often the state needs recomputing, in ms — `null` where it can no longer
 * change, so a finished window stops holding a timer open.
 */
export function tickIntervalFor(state) {
  if (state.phase === 'elapsed' || state.phase === 'unknown') {
    return null
  }

  // Whenever seconds are on screen they have to tick, or they are just a stale
  // number that happens to have two parts.
  if (state.phase === 'soon' && state.remainingMs <= PRECISE_WINDOW_MS) {
    return 1_000
  }

  // Fast enough that a displayed minute is never meaningfully stale, slow
  // enough that a page left open all day is not re-rendering every second.
  return state.phase === 'scheduled' ? 60_000 : 15_000
}
