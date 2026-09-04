import { useEffect, useState } from 'react'
import { api } from '../lib/api'

function statusFor(slot) {
  if (!slot.isOpenByAdmin) return { label: 'Closed', className: 'text-[#5B6B7A]' }
  if (slot.bookedCount >= 5) return { label: 'Full', className: 'text-amber-700' }
  return { label: 'Open', className: 'text-green-700' }
}

export function AdminSlotGrid() {
  const [slots, setSlots] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [releaseCount, setReleaseCount] = useState(4)
  const [releasing, setReleasing] = useState(false)
  const [togglingId, setTogglingId] = useState(null)

  async function loadSlots() {
    try {
      const data = await api.get('/admin/slots')
      setSlots(data.slots)
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => {
    loadSlots().finally(() => setLoading(false))
  }, [])

  async function handleRelease(e) {
    e.preventDefault()
    setReleasing(true)
    setError('')
    try {
      await api.post('/admin/slots/release', { count: Number(releaseCount) })
      await loadSlots()
    } catch (err) {
      setError(err.message)
    } finally {
      setReleasing(false)
    }
  }

  async function handleToggle(slot) {
    setTogglingId(slot._id)
    setError('')
    try {
      await api.patch(`/admin/slots/${slot._id}`, { isOpenByAdmin: !slot.isOpenByAdmin })
      await loadSlots()
    } catch (err) {
      setError(err.message)
    } finally {
      setTogglingId(null)
    }
  }

  if (loading) {
    return <p className="p-6 text-[#5B6B7A]">Loading slots...</p>
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-4 text-xl font-semibold text-[#172B4D]">Open/Close Slots</h1>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      <form onSubmit={handleRelease} className="mb-6 flex items-end gap-2">
        <div>
          <label htmlFor="releaseCount" className="mb-1 block text-sm text-[#5B6B7A]">
            Release next N weekends
          </label>
          <input
            id="releaseCount"
            type="number"
            min="1"
            value={releaseCount}
            onChange={(e) => setReleaseCount(e.target.value)}
            className="w-24 rounded border border-[#D9E2EC] px-3 py-2 focus:border-[#2B78BC] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={releasing}
          className="rounded bg-[#174473] px-4 py-2 text-white hover:bg-[#2B78BC] disabled:opacity-50"
        >
          {releasing ? 'Releasing...' : 'Release'}
        </button>
      </form>

      {slots.length === 0 ? (
        <p className="text-[#5B6B7A]">No slots have been released yet.</p>
      ) : (
        <table className="w-full border-collapse overflow-hidden rounded border border-[#D9E2EC] text-left text-sm">
          <thead className="bg-[#F5F9FC]">
            <tr>
              <th className="px-4 py-2 font-medium text-[#172B4D]">Date</th>
              <th className="px-4 py-2 font-medium text-[#172B4D]">Hour</th>
              <th className="px-4 py-2 font-medium text-[#172B4D]">Capacity</th>
              <th className="px-4 py-2 font-medium text-[#172B4D]">Status</th>
              <th className="px-4 py-2 font-medium text-[#172B4D]">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9E2EC]">
            {slots.map((slot) => {
              const status = statusFor(slot)
              return (
                <tr key={slot._id}>
                  <td className="px-4 py-2">{slot.date}</td>
                  <td className="px-4 py-2">
                    {slot.startHour}:00 - {slot.endHour}:00
                  </td>
                  <td className="px-4 py-2">{slot.bookedCount}/5</td>
                  <td className={`px-4 py-2 font-medium ${status.className}`}>{status.label}</td>
                  <td className="px-4 py-2">
                    <button
                      type="button"
                      onClick={() => handleToggle(slot)}
                      disabled={togglingId === slot._id}
                      className="text-sm text-[#2B78BC] hover:underline disabled:opacity-50"
                    >
                      {slot.isOpenByAdmin ? 'Close' : 'Open'}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </main>
  )
}
