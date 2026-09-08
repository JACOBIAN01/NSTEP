import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { LoadingState } from '../components/LoadingState'
import { Alert } from '../components/Alert'
import { formatDate } from '../lib/format'

const ALL_STATUSES = 'all'
const STATUS_LABELS = { unbooked: 'No slot', booked: 'Booked', all: 'All students' }

function matchesQuery(student, query) {
  if (query === '') {
    return true
  }

  const needle = query.toLowerCase()
  return (
    student.name.toLowerCase().includes(needle) ||
    student.userId.toLowerCase().includes(needle) ||
    student.email.toLowerCase().includes(needle)
  )
}

function batchLabel(batch) {
  if (!batch.firstDate) {
    return 'Release with no dates'
  }

  const span =
    batch.lastDate && batch.lastDate !== batch.firstDate
      ? `${formatDate(batch.firstDate)} – ${formatDate(batch.lastDate)}`
      : formatDate(batch.firstDate)

  return `${span} · ${batch.slotCount} slot${batch.slotCount === 1 ? '' : 's'}`
}

// A number and what it means, so the headline reads without a legend.
function Figure({ label, value, tone = 'text-ink', note }) {
  return (
    <div>
      <p className="text-xs text-ink-muted">{label}</p>
      <p className={`text-title font-semibold ${tone}`}>{value}</p>
      {note && <p className="mt-0.5 text-xs text-ink-muted">{note}</p>}
    </div>
  )
}

