import { useEffect, useState } from 'react'
import { api } from '../lib/api'

function statusFor(slot) {
  if (slot.bookedCount >= 5) return { label: 'Full', className: 'text-amber-700' }
  return { label: 'Open', className: 'text-green-700' }
}

export function BookSlot() {
  const [dateGroups, setDateGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get('/slots')
      .then((data) => setDateGroups(data.slots))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return <p className="p-6 text-[#5B6B7A]">Loading slots...</p>
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-4 text-xl font-semibold text-[#172B4D]">Book a Slot</h1>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      {dateGroups.length === 0 ? (
        <p className="text-[#5B6B7A]">
          No slots are open for booking yet. Check back once the admin releases the next weekend.
        </p>
      ) : (
        <div className="space-y-6">
          {dateGroups.map((group) => (
            <section key={group.date}>
              <h2 className="mb-2 text-sm font-medium text-[#172B4D]">{group.date}</h2>
              <ul className="divide-y divide-[#D9E2EC] rounded border border-[#D9E2EC]">
                {group.slots.map((slot) => {
                  const status = statusFor(slot)
                  return (
                    <li key={slot.id} className="flex items-center justify-between px-4 py-3">
                      <span>
                        {slot.startHour}:00 - {slot.endHour}:00
                      </span>
                      <span className="text-sm text-[#5B6B7A]">{slot.bookedCount}/5</span>
                      <span className={`text-sm font-medium ${status.className}`}>{status.label}</span>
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
