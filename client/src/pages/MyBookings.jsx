import { useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { Badge } from '../components/Badge'
import { EmptyState } from '../components/EmptyState'
import { LoadingState } from '../components/LoadingState'
import { formatSlotRange, formatBookedAt } from '../lib/format'
import { useStudentBookings } from '../lib/studentBookings'
import { countdownStateFor } from '../lib/vivaCountdown'

// This list doesn't tick like the app bar's countdown does — it reflects the
// window state as of whenever the page last rendered. VivaBar, always present
// in the nav, is the live surface; this only needs to be right at a glance.
function meetLinkPill(booking, now) {
  const meetLink = booking.slot?.meetLink

  if (!meetLink) {
    return null
  }

  const phase = countdownStateFor(booking.viva, now).phase

  if (phase === 'open') {
    return (
      <a
        href={meetLink}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-full bg-success-soft px-3 py-1 text-xs font-semibold whitespace-nowrap text-success transition duration-200 ease-smooth hover:bg-success-soft/70"
      >
        Join Meet
      </a>
    )
  }

  if (phase === 'soon') {
    return (
      <span
        aria-disabled="true"
        title="Available once your window opens"
        className="rounded-full bg-surface-subtle px-3 py-1 text-xs font-semibold whitespace-nowrap text-ink-muted"
      >
        Join Meet
      </span>
    )
  }

  return null
}

export function MyBookings() {
  // Shared with the app bar's viva countdown, so this page adds no second
  // request for the same data.
  const { bookings, clockOffsetMs, loading, error } = useStudentBookings()
  // A single reading taken once per mount, not a ticking clock — this list
  // only needs to be right as of whenever it last rendered (see the note on
  // meetLinkPill above).
  const [clockReading] = useState(() => Date.now())
  const now = clockReading + clockOffsetMs

  if (loading) {
    return <LoadingState label="Loading your bookings..." />
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageHeader title="My Bookings" description="Every slot you currently hold." />

      {error && (
        <p role="alert" className="mb-4 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {bookings.length === 0 ? (
        <EmptyState
          title="You haven't booked a slot yet"
          description="Open Book a Slot to choose from the currently released slots."
        />
      ) : (
        <Card padded={false} className="overflow-hidden">
          <ul className="divide-y divide-border">
            {bookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-4">
                <div>
                  <p className="font-medium text-ink">{formatSlotRange(b.slot)}</p>
                  {b.viva && (
                    <p className="mt-0.5 text-sm text-ink">
                      Your viva {b.viva.startLabel} - {b.viva.endLabel}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Booked {formatBookedAt(b.bookedAt)}
                    {b.slot?.adminName ? ` · ${b.slot.adminName}` : ''}
                  </p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  {meetLinkPill(b, now)}
                  <Badge tone="booked">Confirmed</Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  )
}