export function AdminCoverage() {
  const [batches, setBatches] = useState([])
  const [batchId, setBatchId] = useState('')
  const [coverage, setCoverage] = useState(null)
  const [dailyCoverage, setDailyCoverage] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('unbooked')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let active = true

    api
      .get('/admin/batches')
      .then((data) => {
        if (!active) return
        setBatches(data.batches)
        setBatchId((current) => current || data.batches[0]?.batchId || '')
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

  useEffect(() => {
    let active = true

    api
      .get('/admin/coverage/daily')
      .then((data) => {
        if (active) setDailyCoverage(data.days)
      })
      .catch((err) => {
        if (active) setError(err.message)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!batchId) {
      return undefined
    }

    let active = true

    api
      .get(`/admin/coverage?batchId=${batchId}`)
      .then((data) => {
        if (active) setCoverage(data)
      })
      .catch((err) => {
        if (active) setError(err.message)
      })

    return () => {
      active = false
    }
  }, [batchId])

  // Whether the loaded coverage belongs to the selected release is derived
  // during render rather than cleared in the effect, so switching releases
  // cannot briefly show the previous one's numbers under the new one's name.
  const showing = coverage && String(coverage.batchId) === String(batchId) ? coverage : null
  const shortfall = showing ? showing.unbookedCount - (showing.seatCount - showing.seatsTaken) : 0

  // Combined once per coverage load; filtering happens over this rather than
  // two separate lists, so the search box and status select compose freely.
  // Declared unconditionally (before the loading early return below) since
  // hooks can't be called conditionally.
  const students = useMemo(() => {
    if (!showing) return []
    return [
      ...showing.unbooked.map((s) => ({ ...s, status: 'unbooked' })),
      ...showing.bookedStudents.map((s) => ({ ...s, status: 'booked' })),
    ]
  }, [showing])

  const visible = useMemo(
    () =>
      students.filter(
        (s) => (statusFilter === ALL_STATUSES || s.status === statusFilter) && matchesQuery(s, query.trim()),
      ),
    [students, statusFilter, query],
  )

  const filtering = statusFilter !== 'unbooked' || query.trim() !== ''

  if (loading) {
    return <LoadingState label="Loading releases..." />
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Coverage"
        description="Who still has no slot in a release, before the deadline closes it."
      />

      {error && <Alert className="mb-4">{error}</Alert>}

      {dailyCoverage.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 px-1 text-sm font-semibold text-ink-muted">All releases, by day</h2>
          <Card padded={false} className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-subtle/60">
                  <tr>
                    <th className="px-4 py-3 font-medium text-ink-muted">Date</th>
                    <th className="px-4 py-3 font-medium text-ink-muted">Slots</th>
                    <th className="px-4 py-3 font-medium text-ink-muted">Total seats</th>
                    <th className="px-4 py-3 font-medium text-ink-muted">Booked</th>
                    <th className="px-4 py-3 font-medium text-ink-muted">Free</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {dailyCoverage.map((day) => (
                    <tr key={day.date} className="transition duration-200 ease-smooth hover:bg-surface-subtle/40">
                      <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">{formatDate(day.date)}</td>
                      <td className="px-4 py-3 text-ink">{day.slotCount}</td>
                      <td className="px-4 py-3 text-ink">{day.seatCount}</td>
                      <td className="px-4 py-3 text-ink">{day.bookedCount}</td>
                      <td className="px-4 py-3 text-ink">{day.seatsFree}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>
      )}

      {batches.length === 0 ? (
        <EmptyState
          title="No slots have been released yet"
          description="Release a set of slots first, then this page will show who has not booked into it."
        />
      ) : (
        <div className="space-y-6">
          <Card>
            <label htmlFor="coverage-batch" className="mb-1.5 block text-sm font-medium text-ink">
              Release
            </label>
            <select
              id="coverage-batch"
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="w-full max-w-md rounded-control border border-border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none"
            >
              {batches.map((batch) => (
                <option key={batch.batchId} value={batch.batchId}>
                  {batchLabel(batch)}
                </option>
              ))}
            </select>
          </Card>

          {!showing ? (
            <LoadingState label="Loading showing..." />
          ) : (
            <>
              <Card>
                <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
                  <Figure
                    label="Students with no slot"
                    value={showing.unbookedCount}
                    tone={showing.unbookedCount > 0 ? 'text-warning' : 'text-success'}
                    note={`of ${showing.studentCount} in the directory`}
                  />
                  <Figure label="Students booked" value={showing.bookedCount} />
                  <Figure
                    label="Seats free"
                    value={showing.seatCount - showing.seatsTaken}
                    note={`of ${showing.seatCount} released`}
                  />
                  <Figure label="Slots" value={showing.slotCount} />
                </div>

                {shortfall > 0 && (
                  // The operational failure this page exists to prevent: more
                  // students still need a slot than there are seats left.
                  <Alert role="status" className="mt-5">
                    This release is {shortfall} seat{shortfall === 1 ? '' : 's'} short. Release more
                    slots, or {shortfall} student{shortfall === 1 ? '' : 's'} cannot book.
                  </Alert>
                )}

                {showing.unknownBooked.length > 0 && (
                  <Alert tone="warning" role="alert" className="mt-3">
                    {showing.unknownBooked.length} booked{' '}
                    {showing.unknownBooked.length === 1 ? 'account has' : 'accounts have'} no row in
                    the Students directory, so the counts above may be off. Reconcile the
                    Credentials and Students tabs.
                  </Alert>
                )}
              </Card>

              {showing.unbookedCount === 0 && !filtering ? (
                <EmptyState
                  title="Every student has a slot in this release"
                  description="Nothing to chase. Sessions shows what they booked."
                />
              ) : (
                <>
                  <Card>
                    <div className="flex flex-wrap items-end gap-4">
                      <div className="min-w-56 flex-1">
                        <label
                          htmlFor="coverage-search"
                          className="mb-1.5 block text-sm font-medium text-ink"
                        >
                          Search student
                        </label>
                        <input
                          id="coverage-search"
                          type="search"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="Name, User ID, or email"
                          className="w-full rounded-control border border-border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth placeholder:text-ink-muted/70 focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="coverage-status"
                          className="mb-1.5 block text-sm font-medium text-ink"
                        >
                          Status
                        </label>
                        <select
                          id="coverage-status"
                          value={statusFilter}
                          onChange={(e) => setStatusFilter(e.target.value)}
                          className="rounded-control border border-border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none"
                        >
                          <option value="unbooked">{STATUS_LABELS.unbooked}</option>
                          <option value="booked">{STATUS_LABELS.booked}</option>
                          <option value={ALL_STATUSES}>{STATUS_LABELS.all}</option>
                        </select>
                      </div>

                      {filtering && (
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setQuery('')
                            setStatusFilter('unbooked')
                          }}
                        >
                          Clear
                        </Button>
                      )}
                    </div>

                    {filtering && (
                      <p role="status" className="mt-3 text-sm text-ink-muted">
                        Showing {visible.length} of {students.length} students.
                      </p>
                    )}
                  </Card>

                  {visible.length === 0 ? (
                    <EmptyState
                      title="No students match those filters"
                      description="Try a different status, or clear the search."
                    />
                  ) : (
                    <Card padded={false} className="overflow-hidden">
                      <div className="overflow-x-auto">
                        <div className="max-h-[28rem] overflow-y-auto">
                          <table className="w-full text-left text-sm">
                            <thead className="sticky top-0 z-10 border-b border-border bg-surface-subtle">
                              <tr>
                                <th className="px-4 py-3 font-medium text-ink-muted">User ID</th>
                                <th className="px-4 py-3 font-medium text-ink-muted">Name</th>
                                <th className="px-4 py-3 font-medium text-ink-muted">Email</th>
                                <th className="px-4 py-3 font-medium text-ink-muted">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {visible.map((student) => (
                                <tr
                                  key={student.userId}
                                  className="transition duration-200 ease-smooth hover:bg-surface-subtle/40"
                                >
                                  <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">
                                    {student.userId}
                                  </td>
                                  <td className="px-4 py-3 text-ink">{student.name}</td>
                                  <td className="px-4 py-3 text-ink-muted">{student.email}</td>
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <Badge tone={student.status === 'booked' ? 'booked' : 'full'}>
                                      {student.status === 'booked' ? 'Booked' : 'No slot'}
                                    </Badge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </Card>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
    </main>
  )
}
