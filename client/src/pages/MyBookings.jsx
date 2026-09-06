import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { Badge } from '../components/Badge'
import { EmptyState } from '../components/EmptyState'
import { LoadingState } from '../components/LoadingState'
import { VivaCountdown } from '../components/VivaCountdown'
import { formatSlotRange, formatBookedAt } from '../lib/format'

export function MyBookings() {
  const [bookings, setBookings] = useState([])
  // How far this browser's clock sits from the server's, measured once from the
  // response. Every countdown below is corrected by it.
  const [clockOffsetMs, setClockOffsetMs] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get('/bookings/me')
      .then((data) => {
        setBookings(data.bookings)
        if (data.now) {
          setClockOffsetMs(Date.parse(data.now) - Date.now())
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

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
                    <>
                      <p className="mt-0.5 text-sm text-ink">
                        Your viva {b.viva.startLabel} - {b.viva.endLabel}
                      </p>
                      <VivaCountdown viva={b.viva} clockOffsetMs={clockOffsetMs} />
                    </>
                  )}
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Booked {formatBookedAt(b.bookedAt)}
                  </p>
                </div>
                <Badge tone="booked" className="ml-auto">
                  Confirmed
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  )
}
