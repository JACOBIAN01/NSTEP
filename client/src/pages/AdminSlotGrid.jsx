import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { buttonClassName } from '../components/buttonStyles'
import { Field } from '../components/Field'
import { EmptyState } from '../components/EmptyState'
import { SlotGridSkeleton } from '../components/PageSkeletons'
import { Alert } from '../components/Alert'
import { useTicker } from '../lib/useTicker'
import {
  formatDate,
  formatSlotTimes,
  formatTime,
  formatOccupancy,
  START_TIME_OPTIONS,
  SLOT_CAPACITY,
} from '../lib/format'

// Mirrors the server's cap in slotService.js — kept in sync manually since the
// two run in different runtimes and this is purely UI guardrail, not a source
// of truth (the server always re-validates).
const MAX_DAYS_PER_RELEASE = 90

const STATUS_TICK_MS = 60 * 1000

// A slot whose start has passed is closed to booking whatever the admin's own
// setting says; the server enforces it, this only reflects it.
function hasStarted(slot, now) {
  return now >= Date.parse(slot.startsAt)
}

function statusFor(slot, now) {
  if (hasStarted(slot, now) || !slot.isOpenByAdmin) return { label: 'Closed', tone: 'closed' }
  if (slot.bookedCount >= SLOT_CAPACITY) return { label: 'Full', tone: 'full' }
  return { label: 'Open', tone: 'open' }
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

// Blocks are identified by their whole start time, since a date can now hold
// both a 10:00 and a 10:15 block.
function startMinutesOf(block) {
  return block.startHour * 60 + (block.startMinute ?? 0)
}

function HourBlockEditor({ blocks, onChange }) {
  const [startTime, setStartTime] = useState('')

  function handleAdd(e) {
    e.preventDefault()
    const option = START_TIME_OPTIONS.find((o) => String(o.minutes) === startTime)

    if (!option || blocks.some((b) => startMinutesOf(b) === option.minutes)) {
      return
    }

    setStartTime('')
    onChange(
      [
        ...blocks,
        {
          startHour: option.hour,
          endHour: option.hour + 1,
          startMinute: option.minute,
          endMinute: option.minute,
        },
      ].sort((a, b) => startMinutesOf(a) - startMinutesOf(b)),
    )
  }

  function handleRemove(minutes) {
    onChange(blocks.filter((b) => startMinutesOf(b) !== minutes))
  }

  return (
    <div>
      {blocks.length === 0 ? (
        <p className="mb-2 text-sm text-ink-muted">No hour blocks yet.</p>
      ) : (
        <ul className="mb-3 flex flex-wrap gap-2">
          {blocks.map((block) => (
            <li
              key={startMinutesOf(block)}
              className="flex items-center gap-2 rounded-full bg-surface-subtle py-1 pr-1 pl-3 text-sm text-ink"
            >
              <span>{formatSlotTimes(block)}</span>
              <button
                type="button"
                onClick={() => handleRemove(startMinutesOf(block))}
                aria-label={`Remove the ${formatTime(block.startHour, block.startMinute)} block`}
                className="rounded-full px-1.5 text-ink-muted transition duration-200 ease-smooth hover:bg-danger-soft hover:text-danger"
              >
                &times;
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <select
          value={startTime}
          onChange={(e) => setStartTime(e.target.value)}
          aria-label="Start time"
          className="w-44 rounded-control border border-border bg-surface px-3 py-1.5 text-sm transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none"
        >
          <option value="">Start time</option>
          {START_TIME_OPTIONS.map((option) => (
            <option
              key={option.minutes}
              value={option.minutes}
              disabled={blocks.some((b) => startMinutesOf(b) === option.minutes)}
            >
              {option.label}
            </option>
          ))}
        </select>
        <Button variant="secondary" size="sm" onClick={handleAdd}>
          Add Block
        </Button>
      </div>
    </div>
  )
}

function ConfirmDeleteDialog({ slot, deleting, error, onCancel, onConfirm }) {
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  const bookingWarning =
    slot.bookedCount === 0
      ? 'No students have booked this slot.'
      : `${slot.bookedCount} student booking${slot.bookedCount === 1 ? '' : 's'} will be cancelled. ` +
        'Those students can then book another slot in the same release.'

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-slot-title"
        className="w-full max-w-md rounded-card border border-border bg-surface p-6 shadow-overlay"
      >
        <h2 id="delete-slot-title" className="text-title font-semibold text-ink">
          Remove this slot?
        </h2>
        <p className="mt-2 text-sm font-medium text-ink">
          {formatDate(slot.date)}, {formatSlotTimes(slot)}
        </p>
        <p className="mt-1 mb-5 text-sm text-ink-muted">{bookingWarning} This cannot be undone.</p>

        {error && (
          <Alert padding="px-3 py-2" className="mb-4">
            {error}
          </Alert>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={deleting}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            loading={deleting}
            loadingLabel="Removing..."
            autoFocus
          >
            Remove Slot
          </Button>
        </div>
      </div>
    </div>
  )
}

// The cohort-wide seat promise students count down against. Page-local, like
// HourBlockEditor: there is one place an admin sets it.
function SeatTotalForm({ evaluations }) {
  const [seatTotals, setSeatTotals] = useState({})
  const [evaluationId, setEvaluationId] = useState('')
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true

    api
      .get('/admin/settings/seat-totals')
      .then((data) => {
        if (!active) return
        setSeatTotals(data.seatTotals)
        setEvaluationId(data.currentEvaluationId)
        setInput(String(data.seatTotals[data.currentEvaluationId] ?? ''))
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  function handleEvaluationChange(event) {
    setEvaluationId(event.target.value)
    setInput(String(seatTotals[event.target.value] ?? ''))
    setNotice('')
    setError('')
  }

  async function handleSave(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSaving(true)
    try {
      const data = await api.put('/admin/settings/seat-totals', {
        evaluationId,
        totalSeats: Number(input),
      })
      setSeatTotals((current) => ({ ...current, [data.evaluationId]: data.totalSeats }))
      setNotice(`Students now see seats left out of ${data.totalSeats}.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="mb-8">
      <form onSubmit={handleSave} className="flex flex-wrap items-end gap-4">
        <div>
          <label
            htmlFor="seat-total-evaluation"
            className="mb-1.5 block text-sm font-medium text-ink"
          >
            Evaluation
          </label>
          <select
            id="seat-total-evaluation"
            value={evaluationId}
            onChange={handleEvaluationChange}
            disabled={loading}
            className="rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none"
          >
            {loading && <option value="">Loading...</option>}
            {evaluations.map((evaluation) => (
              <option key={evaluation.id} value={evaluation.id}>
                {evaluation.label}
              </option>
            ))}
          </select>
        </div>
        <div className="w-44">
          <Field
            label="Total seats promised"
            id="seat-total"
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            placeholder={loading ? 'Loading...' : 'Not set'}
            disabled={loading}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </div>
        <Button
          type="submit"
          variant="secondary"
          loading={saving}
          loadingLabel="Saving..."
          disabled={loading || input === ''}
        >
          Save
        </Button>
        <p className="basis-full text-xs text-ink-muted">
          Shared by every admin. Students see how many of these seats are still unbooked, across all
          admins' slots.
        </p>
      </form>
      {error && <Alert className="mt-3">{error}</Alert>}
      {notice && (
        <Alert tone="success" className="mt-3">
          {notice}
        </Alert>
      )}
    </Card>
  )
}

export function AdminSlotGrid() {
  // Slots close on their own as their start passes, so the clock is re-read
  // each minute rather than only when the list is refetched.
  const { now } = useTicker((reading) => ({ now: reading, intervalMs: STATUS_TICK_MS }))
  const [slots, setSlots] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [togglingId, setTogglingId] = useState(null)
  const [slotToDelete, setSlotToDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)
  // Separate from the page-level error: the dialog's backdrop covers the page,
  // so a failed delete has to report itself inside the dialog to be seen.
  const [deleteError, setDeleteError] = useState('')
  const [notice, setNotice] = useState('')

  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [mode, setMode] = useState('bulk')
  const [bulkHours, setBulkHours] = useState([])
  const [perDayHours, setPerDayHours] = useState({})
  const [releasing, setReleasing] = useState(false)
  const [evaluations, setEvaluations] = useState([])
  const [evaluationId, setEvaluationId] = useState('')
  const [evaluationsError, setEvaluationsError] = useState('')
  const [evaluationsLoading, setEvaluationsLoading] = useState(true)

  const [meetLinkInput, setMeetLinkInput] = useState('')
  // What Join opens: the link as last saved, never unsaved typing in the field.
  const [savedMeetLink, setSavedMeetLink] = useState('')
  const [meetLinkLoading, setMeetLinkLoading] = useState(true)
  const [savingMeetLink, setSavingMeetLink] = useState(false)
  const [meetLinkError, setMeetLinkError] = useState('')
  const [meetLinkNotice, setMeetLinkNotice] = useState('')

  const dateRange = getDateRange(startDate, endDate)

  async function loadSlots() {
    try {
      const data = await api.get('/admin/slots')
      setSlots(data.slots)
    } catch (err) {
      setError(err.message)
    }
  }

  async function loadMeetLink() {
    try {
      const data = await api.get('/admin/settings/meet-link')
      setMeetLinkInput(data.meetLink)
      setSavedMeetLink(data.meetLink)
    } catch (err) {
      setMeetLinkError(err.message)
    } finally {
      setMeetLinkLoading(false)
    }
  }

  async function loadEvaluations() {
    try {
      const data = await api.get('/admin/rubrics')
      setEvaluations(data.evaluations)
      setEvaluationsError('')
    } catch (err) {
      // A release now always needs an evaluation choice, so a failed load
      // here blocks releasing entirely — the admin needs to know why.
      setEvaluationsError(err.message)
    } finally {
      setEvaluationsLoading(false)
    }
  }

  useEffect(() => {
    // No stale-response guard here, unlike a keyed-fetch page: loadSlots and
    // loadMeetLink are also called after release/toggle/delete actions, and
    // unlike a changing route param, "the page unmounted" landing a moment
    // late is a harmless no-op update, not a wrong-data race to guard against.
    loadSlots().finally(() => setLoading(false))
    loadMeetLink()
    loadEvaluations()
  }, [])

  async function handleSaveMeetLink(e) {
    e.preventDefault()
    setMeetLinkError('')
    setMeetLinkNotice('')
    setSavingMeetLink(true)
    try {
      const data = await api.put('/admin/settings/meet-link', { url: meetLinkInput })
      setMeetLinkInput(data.meetLink)
      setSavedMeetLink(data.meetLink)
      setMeetLinkNotice(data.meetLink ? 'Meet link saved.' : 'Meet link cleared.')
    } catch (err) {
      setMeetLinkError(err.message)
    } finally {
      setSavingMeetLink(false)
    }
  }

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

    if (!evaluationId) {
      setError('Choose which evaluation this release is for.')
      return
    }

    setReleasing(true)
    try {
      await api.post('/admin/slots/release', { days, evaluationId })
      setStartDate('')
      setEndDate('')
      setBulkHours([])
      setPerDayHours({})
      setEvaluationId('')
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

  async function handleDelete() {
    setDeleting(true)
    setDeleteError('')
    try {
      const { removedBookings } = await api.delete(`/admin/slots/${slotToDelete.id}`)
      setSlotToDelete(null)
      setNotice(
        removedBookings === 0
          ? 'Slot removed.'
          : `Slot removed. ${removedBookings} booking${removedBookings === 1 ? '' : 's'} cancelled.`,
      )
      await loadSlots()
    } catch (err) {
      // Keep the dialog open so the admin can see which slot failed and retry.
      setDeleteError(err.message)
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return <SlotGridSkeleton />
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Release / Manage Slots"
        description="Pick a date range, choose the hours, and release them to students."
      />

      {error && <Alert className="mb-4">{error}</Alert>}
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}

      <Card className="mb-8">
        <div className="flex flex-wrap items-stretch justify-between gap-6">
          <form onSubmit={handleRelease} className="min-w-70 flex-1 space-y-5">
            <div className="flex flex-wrap gap-4">
              <Field
                label="Start date"
                id="startDate"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full sm:w-48"
              />
              <Field
                label="End date"
                id="endDate"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
                className="w-full sm:w-48"
              />
            </div>

            <fieldset className="flex flex-wrap gap-4 text-sm text-ink">
              <legend className="mb-1.5 text-sm font-medium text-ink">Hours</legend>
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={mode === 'bulk'} onChange={() => setMode('bulk')} />
                Same hours for every day
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  checked={mode === 'perDay'}
                  onChange={() => setMode('perDay')}
                />
                Custom hours per day
              </label>
            </fieldset>

            {!startDate || !endDate ? (
              <p className="text-sm text-ink-muted">
                Pick a start and end date to configure hours.
              </p>
            ) : dateRange.length === 0 ? (
              <p className="text-sm text-danger">End date must be on or after the start date.</p>
            ) : dateRange.length > MAX_DAYS_PER_RELEASE ? (
              <p className="text-sm text-danger">
                That range covers more than {MAX_DAYS_PER_RELEASE} days — a single release can't
                cover that much at once. Pick a shorter range.
              </p>
            ) : mode === 'bulk' ? (
              <HourBlockEditor blocks={bulkHours} onChange={setBulkHours} />
            ) : (
              <div className="space-y-4">
                {dateRange.map((date) => (
                  <div key={date} className="rounded-control bg-canvas p-3">
                    <p className="mb-2 text-sm font-medium text-ink">{formatDate(date)}</p>
                    <HourBlockEditor
                      blocks={perDayHours[date] ?? []}
                      onChange={(blocks) => updateDayBlocks(date, blocks)}
                    />
                  </div>
                ))}
              </div>
            )}

            <div>
              <label htmlFor="evaluationId" className="mb-1.5 block text-sm font-medium text-ink">
                Evaluation
              </label>
              <select
                id="evaluationId"
                required
                value={evaluationId}
                onChange={(e) => setEvaluationId(e.target.value)}
                disabled={evaluations.length === 0}
                className="w-full rounded-control border border-border bg-surface px-3 py-1.5 text-sm text-ink transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none disabled:opacity-60 sm:w-64"
              >
                <option value="">
                  {evaluationsLoading ? 'Loading evaluations...' : 'Choose an evaluation'}
                </option>
                {evaluations.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-ink-muted">
                A student already evaluated for this review (Present or Absent) cannot book into
                this release.
              </p>
              {evaluationsError && (
                <p className="mt-1.5 text-xs text-danger">
                  Couldn't load the evaluation list ({evaluationsError}) — reload the page to
                  release slots.
                </p>
              )}
            </div>

            <Button
              type="submit"
              loading={releasing}
              loadingLabel="Releasing..."
              disabled={evaluations.length === 0}
            >
              Release Slots
            </Button>
          </form>

          <form
            onSubmit={handleSaveMeetLink}
            className="flex w-full max-w-xs shrink-0 flex-col sm:w-72"
          >
            <Field
              label="Meet Link"
              id="meetLink"
              type="url"
              placeholder={meetLinkLoading ? 'Loading...' : 'https://meet.google.com/...'}
              // Typing before the saved link arrives would be overwritten by it.
              disabled={meetLinkLoading}
              description="Shown to your students once their viva window opens. Save with nothing in it to remove the link."
              value={meetLinkInput}
              onChange={(e) => setMeetLinkInput(e.target.value)}
            />
            {/* Pinned to the same baseline as "Release Slots" regardless of how
                tall the release form grows, so the two actions read as a pair. */}
            <div className="mt-auto space-y-2 pt-4">
              <div className="flex gap-2">
                <Button
                  type="submit"
                  variant="secondary"
                  loading={savingMeetLink}
                  loadingLabel="Saving..."
                  disabled={meetLinkLoading}
                >
                  Save
                </Button>
                {savedMeetLink && (
                  <a
                    href={savedMeetLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonClassName({ variant: 'secondary' })}
                  >
                    Join
                  </a>
                )}
              </div>
              {meetLinkError && <Alert>{meetLinkError}</Alert>}
              {meetLinkNotice && <Alert tone="success">{meetLinkNotice}</Alert>}
            </div>
          </form>
        </div>
      </Card>

      <SeatTotalForm evaluations={evaluations} />

      {slots.length === 0 ? (
        <EmptyState
          title="No slots have been released yet"
          description="Use the form above to release your first set of slots."
        />
      ) : (
        <Card padded={false} className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-subtle/60">
                <tr>
                  <th className="px-4 py-3 font-medium text-ink-muted">Date</th>
                  <th className="px-4 py-3 font-medium text-ink-muted">Hour</th>
                  <th className="px-4 py-3 font-medium text-ink-muted">Capacity</th>
                  <th className="px-4 py-3 font-medium text-ink-muted">Evaluation</th>
                  <th className="px-4 py-3 font-medium text-ink-muted">Status</th>
                  <th className="px-4 py-3 text-right font-medium text-ink-muted">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {slots.map((slot) => {
                  const status = statusFor(slot, now)
                  const evaluationLabel = evaluations.find((e) => e.id === slot.evaluationId)?.label
                  return (
                    <tr
                      key={slot.id}
                      className="transition duration-200 ease-smooth hover:bg-surface-subtle/40"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-ink">
                        {formatDate(slot.date)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-ink">
                        {formatSlotTimes(slot)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-ink-muted">
                        {formatOccupancy(slot.bookedCount)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-ink-muted">
                        {evaluationLabel ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleToggle(slot)}
                            loading={togglingId === slot.id}
                            loadingLabel="..."
                            disabled={hasStarted(slot, now)}
                          >
                            {slot.isOpenByAdmin ? 'Close' : 'Open'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger hover:bg-danger-soft hover:text-danger"
                            onClick={() => {
                              setNotice('')
                              setDeleteError('')
                              setSlotToDelete(slot)
                            }}
                          >
                            Remove
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {slotToDelete && (
        <ConfirmDeleteDialog
          slot={slotToDelete}
          deleting={deleting}
          error={deleteError}
          onCancel={() => setSlotToDelete(null)}
          onConfirm={handleDelete}
        />
      )}
    </main>
  )
}
