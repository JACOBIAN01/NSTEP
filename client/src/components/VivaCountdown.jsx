import { useEffect, useState } from 'react'
import { countdownStateFor, formatRemaining, tickIntervalFor } from '../lib/vivaCountdown'

const MESSAGE = {
  soon: (state) => ({ text: `Starts in ${formatRemaining(state.remainingMs)}`, tone: 'text-ink' }),
  open: () => ({ text: 'Your window is open — stay available.', tone: 'text-success' }),
  elapsed: () => ({ text: 'Window elapsed', tone: 'text-ink-muted' }),
}

/**
 * The live countdown to a student's viva window.
 *
 * `clockOffsetMs` is the difference between the server's clock and this
 * browser's, so a machine whose clock is wrong still counts down correctly.
 * It is applied during render rather than folded into state, so a late-arriving
 * offset corrects the display immediately instead of at the next tick.
 */
export function VivaCountdown({ viva, clockOffsetMs = 0 }) {
  const [clockReading, setClockReading] = useState(() => Date.now())

  const state = countdownStateFor(viva, clockReading + clockOffsetMs)
  const interval = tickIntervalFor(state)

  useEffect(() => {
    if (interval === null) {
      return undefined
    }

    const id = setInterval(() => setClockReading(Date.now()), interval)
    return () => clearInterval(id)
  }, [interval])

  const message = MESSAGE[state.phase]?.(state)

  if (!message) {
    // `scheduled` and `unknown`: the absolute window shown beside this already
    // answers the question, and a days-long countdown would only add noise.
    return null
  }

  // Deliberately not a live region: announcing a number that changes every
  // second would bury the durable information, which is the window time itself.
  return <p className={`mt-0.5 text-sm font-medium ${message.tone}`}>{message.text}</p>
}
