import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { Badge } from '../components/Badge'
import { EmptyState } from '../components/EmptyState'
import { LoadingState } from '../components/LoadingState'
import { Alert } from '../components/Alert'
import { MeetLinkPill } from '../components/MeetLinkPill'
import { formatSlotRange, formatBookedAt } from '../lib/format'
import { useStudentBookings } from '../lib/studentBookings'
import { countdownStateFor, formatRemaining, tickIntervalFor } from '../lib/vivaCountdown'
import { useTicker } from '../lib/useTicker'

// Mirrors VivaBar's phase tones exactly, so the same phase always reads as
// the same color everywhere in the app.
const VIVA_TONE = {
  scheduled: { bg: 'bg-surface-subtle', text: 'text-ink-muted' },
  soon: { bg: 'bg-warning-soft', text: 'text-warning' },
  open: { bg: 'bg-success-soft', text: 'text-success' },
  elapsed: { bg: 'bg-surface-subtle', text: 'text-ink-muted' },
  unknown: { bg: 'bg-surface-subtle', text: 'text-ink-muted' },
}

// Text always carries the meaning; tone only reinforces it (ui-ux rule 15).
const VIVA_STATUS_TEXT = {
  scheduled: () => 'Scheduled',
  soon: (state) => `Starts in ${formatRemaining(state.remainingMs)}`,
  open: () => 'Window open now',
  elapsed: () => 'Completed',
}

function vivaDurationMinutes(viva) {
  const ms = Date.parse(viva.endsAt) - Date.parse(viva.startsAt)
  return Number.isFinite(ms) ? Math.round(ms / 60_000) : null
}

export function MyBookings() {
  // Shared with the app bar's viva countdown, so this page adds no second
  // request for the same data.
  const { bookings, clockOffsetMs, loading, error } = useStudentBookings()

  // Live, like VivaBar's countdown — the highlighted viva window below should
  // count down and flip state on its own, not just reflect page-load time.
  // The interval is the soonest any single booking's status needs rechecking.
  const { now } = useTicker((reading) => {
    const current = reading + clockOffsetMs
    const intervalMs = bookings.reduce((min, b) => {
      if (!b.viva) return min
      const ms = tickIntervalFor(countdownStateFor(b.viva, current))
      if (ms == null) return min
      return min == null ? ms : Math.min(min, ms)
    }, null)
    return { now: current, intervalMs }
  })

  if (loading) {
    return <LoadingState label="Loading your bookings..." />
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageHeader title="My Bookings" description="Every slot you currently hold." />

      {error && <Alert className="mb-4">{error}</Alert>}

      {bookings.length === 0 ? (
        <EmptyState
          title="You haven't booked a slot yet"
          description="Open Book a Slot to choose from the currently released slots."
        />
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => {
            const state = b.viva ? countdownStateFor(b.viva, now) : null
            const tone = state ? VIVA_TONE[state.phase] : null
            const statusText = state ? VIVA_STATUS_TEXT[state.phase]?.(state) : null
            const durationMin = b.viva ? vivaDurationMinutes(b.viva) : null

            return (
              <Card key={b.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-ink">{formatSlotRange(b.slot)}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Booked {formatBookedAt(b.bookedAt)}
                      {b.slot?.adminName ? ` · ${b.slot.adminName}` : ''}
                    </p>
                  </div>
                  <Badge tone="booked">Confirmed</Badge>
                </div>

                {b.viva && (
                  <div
                    className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control px-4 py-3 ${tone.bg}`}
                  >
                    <div>
                      <p className="text-xs text-ink-muted">
                        Your viva window{durationMin != null ? ` · ${durationMin} min` : ''}
                      </p>
                      <p className={`text-title font-semibold ${tone.text}`}>
                        {b.viva.startLabel} – {b.viva.endLabel}
                      </p>
                      {statusText && (
                        <p className={`mt-0.5 text-xs font-medium ${tone.text}`}>{statusText}</p>
                      )}
                    </div>
                    <MeetLinkPill meetLink={b.slot?.meetLink} phase={state.phase} />
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}
    </main>
  )
}
