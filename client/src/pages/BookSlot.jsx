import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { LoadingState } from '../components/LoadingState'
import { Alert } from '../components/Alert'
import { formatDate, formatSlotTimes, SLOT_CAPACITY } from '../lib/format'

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
    // No stale-response guard here, unlike a keyed-fetch page: loadSlots is
    // also called from handleBook after every booking, and unlike a userId
    // changing mid-flight, "the page unmounted" landing a moment late is a
    // harmless no-op update, not a wrong-data race to guard against.
    loadSlots().finally(() => setLoading(false))
  }, [])

  async function handleBook(slot) {
    setBookingSlotId(slot.id)
    setError('')
    setMessage('')
    try {
      await api.post('/bookings', { slotId: slot.id })
      setMessage(`Booked ${formatSlotTimes(slot)}.`)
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
        <Alert tone="success" className="mb-4">
          {message}
        </Alert>
      )}
      {error && <Alert className="mb-4">{error}</Alert>}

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
                          {formatSlotTimes(slot)}
                        </span>
                        <span className="text-xs text-ink-muted">{slot.adminName}</span>

                        <Badge tone={status.tone}>{status.label}</Badge>

                        <span className="ml-auto text-sm text-ink-muted">
                          {slot.bookedCount}/{SLOT_CAPACITY} booked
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
