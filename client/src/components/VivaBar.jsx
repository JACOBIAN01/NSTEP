import { useEffect, useState } from 'react'
import { countdownStateFor, formatRemaining, tickIntervalFor } from '../lib/vivaCountdown'
import { formatShortDate } from '../lib/format'
import { useStudentBookings } from '../lib/studentBookings'

// After the window has elapsed there is nothing left to act on — a bar that
// always shows something stops being read — so `elapsed`/`unknown` render
// nothing. Everything upcoming gets a pill: a plain date+time far out,
// automatically replaced by the countdown as the phase advances.
const PILL = {
  scheduled: (state, booking) => ({
    text: `Viva ${formatShortDate(booking.slot.date)}, ${booking.viva.startLabel}`,
    tone: 'bg-surface-subtle text-ink-muted',
  }),
  soon: (state) => ({
    text: `Viva in ${formatRemaining(state.remainingMs)}`,
    tone: 'bg-warning-soft text-warning',
  }),
  open: () => ({ text: 'Viva window open', tone: 'bg-success-soft text-success' }),
}

// A student holds at most one booking per release, so several can be live at
// once across releases. Only the next one is worth a countdown.
function nextBooking(bookings, now) {
  return bookings
    .filter((b) => b.viva?.endsAt && Date.parse(b.viva.endsAt) > now)
    .sort((a, b) => Date.parse(a.viva.startsAt) - Date.parse(b.viva.startsAt))[0]
}

export function VivaBar() {
  const { bookings, clockOffsetMs } = useStudentBookings()
  const [clockReading, setClockReading] = useState(() => Date.now())

  // The offset is applied during render rather than folded into state, so a
  // late-arriving fetch corrects the display immediately, not at the next tick.
  const now = clockReading + clockOffsetMs
  const booking = nextBooking(bookings, now)
  const state = countdownStateFor(booking?.viva, now)
  const interval = tickIntervalFor(state)

  useEffect(() => {
    if (interval === null) {
      return undefined
    }

    const id = setInterval(() => setClockReading(Date.now()), interval)
    return () => clearInterval(id)
  }, [interval])

  const pill = PILL[state.phase]?.(state, booking)

  if (!pill) {
    return null
  }

  const meetLink = booking?.slot?.meetLink

  return (
    <span className="inline-flex items-center gap-2">
      {/* Deliberately not a live region: announcing a number that changes every
          second would talk over whatever the student is actually doing. */}
      <span
        className={`rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap ${pill.tone}`}
        title={booking ? `Your viva window is ${booking.viva.startLabel} - ${booking.viva.endLabel}` : undefined}
      >
        {pill.text}
      </span>
      {meetLink && state.phase === 'open' && (
        <a
          href={meetLink}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full bg-success-soft px-3 py-1 text-xs font-semibold whitespace-nowrap text-success transition duration-200 ease-smooth hover:bg-success-soft/70"
        >
          Join Meet
        </a>
      )}
      {meetLink && state.phase === 'soon' && (
        <span
          aria-disabled="true"
          title="Available once your window opens"
          className="rounded-full bg-surface-subtle px-3 py-1 text-xs font-semibold whitespace-nowrap text-ink-muted"
        >
          Join Meet
        </span>
      )}
    </span>
  )
}
