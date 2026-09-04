import { useEffect, useState } from 'react'
import { api } from '../lib/api'

export function AdminSlotTemplate() {
  const [hourBlocks, setHourBlocks] = useState([])
  const [startHour, setStartHour] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get('/admin/slot-template')
      .then((data) => setHourBlocks(data.hourBlocks))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  async function save(nextBlocks) {
    setSaving(true)
    setError('')
    try {
      const data = await api.put('/admin/slot-template', { hourBlocks: nextBlocks })
      setHourBlocks(data.hourBlocks)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  function handleAdd(e) {
    e.preventDefault()
    const hour = Number(startHour)

    if (!Number.isInteger(hour) || hour < 0 || hour > 22) {
      setError('Start hour must be a whole number between 0 and 22.')
      return
    }

    setStartHour('')
    save([...hourBlocks, { startHour: hour, endHour: hour + 1 }])
  }

  function handleRemove(hour) {
    save(hourBlocks.filter((b) => b.startHour !== hour))
  }

  if (loading) {
    return <p className="p-6 text-[#5B6B7A]">Loading slot-hour template...</p>
  }

  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="mb-4 text-xl font-semibold text-[#172B4D]">Slot-Hour Template</h1>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      {hourBlocks.length === 0 ? (
        <p className="mb-4 text-[#5B6B7A]">No hour blocks configured yet.</p>
      ) : (
        <ul className="mb-4 divide-y divide-[#D9E2EC] rounded border border-[#D9E2EC]">
          {hourBlocks.map((block) => (
            <li key={block.startHour} className="flex items-center justify-between px-4 py-2">
              <span>
                {block.startHour}:00 - {block.endHour}:00
              </span>
              <button
                type="button"
                onClick={() => handleRemove(block.startHour)}
                disabled={saving}
                className="text-sm text-red-600 hover:underline disabled:opacity-50"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={handleAdd} className="flex items-end gap-2">
        <div>
          <label htmlFor="startHour" className="mb-1 block text-sm text-[#5B6B7A]">
            Add block starting at (0-22)
          </label>
          <input
            id="startHour"
            type="number"
            min="0"
            max="22"
            value={startHour}
            onChange={(e) => setStartHour(e.target.value)}
            className="w-32 rounded border border-[#D9E2EC] px-3 py-2 focus:border-[#2B78BC] focus:outline-none"
            required
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="rounded bg-[#174473] px-4 py-2 text-white hover:bg-[#2B78BC] disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Add Block'}
        </button>
      </form>
    </main>
  )
}
