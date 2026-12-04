import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { CoverageDataSkeleton, CoverageSkeleton } from '../components/PageSkeletons'
import { Alert } from '../components/Alert'
import { formatDate, formatSlotRange } from '../lib/format'

const ALL_STATUSES = 'all'
const DEFAULT_STATUS = 'needsSlot'

// In the order an admin works through them; `tone` follows the Badge scale, with
// red kept for the one state that needs action after the viva.
const STUDENT_STATUSES = [
  { id: 'needsSlot', label: 'Need a slot', tone: 'full' },
  { id: 'booked', label: 'Booked', tone: 'booked' },
  { id: 'marksPending', label: 'Marks pending', tone: 'danger' },
  { id: 'present', label: 'Present', tone: 'open' },
  { id: 'absent', label: 'Absent', tone: 'closed' },
]
const STATUS_BY_ID = Object.fromEntries(STUDENT_STATUSES.map((status) => [status.id, status]))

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
function SimpleTable({ title, description, headers, rows, renderRow, actions, footer }) {
  if (rows.length === 0) {
    return null
  }

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
        <div>
          <h2 className="text-sm font-semibold text-ink-muted">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-ink-muted">{description}</p>}
        </div>
        {actions}
      </div>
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
            {footer && (
              <tfoot className="border-t border-border bg-surface-subtle/60">{footer}</tfoot>
            )}
          </table>
        </div>
      </Card>
    </section>
  )
}

const SELECT_CLASS =
  'rounded-control border border-border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none'

const MENTOR_COLUMNS = ['slotsGiven', 'slotsUpcoming', 'totalSlots', 'presentCount', 'absentCount']
const MENTOR_HISTORY_NOTE = 'Each slot is one hour and seats up to 4 students.'
// The full evaluation names are long for a filter that already sits under "history".
const SHORT_EVALUATION_LABELS = { midPoint: 'Mid-Point', final: 'Final' }

// Each mentor's complete record for one evaluation, with its own Mid-Point /
// Final filter so it can be read independently of the page's picker above.
function MentorHistory({ evaluations, initialEvaluationId }) {
  const [evaluationId, setEvaluationId] = useState(initialEvaluationId)
  const [history, setHistory] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api
      .get(`/admin/coverage/mentors?evaluationId=${encodeURIComponent(evaluationId)}`)
      .then((data) => {
        if (!active) return
        setHistory(data)
        setError('')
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
  }, [evaluationId])

  const filter = (
    <div className="flex items-center gap-2">
      <label htmlFor="mentor-history-evaluation" className="text-sm text-ink-muted">
        Show
      </label>
      <select
        id="mentor-history-evaluation"
        value={evaluationId}
        onChange={(event) => {
          setLoading(true)
          setEvaluationId(event.target.value)
        }}
        disabled={loading}
        className={SELECT_CLASS}
      >
        {evaluations.map((evaluation) => (
          <option key={evaluation.id} value={evaluation.id}>
            {SHORT_EVALUATION_LABELS[evaluation.id] ?? evaluation.label}
          </option>
        ))}
      </select>
    </div>
  )

  const cells = (row) =>
    MENTOR_COLUMNS.map((column) => (
      <td key={column} className="px-4 py-3 text-ink">
        {row[column]}
      </td>
    ))

  let body
  if (error) {
    body = <Alert>{error}</Alert>
  } else if (loading || !history) {
    body = (
      <p role="status" className="px-1 text-sm text-ink-muted">
        Loading mentor history...
      </p>
    )
  } else if (history.mentors.length === 0) {
    body = (
      <EmptyState
        title="No slots released for this evaluation yet"
        description="Each mentor's history appears here once they release slots."
      />
    )
  }

  if (body) {
    return (
      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <div>
            <h2 className="text-sm font-semibold text-ink-muted">Mentor history</h2>
            <p className="mt-0.5 text-xs text-ink-muted">{MENTOR_HISTORY_NOTE}</p>
          </div>
          {filter}
        </div>
        {body}
      </section>
    )
  }

  return (
    <SimpleTable
      title="Mentor history"
      description={MENTOR_HISTORY_NOTE}
      actions={filter}
      headers={[
        'Mentor',
        'Slots given',
        'Slots upcoming',
        'Total slots',
        'Students attended',
        'Students absent',
      ]}
      rows={history.mentors}
      renderRow={(mentor) => (
        <tr
          key={mentor.adminUsername}
          className="transition duration-200 ease-smooth hover:bg-surface-subtle/40"
        >
          <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">{mentor.adminName}</td>
          {cells(mentor)}
        </tr>
      )}
      footer={
        <tr className="font-medium">
          <td className="px-4 py-3 text-ink">Total</td>
          {cells(history.totals)}
        </tr>
      }
    />
  )
}

