import { useEffect, useState } from 'react'
import { api } from '../lib/api'

// Mirrors the server's cap in slotService.js — kept in sync manually since the
// two run in different runtimes and this is purely UI guardrail, not a source
// of truth (the server always re-validates).
const MAX_DAYS_PER_RELEASE = 90

function statusFor(slot) {
  if (!slot.isOpenByAdmin) return { label: 'Closed', className: 'text-[#5B6B7A]' }
  if (slot.bookedCount >= 5) return { label: 'Full', className: 'text-amber-700' }
  return { label: 'Open', className: 'text-green-700' }
}

function addOneDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

function getDateRange(start, end) {
  if (!start || !end || start > end) {
    return []
  }

  const dates = []
  let current = start
  while (current <= end && dates.length <= MAX_DAYS_PER_RELEASE) {
    dates.push(current)
    current = addOneDay(current)
  }
  return dates
}

function HourBlockEditor({ blocks, onChange }) {
  const [startHour, setStartHour] = useState('')

  function handleAdd(e) {
    e.preventDefault()
    const hour = Number(startHour)

    if (!Number.isInteger(hour) || hour < 0 || hour > 22 || blocks.some((b) => b.startHour === hour)) {
      return
    }

    setStartHour('')
    onChange([...blocks, { startHour: hour, endHour: hour + 1 }].sort((a, b) => a.startHour - b.startHour))
  }

  function handleRemove(hour) {
    onChange(blocks.filter((b) => b.startHour !== hour))
  }

  return (
    <div>
      {blocks.length === 0 ? (
        <p className="mb-2 text-sm text-[#5B6B7A]">No hour blocks yet.</p>
      ) : (
        <ul className="mb-2 divide-y divide-[#D9E2EC] rounded border border-[#D9E2EC]">
          {blocks.map((block) => (
            <li key={block.startHour} className="flex items-center justify-between px-3 py-1.5 text-sm">
              <span>
                {block.startHour}:00 - {block.endHour}:00
              </span>
              <button
                type="button"
                onClick={() => handleRemove(block.startHour)}
                className="text-red-600 hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <input
          type="number"
          min="0"
          max="22"
          value={startHour}
          onChange={(e) => setStartHour(e.target.value)}
          placeholder="Start hour (0-22)"
          className="w-40 rounded border border-[#D9E2EC] px-2 py-1 text-sm focus:border-[#2B78BC] focus:outline-none"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="rounded border border-[#D9E2EC] px-3 py-1 text-sm text-[#174473] hover:bg-[#F5F9FC]"
        >
          Add Block
        </button>
      </div>
    </div>
  )
}

export function AdminSlotGrid() {
  const [slots, setSlots] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [togglingId, setTogglingId] = useState(null)

  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [mode, setMode] = useState('bulk')
  const [bulkHours, setBulkHours] = useState([])
  const [perDayHours, setPerDayHours] = useState({})
  const [releasing, setReleasing] = useState(false)

  const dateRange = getDateRange(startDate, endDate)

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

  function updateDayBlocks(date, blocks) {
    setPerDayHours((prev) => ({ ...prev, [date]: blocks }))
  }

  function buildDays() {
    if (mode === 'bulk') {
      if (bulkHours.length === 0) return []
      return dateRange.map((date) => ({ date, hourBlocks: bulkHours }))
    }

    return dateRange
      .map((date) => ({ date, hourBlocks: perDayHours[date] ?? [] }))
      .filter((day) => day.hourBlocks.length > 0)
  }

  async function handleRelease(e) {
    e.preventDefault()
    setError('')

    const days = buildDays()
    if (days.length === 0) {
      setError('Add at least one hour block for at least one day.')
      return
    }

    setReleasing(true)
    try {
      await api.post('/admin/slots/release', { days })
      setStartDate('')
      setEndDate('')
      setBulkHours([])
      setPerDayHours({})
      await loadSlots()
    } catch (err) {
      setError(err.message)
    } finally {
      setReleasing(false)
    }
  }

  async function handleToggle(slot) {
    setTogglingId(slot.id)
    setError('')
    try {
      await api.patch(`/admin/slots/${slot.id}`, { isOpenByAdmin: !slot.isOpenByAdmin })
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
      <h1 className="mb-4 text-xl font-semibold text-[#172B4D]">Release/Manage Slots</h1>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      <form onSubmit={handleRelease} className="mb-8 space-y-4 rounded border border-[#D9E2EC] p-4">
        <div className="flex flex-wrap gap-4">
          <div>
            <label htmlFor="startDate" className="mb-1 block text-sm text-[#5B6B7A]">
              Start date
            </label>
            <input
              id="startDate"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
              className="rounded border border-[#D9E2EC] px-3 py-2 focus:border-[#2B78BC] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="endDate" className="mb-1 block text-sm text-[#5B6B7A]">
              End date
            </label>
            <input
              id="endDate"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              required
              className="rounded border border-[#D9E2EC] px-3 py-2 focus:border-[#2B78BC] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex gap-4 text-sm text-[#172B4D]">
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={mode === 'bulk'} onChange={() => setMode('bulk')} />
            Same hours for every day
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={mode === 'perDay'} onChange={() => setMode('perDay')} />
            Custom hours per day
          </label>
        </div>

        {!startDate || !endDate ? (
          <p className="text-sm text-[#5B6B7A]">Pick a start and end date to configure hours.</p>
        ) : dateRange.length === 0 ? (
          <p className="text-sm text-red-600">End date must be on or after the start date.</p>
        ) : dateRange.length > MAX_DAYS_PER_RELEASE ? (
          <p className="text-sm text-red-600">
            That range covers more than {MAX_DAYS_PER_RELEASE} days — a single release can't cover that much at
            once. Pick a shorter range.
          </p>
        ) : mode === 'bulk' ? (
          <HourBlockEditor blocks={bulkHours} onChange={setBulkHours} />
        ) : (
          <div className="space-y-4">
            {dateRange.map((date) => (
              <div key={date}>
                <p className="mb-1 text-sm font-medium text-[#172B4D]">{date}</p>
                <HourBlockEditor blocks={perDayHours[date] ?? []} onChange={(blocks) => updateDayBlocks(date, blocks)} />
              </div>
            ))}
          </div>
        )}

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
                <tr key={slot.id}>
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
                      disabled={togglingId === slot.id}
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
