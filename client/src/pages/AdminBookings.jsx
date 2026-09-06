import { useEffect, useState } from 'react'
import { api } from '../lib/api'

export function AdminBookings() {
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get('/admin/bookings')
      .then((data) => setBookings(data.bookings))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return <p className="p-6 text-[#5B6B7A]">Loading bookings...</p>
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-4 text-xl font-semibold text-[#172B4D]">Bookings</h1>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      {bookings.length === 0 ? (
        <p className="text-[#5B6B7A]">No bookings yet.</p>
      ) : (
        <table className="w-full border-collapse overflow-hidden rounded border border-[#D9E2EC] text-left text-sm">
          <thead className="bg-[#F5F9FC]">
            <tr>
              <th className="px-4 py-2 font-medium text-[#172B4D]">Student</th>
              <th className="px-4 py-2 font-medium text-[#172B4D]">Slot</th>
              <th className="px-4 py-2 font-medium text-[#172B4D]">Booked At</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9E2EC]">
            {bookings.map((b) => (
              <tr key={b.id}>
                <td className="px-4 py-2">{b.studentUsername}</td>
                <td className="px-4 py-2">
                  {b.slot ? `${b.slot.date}, ${b.slot.startHour}:00 - ${b.slot.endHour}:00` : 'Unknown slot'}
                </td>
                <td className="px-4 py-2">
                  {new Date(b.bookedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  )
}
