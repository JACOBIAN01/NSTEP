import { useEffect, useState } from 'react'
import { api } from '../lib/api'

export function MyBookings() {
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get('/bookings/me')
      .then((data) => setBookings(data.bookings))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return <p className="p-6 text-[#5B6B7A]">Loading your bookings...</p>
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-4 text-xl font-semibold text-[#172B4D]">My Bookings</h1>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      {bookings.length === 0 ? (
        <p className="text-[#5B6B7A]">You haven't booked a slot yet.</p>
      ) : (
        <ul className="divide-y divide-[#D9E2EC] rounded border border-[#D9E2EC]">
          {bookings.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <span className="font-medium text-[#172B4D]">
                {b.slot ? `${b.slot.date}, ${b.slot.startHour}:00 - ${b.slot.endHour}:00` : 'Unknown slot'}
              </span>
              <span className="text-sm text-[#5B6B7A]">
                Booked {new Date(b.bookedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
              </span>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
