import { useEffect, useState } from 'react'
import { api } from '../lib/api'

function statusFor(slot) {
  switch (slot.status) {
    case 'bookedByMe':
      return { label: 'Booked', className: 'text-[#174473]' }
    case 'blockedByOtherBooking':
      return { label: 'Unavailable', className: 'text-[#5B6B7A]' }
    case 'full':
      return { label: 'Full', className: 'text-amber-700' }
    default:
      return { label: 'Open', className: 'text-green-700' }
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
    loadSlots().finally(() => setLoading(false))
  }, [])

  async function handleBook(slot) {
    setBookingSlotId(slot.id)
    setError('')
    setMessage('')
    try {
      await api.post('/bookings', { slotId: slot.id })
      setMessage(`Slot booked: ${slot.startHour}:00 - ${slot.endHour}:00`)
      await loadSlots()
    } catch (err) {
      setError(err.message)
    } finally {
      setBookingSlotId(null)
    }
  }

  if (loading) {
    return <p className="p-6 text-[#5B6B7A]">Loading slots...</p>
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-4 text-xl font-semibold text-[#172B4D]">Book a Slot</h1>

      {message && <p className="mb-4 text-sm text-green-700">{message}</p>}
      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      {dateGroups.length === 0 ? (
        <p className="text-[#5B6B7A]">
          No slots are open for booking yet. Check back once the admin releases more slots.
        </p>
      ) : (
        <div className="space-y-6">
          {dateGroups.map((group) => (
            <section key={group.date}>
              <h2 className="mb-2 text-sm font-medium text-[#172B4D]">{group.date}</h2>
              <ul className="divide-y divide-[#D9E2EC] rounded border border-[#D9E2EC]">
                {group.slots.map((slot) => {
                  const status = statusFor(slot)
                  const isBooking = bookingSlotId === slot.id
                  const canBook = slot.status === 'open'

                  return (
                    <li key={slot.id} className="flex items-center justify-between gap-4 px-4 py-3">
                      <span>
                        {slot.startHour}:00 - {slot.endHour}:00
                      </span>
                      <span className="text-sm text-[#5B6B7A]">{slot.bookedCount}/5</span>
                      <span className={`text-sm font-medium ${status.className}`}>{status.label}</span>
                      {canBook && (
                        <button
                          type="button"
                          onClick={() => handleBook(slot)}
                          disabled={isBooking}
                          className="rounded bg-[#174473] px-3 py-1 text-sm text-white hover:bg-[#2B78BC] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isBooking ? 'Booking...' : 'Book'}
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  )
}