function shortageMessage({ needsSlotCount, seatsBookable, slotsToRelease }) {
  const students = `${needsSlotCount} student${needsSlotCount === 1 ? '' : 's'}`
  const need = needsSlotCount === 1 ? 'needs' : 'need'
  const seats =
    seatsBookable === 0
      ? 'no seats are free'
      : `only ${seatsBookable} seat${seatsBookable === 1 ? ' is' : 's are'} free`

  return `${students} ${need} a slot, but ${seats}. Release at least ${slotsToRelease} more slot${slotsToRelease === 1 ? '' : 's'}.`
}

export function AdminCoverage() {
  const [coverage, setCoverage] = useState(null)
  // Null until an admin chooses, which lets the server open on the latest release.
  const [selectedEvaluationId, setSelectedEvaluationId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState(DEFAULT_STATUS)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let active = true
    const search = selectedEvaluationId
      ? `?evaluationId=${encodeURIComponent(selectedEvaluationId)}`
      : ''

    api
      .get(`/admin/coverage${search}`)
      .then((data) => {
        if (!active) return
        setCoverage(data)
        setError('')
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
  }, [selectedEvaluationId])

  const visible = useMemo(
    () =>
      (coverage?.students ?? []).filter(
        (s) =>
          (statusFilter === ALL_STATUSES || s.status === statusFilter) &&
          matchesQuery(s, query.trim()),
      ),
    [coverage, statusFilter, query],
  )

  const filtering = statusFilter !== DEFAULT_STATUS || query.trim() !== ''

  function handleEvaluationChange(event) {
    setLoading(true)
    setSelectedEvaluationId(event.target.value)
    setStatusFilter(DEFAULT_STATUS)
  }

  if (loading && !coverage) {
    return <CoverageSkeleton />
  }

  const dayScope = coverage?.finished ? 'All days' : 'Upcoming days'
  const adminScope = coverage?.finished ? 'By admin' : 'By admin, upcoming'
  const freeHeading = coverage?.finished ? 'Unused' : 'Free'

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Coverage"
        description="Who still needs a slot for each evaluation, across every admin."
      />

      {error && <Alert className="mb-4">{error}</Alert>}

      {coverage && (
        <div className="space-y-6">
          <Card>
            <label
              htmlFor="coverage-evaluation"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Evaluation
            </label>
            <select
              id="coverage-evaluation"
              value={selectedEvaluationId ?? coverage.evaluationId}
              onChange={handleEvaluationChange}
              disabled={loading}
              className={SELECT_CLASS}
            >
              {coverage.evaluations.map((evaluation) => (
                <option key={evaluation.id} value={evaluation.id}>
                  {evaluation.label}
                </option>
              ))}
            </select>
            {loading && (
              <p role="status" className="mt-2 text-xs text-ink-muted">
                Loading coverage...
              </p>
            )}
          </Card>

          {loading ? (
            <CoverageDataSkeleton />
          ) : (
            <>
              <Card>
                <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
                  <Figure
                    label="Need a slot"
                    value={coverage.needsSlotCount}
                    tone={coverage.needsSlotCount > 0 ? 'text-warning' : 'text-success'}
                    note={`of ${coverage.studentCount} students`}
                  />
                  <Figure label="Students booked" value={coverage.bookedCount} />
                  <Figure
                    label="Evaluated"
                    value={coverage.presentCount + coverage.absentCount}
                    note={`${coverage.presentCount} present, ${coverage.absentCount} absent`}
                  />
                  <Figure label="Marks pending" value={coverage.marksPendingCount} />
                  <Figure
                    label={coverage.finished ? 'Seats unused' : 'Seats free'}
                    value={
                      coverage.finished
                        ? coverage.seatCount - coverage.seatsTaken
                        : coverage.seatsBookable
                    }
                    note={`of ${coverage.seatCount} released`}
                  />
                  <Figure
                    label="Slots"
                    value={coverage.slotCount}
                    note={
                      coverage.closedUpcomingSlotCount > 0
                        ? `${coverage.closedUpcomingSlotCount} upcoming closed`
                        : undefined
                    }
                  />
                </div>

                {coverage.shortfall > 0 && (
                  // The operational failure this page exists to prevent: more
                  // students still need a slot than there are seats left.
                  <Alert role="status" className="mt-5">
                    {shortageMessage(coverage)}
                  </Alert>
                )}

                {coverage.unknownBooked.length > 0 && (
                  <Alert tone="warning" role="alert" className="mt-3">
                    {coverage.unknownBooked.length} booked{' '}
                    {coverage.unknownBooked.length === 1 ? 'account has' : 'accounts have'} no row
                    in the Credentials directory, so the counts above may be off. Check whether
                    those rows were removed from the Credentials tab after booking.
                  </Alert>
                )}
              </Card>

              <SimpleTable
                title={dayScope}
                headers={['Date', 'Slots', 'Total seats', 'Booked', freeHeading]}
                rows={coverage.days}
                renderRow={(day) => (
                  <tr
                    key={day.date}
                    className="transition duration-200 ease-smooth hover:bg-surface-subtle/40"
                  >
                    <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">
                      {formatDate(day.date)}
                    </td>
                    <td className="px-4 py-3 text-ink">{day.slotCount}</td>
                    <td className="px-4 py-3 text-ink">{day.seatCount}</td>
                    <td className="px-4 py-3 text-ink">{day.bookedCount}</td>
                    <td className="px-4 py-3 text-ink">{day.seatsFree}</td>
                  </tr>
                )}
              />

              <SimpleTable
                title={adminScope}
                headers={['Admin', 'Slots', 'Total seats', 'Booked', freeHeading]}
                rows={coverage.byAdmin}
                renderRow={(admin) => (
                  <tr
                    key={admin.adminUsername}
                    className="transition duration-200 ease-smooth hover:bg-surface-subtle/40"
                  >
                    <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">
                      {admin.adminName}
                    </td>
                    <td className="px-4 py-3 text-ink">{admin.slotCount}</td>
                    <td className="px-4 py-3 text-ink">{admin.seatCount}</td>
                    <td className="px-4 py-3 text-ink">{admin.bookedCount}</td>
                    <td className="px-4 py-3 text-ink">{admin.seatsFree}</td>
                  </tr>
                )}
              />

              <MentorHistory
                evaluations={coverage.evaluations}
                initialEvaluationId={coverage.evaluationId}
              />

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
                      className="w-full rounded-control border border-border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none"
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
                      className={SELECT_CLASS}
                    >
                      {STUDENT_STATUSES.map((status) => (
                        <option key={status.id} value={status.id}>
                          {status.label}
                        </option>
                      ))}
                      <option value={ALL_STATUSES}>All students</option>
                    </select>
                  </div>

                  {filtering && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setQuery('')
                        setStatusFilter(DEFAULT_STATUS)
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </div>

                {filtering && (
                  <p role="status" className="mt-3 text-sm text-ink-muted">
                    Showing {visible.length} of {coverage.students.length} students.
                  </p>
                )}
              </Card>

              {visible.length === 0 ? (
                filtering ? (
                  <EmptyState
                    title="No students match those filters"
                    description="Try a different status, or clear the search."
                  />
                ) : (
                  <EmptyState
                    title="No student needs a slot"
                    description="Choose another status to see who has booked or been evaluated."
                  />
                )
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
                            <th className="px-4 py-3 font-medium text-ink-muted">Slot</th>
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
                                <Badge tone={STATUS_BY_ID[student.status].tone}>
                                  {STATUS_BY_ID[student.status].label}
                                </Badge>
                              </td>
                              <td className="px-4 py-3 text-ink-muted">
                                {student.slot
                                  ? `${formatSlotRange(student.slot)} · ${student.slot.adminName}`
                                  : '—'}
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
