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

// Shared shape for the two small summary tables below (daily rollup, by
// admin) — same Card/table markup, different columns.
function SimpleTable({ title, headers, rows, renderRow }) {
  if (rows.length === 0) {
    return null
  }

  return (
    <section>
      <h2 className="mb-2 px-1 text-sm font-semibold text-ink-muted">{title}</h2>
      <Card padded={false} className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-subtle/60">
              <tr>
                {headers.map((header) => (
                  <th key={header} className="px-4 py-3 font-medium text-ink-muted">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">{rows.map(renderRow)}</tbody>
          </table>
        </div>
      </Card>
    </section>
  )
}

export function AdminCoverage() {
  const [coverage, setCoverage] = useState(null)
  const [dailyCoverage, setDailyCoverage] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('unbooked')
  const [query, setQuery] = useState('')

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
    let active = true

    api
      .get('/admin/coverage')
      .then((data) => {
        if (active) setCoverage(data)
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

  const shortfall = coverage ? coverage.unbookedCount - (coverage.seatCount - coverage.seatsTaken) : 0

  // Combined once per coverage load; filtering happens over this rather than
  // two separate lists, so the search box and status select compose freely.
  // Declared unconditionally (before the loading early return below) since
  // hooks can't be called conditionally.
  const students = useMemo(() => {
    if (!coverage) return []
    return [
      ...coverage.unbooked.map((s) => ({ ...s, status: 'unbooked' })),
      ...coverage.bookedStudents.map((s) => ({ ...s, status: 'booked' })),
    ]
  }, [coverage])

  const visible = useMemo(
    () =>
      students.filter(
        (s) => (statusFilter === ALL_STATUSES || s.status === statusFilter) && matchesQuery(s, query.trim()),
      ),
    [students, statusFilter, query],
  )

  const filtering = statusFilter !== 'unbooked' || query.trim() !== ''

  if (loading) {
    return <LoadingState label="Loading coverage..." />
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Coverage"
        description="Who still has no slot, across every admin, before the deadline closes it."
      />

      {error && <Alert className="mb-4">{error}</Alert>}

      {!coverage || coverage.slotCount === 0 ? (
        <EmptyState
          title="No slots have been released yet"
          description="Once any admin releases a set of slots, this page will show who has not booked into one."
        />
      ) : (
        <div className="space-y-6">
          <SimpleTable
            title="All releases, by day"
            headers={['Date', 'Slots', 'Total seats', 'Booked', 'Free']}
            rows={dailyCoverage}
            renderRow={(day) => (
              <tr key={day.date} className="transition duration-200 ease-smooth hover:bg-surface-subtle/40">
                <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">{formatDate(day.date)}</td>
                <td className="px-4 py-3 text-ink">{day.slotCount}</td>
                <td className="px-4 py-3 text-ink">{day.seatCount}</td>
                <td className="px-4 py-3 text-ink">{day.bookedCount}</td>
                <td className="px-4 py-3 text-ink">{day.seatsFree}</td>
              </tr>
            )}
          />

          <SimpleTable
            title="By admin"
            headers={['Admin', 'Slots', 'Total seats', 'Booked', 'Free']}
            rows={coverage.byAdmin}
            renderRow={(admin) => (
              <tr
                key={admin.adminUsername}
                className="transition duration-200 ease-smooth hover:bg-surface-subtle/40"
              >
                <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">{admin.adminName}</td>
                <td className="px-4 py-3 text-ink">{admin.slotCount}</td>
                <td className="px-4 py-3 text-ink">{admin.seatCount}</td>
                <td className="px-4 py-3 text-ink">{admin.bookedCount}</td>
                <td className="px-4 py-3 text-ink">{admin.seatsFree}</td>
              </tr>
            )}
          />

          <Card>
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
              <Figure
                label="Students with no slot"
                value={coverage.unbookedCount}
                tone={coverage.unbookedCount > 0 ? 'text-warning' : 'text-success'}
                note={`of ${coverage.studentCount} in the directory`}
              />
              <Figure label="Students booked" value={coverage.bookedCount} />
              <Figure
                label="Seats free"
                value={coverage.seatCount - coverage.seatsTaken}
                note={`of ${coverage.seatCount} released`}
              />
              <Figure label="Slots" value={coverage.slotCount} />
            </div>

            {shortfall > 0 && (
              // The operational failure this page exists to prevent: more
              // students still need a slot than there are seats left, across
              // every admin combined.
              <Alert role="status" className="mt-5">
                There are {shortfall} more student{shortfall === 1 ? '' : 's'} without a slot than free
                seats across every admin. Someone needs to release more slots, or {shortfall} student
                {shortfall === 1 ? '' : 's'} cannot book.
              </Alert>
            )}

            {coverage.unknownBooked.length > 0 && (
              <Alert tone="warning" role="alert" className="mt-3">
                {coverage.unknownBooked.length} booked{' '}
                {coverage.unknownBooked.length === 1 ? 'account has' : 'accounts have'} no row in
                the Credentials directory, so the counts above may be off. Check whether those
                rows were removed from the Credentials tab after booking.
              </Alert>
            )}
          </Card>

          {coverage.unbookedCount === 0 && !filtering ? (
            <EmptyState
              title="Every student has a slot"
              description="Nothing to chase. Sessions shows what they booked."
            />
          ) : (
            <>
              <Card>
                <div className="flex flex-wrap items-end gap-4">
                  <div className="min-w-56 flex-1">
                    <label htmlFor="coverage-search" className="mb-1.5 block text-sm font-medium text-ink">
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
                    <label htmlFor="coverage-status" className="mb-1.5 block text-sm font-medium text-ink">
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
        </div>
      )}
    </main>
  )
}
