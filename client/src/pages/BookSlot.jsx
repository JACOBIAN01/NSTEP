import { useMemo, useState } from 'react'
import { api } from '../lib/api'
import { useStudentSlots } from '../lib/studentSlots'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { LoadingState } from '../components/LoadingState'
import { Alert } from '../components/Alert'
import { formatDate, formatSlotTimes, formatOccupancy } from '../lib/format'

const ALL_DATES = 'all'

function statusFor(slot) {
  switch (slot.status) {
    case 'bookedByMe':
      return { label: 'Booked', tone: 'booked' }
    case 'blockedByOtherBooking':
      return { label: 'Unavailable', tone: 'closed' }
    case 'alreadyEvaluated':
      return { label: 'Already Evaluated', tone: 'closed' }
    case 'closed':
      return { label: 'Closed', tone: 'closed' }
    case 'full':
      return { label: 'Full', tone: 'full' }
    default:
      return { label: 'Open', tone: 'open' }
  }
}

export function BookSlot() {
  const {
    dateGroups,
    loading,
    error: slotsError,
    newSlotCount,
    showNewSlots,
    refetch,
  } = useStudentSlots()
  const [dateFilter, setDateFilter] = useState(ALL_DATES)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [bookingSlotId, setBookingSlotId] = useState(null)

  async function handleBook(slot) {
    setBookingSlotId(slot.id)
    setError('')
    setMessage('')
    try {
      await api.post('/bookings', { slotId: slot.id })
      setMessage(`Booked ${formatSlotTimes(slot)}.`)
      await refetch()
    } catch (err) {
      setError(err.message)
    } finally {
      setBookingSlotId(null)
    }
  }

  const dates = useMemo(() => dateGroups.map((group) => group.date), [dateGroups])
  const filtering = dateFilter !== ALL_DATES
  const visibleGroups = filtering
    ? dateGroups.filter((group) => group.date === dateFilter)
    : dateGroups

  if (loading) {
    return <LoadingState label="Loading slots..." />
  }

  // Answers "have I already booked in this release?" without the student having
  // to scan every row for it (ui-ux rule 13). Derived from every slot, not just
  // the filtered view, since booking status doesn't depend on the date filter.
  const hasBooking = dateGroups.some((group) => group.slots.some((s) => s.status === 'bookedByMe'))

  const visibleSlotCount = visibleGroups.reduce((sum, group) => sum + group.slots.length, 0)
  const totalSlotCount = dateGroups.reduce((sum, group) => sum + group.slots.length, 0)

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

      {slotsError && <Alert className="mb-4">{slotsError}</Alert>}

      {newSlotCount > 0 && (
        <Alert tone="success" className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span>
            {newSlotCount} new {newSlotCount === 1 ? 'slot has' : 'slots have'} been released.
          </span>
          <Button size="sm" variant="secondary" onClick={showNewSlots}>
            Refresh
          </Button>
        </Alert>
      )}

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
        <>
          {dates.length > 1 && (
            <Card className="mb-6">
              <div className="flex flex-wrap items-end gap-4">
                <div>
                  <label htmlFor="slot-date" className="mb-1.5 block text-sm font-medium text-ink">
                    Date
                  </label>
                  <select
                    id="slot-date"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className="rounded-control border border-border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none"
                  >
                    <option value={ALL_DATES}>All dates</option>
                    {dates.map((d) => (
                      <option key={d} value={d}>
                        {formatDate(d)}
                      </option>
                    ))}
                  </select>
                </div>

                {filtering && (
                  <Button variant="ghost" onClick={() => setDateFilter(ALL_DATES)}>
                    Clear
                  </Button>
                )}
              </div>

              {filtering && (
                <p role="status" className="mt-3 text-sm text-ink-muted">
                  Showing {visibleSlotCount} of {totalSlotCount} slots.
                </p>
              )}
            </Card>
          )}

          {visibleGroups.length === 0 ? (
            <EmptyState
              title="No slots match that date"
              description="Choose a different date, or clear the filter to see every open slot."
            />
          ) : (
            <div className="max-h-128 space-y-8 overflow-y-auto p-1 pr-2">
              {visibleGroups.map((group) => (
                <section key={group.date}>
                  <h2 className="sticky top-0 z-10 mb-2 bg-canvas px-1 py-1 text-sm font-semibold text-ink-muted">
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
                            <span className="font-medium text-ink">{formatSlotTimes(slot)}</span>
                            <span className="text-xs text-ink-muted">{slot.adminName}</span>

                            <Badge tone={status.tone}>{status.label}</Badge>

                            <span className="ml-auto text-sm text-ink-muted">
                              {formatOccupancy(slot.bookedCount)} booked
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
        </>
      )}
    </main>
  )
}
