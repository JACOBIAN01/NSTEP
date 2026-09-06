import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { LoadingState } from '../components/LoadingState'

function statusFor(slot) {
  switch (slot.status) {
    case 'bookedByMe':
      return { label: 'Booked', tone: 'booked' }
    case 'blockedByOtherBooking':
      return { label: 'Unavailable', tone: 'closed' }
    case 'full':
      return { label: 'Full', tone: 'full' }
    default:
      return { label: 'Open', tone: 'open' }
  }
}

// The date is a plain YYYY-MM-DD IST calendar date, so it is formatted in UTC
// to render exactly the day that was stored — never shifted by the viewer's
// own timezone.
function formatDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
}

function formatHour(hour) {
  const suffix = hour < 12 ? 'AM' : 'PM'
  const display = hour % 12 === 0 ? 12 : hour % 12
  return `${display}:00 ${suffix}`
}

export function BookSlot() {
  const [dateGroups, setDateGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [bookingSlotId, setBookingSlotId] = useState(null)

  async function loadSlots() {
    try {
      const data = await api.get('/slots')
      setDateGroups(data.slots)
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => {
    loadSlots().finally(() => setLoading(false))
  }, [])

  async function handleBook(slot) {
    setBookingSlotId(slot.id)
    setError('')
    setMessage('')
    try {
      await api.post('/bookings', { slotId: slot.id })
      setMessage(`Booked ${formatHour(slot.startHour)} - ${formatHour(slot.endHour)}.`)
      await loadSlots()
    } catch (err) {
      setError(err.message)
    } finally {
      setBookingSlotId(null)
    }
  }

  if (loading) {
    return <LoadingState label="Loading slots..." />
  }

  // Answers "have I already booked in this release?" without the student having
  // to scan every row for it (ui-ux rule 13).
  const hasBooking = dateGroups.some((group) => group.slots.some((s) => s.status === 'bookedByMe'))

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Book a Slot"
        description={
          hasBooking
            ? 'You already hold a booking in this release. Other slots stay unavailable until the next one.'
            : 'Choose any open one-hour slot. You can hold one booking per release.'
        }
      />

      {message && (
        <p role="status" className="mb-4 rounded-control bg-success-soft px-4 py-3 text-sm text-success">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {dateGroups.length === 0 ? (
        <EmptyState
          title="No slots are open yet"
          description="Check back once your administrator releases the next set of slots."
        />
      ) : (
        <div className="space-y-8">
          {dateGroups.map((group) => (
            <section key={group.date}>
              <h2 className="mb-2 px-1 text-sm font-semibold text-ink-muted">
                {formatDate(group.date)}
              </h2>

              <Card padded={false} className="overflow-hidden">
                <ul className="divide-y divide-border">
                  {group.slots.map((slot) => {
                    const status = statusFor(slot)
                    const isBooking = bookingSlotId === slot.id
                    const canBook = slot.status === 'open'

                    return (
                      <li
                        key={slot.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 transition duration-200 ease-smooth hover:bg-surface-subtle/60"
                      >
                        <span className="font-medium text-ink">
                          {formatHour(slot.startHour)} - {formatHour(slot.endHour)}
                        </span>

                        <Badge tone={status.tone}>{status.label}</Badge>

                        <span className="ml-auto text-sm text-ink-muted">
                          {slot.bookedCount}/5 booked
                        </span>

                        {canBook && (
                          <Button
                            size="sm"
                            loading={isBooking}
                            loadingLabel="Booking..."
                            onClick={() => handleBook(slot)}
                          >
                            Book
                          </Button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
    </main>
  )
}
