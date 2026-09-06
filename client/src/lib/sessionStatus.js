// Extension included deliberately, unlike the rest of client/src: this module
// is executed directly by Node's test runner, whose ESM resolver does not guess
// extensions the way Vite's does.
import { countdownStateFor } from './vivaCountdown.js'

// Below this much time to the next boundary a colour is about to change, so it
// is worth watching closely; beyond it a minute is plenty.
export const NEAR_BOUNDARY_MS = 2 * 60 * 1000
export const FINE_TICK_MS = 5 * 1000
export const COARSE_TICK_MS = 60 * 1000

export const STATUS_LABELS = {
  ongoing: 'Ongoing',
  next: 'Next',
  scheduled: 'Scheduled',
  done: 'Done',
  unmarked: 'Marks pending',
}

// Statuses that can no longer change on their own. `unmarked` is terminal
// because marks move only through a submit, which refetches, never through a
// tick.
const TERMINAL = new Set(['done', 'unmarked', 'unknown'])

/**
 * Statuses for a list of timed items against `now` (epoch ms).
 *
 * An item is `{ id, startsAt, endsAt, marked }`, where `marked` is `true`,
 * `false`, or `null` when there is nothing markable. Pages adapt their own
 * domain objects into that shape, so this module carries no vocabulary from
 * either the session list or the roster.
 *
 * Instant parsing is delegated to `countdownStateFor` rather than repeated
 * here, so the inclusive-start / exclusive-end boundaries are defined once.
 * Its `scheduled` and `soon` collapse into one candidate state, since the
 * two-hour countdown window means nothing to an admin.
 *
 * Returns `nextBoundaryMs` — how long until any status could next change, or
 * `null` when none can.
 */
export function statusesFor(items, now) {
  const byId = new Map()
  const candidates = []
  let nextBoundaryMs = null

  function considerBoundary(iso) {
    const delta = Date.parse(iso) - now
    if (delta > 0 && (nextBoundaryMs === null || delta < nextBoundaryMs)) {
      nextBoundaryMs = delta
    }
  }

  for (const item of items) {
    const { phase } = countdownStateFor(item, now)

    if (phase === 'unknown') {
      byId.set(item.id, 'unknown')
      continue
    }

    considerBoundary(item.startsAt)
    considerBoundary(item.endsAt)

    if (phase === 'open') {
      byId.set(item.id, 'ongoing')
    } else if (phase === 'elapsed') {
      byId.set(item.id, item.marked === false ? 'unmarked' : 'done')
    } else {
      // Provisionally scheduled; exactly one of these is promoted below.
      byId.set(item.id, 'scheduled')
      candidates.push(item)
    }
  }

  if (candidates.length > 0) {
    // The id breaks a tie so the choice is total and stable across re-renders
    // even when two slots share a start minute — the same reasoning
    // assignVivaWindows uses to order bookings.
    const next = candidates.reduce((earliest, item) => {
      const byStart = Date.parse(item.startsAt) - Date.parse(earliest.startsAt)
      const wins = byStart !== 0 ? byStart < 0 : String(item.id) < String(earliest.id)
      return wins ? item : earliest
    })

    byId.set(next.id, 'next')
  }

  return { byId, nextBoundaryMs }
}

/**
 * How often to recompute, in ms — `null` where nothing can change, so a day
 * that is over stops re-rendering.
 */
export function statusTickIntervalFor({ nextBoundaryMs }) {
  if (nextBoundaryMs === null) {
    return null
  }

  return nextBoundaryMs <= NEAR_BOUNDARY_MS ? FINE_TICK_MS : COARSE_TICK_MS
}

export function isTerminal(status) {
  return TERMINAL.has(status)
}

/**
 * The `marked` value for one session in the admin list, for the evaluation
 * currently selected.
 *
 * `null` — nothing markable here — when no student in the session has a
 * directory row, because marks have nowhere to be written for them and the
 * session must not sit permanently in debt. A session whose markable students
 * all have marks is `true`; any gap is `false`.
 */
export function markedStateOfSession(session, evaluationId) {
  if (!evaluationId) {
    return null
  }

  const markable = session.students.filter((student) => student.inDirectory)

  return markable.length === 0 ? null : markable.every((student) => student.marked[evaluationId])
}
