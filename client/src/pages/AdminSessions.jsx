import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { Button } from '../components/Button'
import { buttonClassName } from '../components/buttonStyles'
import { Badge } from '../components/Badge'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { SessionsSkeleton } from '../components/PageSkeletons'
import { Alert } from '../components/Alert'
import { formatDate, formatSlotTimes, formatOccupancy, SLOT_CAPACITY } from '../lib/format'
import { useTicker } from '../lib/useTicker'
import {
  statusesFor,
  statusTickIntervalFor,
  markedStateOfSession,
  STATUS_LABELS,
} from '../lib/sessionStatus'
import {
  ALL,
  defaultEvaluationId,
  defaultDate,
  summarize,
  studentMarkState,
  istDate,
} from '../lib/sessionsView'

// A tinted row needs its own hover, or the plain hover fill wins on hover and a
// live session turns grey under the pointer.
const ROW_CLASS = {
  ongoing: 'bg-success-soft/60 hover:bg-success-soft',
  next: 'bg-warning-soft/60 hover:bg-warning-soft',
  unmarked: 'bg-danger-soft/60 hover:bg-danger-soft',
  done: 'bg-surface-subtle/50 hover:bg-surface-subtle',
  scheduled: 'hover:bg-surface-subtle/40',
  unknown: 'hover:bg-surface-subtle/40',
}

// Reuses the existing Badge tones rather than adding lookalikes. `scheduled`
// and `done` share a tone deliberately — the word and the row tint separate
// them, and the label is what carries the meaning (ui-ux rule 15).
const BADGE_TONE = {
  ongoing: 'open',
  next: 'full',
  unmarked: 'danger',
  done: 'closed',
  scheduled: 'closed',
}

// Once a session has started, its slot no longer accepts bookings, so the
// occupancy badge gives way to Closed (the count stays as plain text).
const HAS_STARTED = { ongoing: true, done: true, unmarked: true }

// In working order for viva day: what is running, what is next, what needs marks.
const SUMMARY_ORDER = ['ongoing', 'next', 'unmarked', 'scheduled', 'done']

const STUDENT_STATE_LABEL = { present: 'Present', absent: 'Absent', pending: 'Marks pending' }

const SELECT_CLASS =
  'rounded-control border border-border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none'

function matchesQuery(session, query) {
  if (query === '') {
    return true
  }

  const needle = query.toLowerCase()

  // Searching finds the session containing the student, which is the question
  // behind the search — "when is this student being examined?" — rather than a
  // literal row match.
  return session.students.some(
    (student) =>
      student.name.toLowerCase().includes(needle) || student.userId.toLowerCase().includes(needle),
  )
}

export function AdminSessions() {
  const [sessions, setSessions] = useState([])
  const [evaluations, setEvaluations] = useState([])
  const [evaluationId, setEvaluationId] = useState('')
  const [clockOffsetMs, setClockOffsetMs] = useState(0)
  // Today in IST by the server's clock, fixed at load so rendering stays pure.
  const [today, setToday] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [date, setDate] = useState(ALL)
  const [statusFilter, setStatusFilter] = useState(ALL)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let active = true

    Promise.all([api.get('/admin/sessions'), api.get('/admin/rubrics')])
      .then(([list, rubrics]) => {
        if (!active) return
        const offset = list.now ? Date.parse(list.now) - Date.now() : 0
        const chosen = defaultEvaluationId(list.sessions, rubrics.evaluations)
        const todayIST = istDate(Date.now() + offset)

        setSessions(list.sessions)
        setEvaluations(rubrics.evaluations)
        setClockOffsetMs(offset)
        setEvaluationId(chosen)
        setToday(todayIST)
        setDate(
          defaultDate(
            list.sessions.filter((session) => session.slot.evaluationId === chosen),
            todayIST,
          ),
        )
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

  const evaluationSessions = useMemo(
    () => sessions.filter((session) => session.slot.evaluationId === evaluationId),
    [sessions, evaluationId],
  )

  // Statuses come from every session of this evaluation, never the filtered
  // subset: "next" is a fact about the schedule, and computing it over a
  // filtered list would paint amber on a session that is not next at all. Each
  // session is judged against its own evaluation's marks.
  const { statusById } = useTicker((reading) => {
    const now = reading + clockOffsetMs
    const { byId: statusById, nextBoundaryMs } = statusesFor(
      evaluationSessions.map((session) => ({
        id: session.slot.id,
        startsAt: session.slot.startsAt,
        endsAt: session.slot.endsAt,
        marked: markedStateOfSession(session, session.slot.evaluationId),
      })),
      now,
    )

    return { statusById, intervalMs: statusTickIntervalFor({ nextBoundaryMs }) }
  })

  // Only the dates that actually have sessions, so the filter cannot select an
  // empty result by mistake.
  const dates = useMemo(
    () => [...new Set(evaluationSessions.map((s) => s.slot.date))].sort(),
    [evaluationSessions],
  )

  const visible = evaluationSessions.filter(
    (session) =>
      (date === ALL || session.slot.date === date) &&
      (statusFilter === ALL || statusById.get(session.slot.id) === statusFilter) &&
      matchesQuery(session, query.trim()),
  )

  if (loading) {
    return <SessionsSkeleton />
  }

  const counts = summarize(
    statusById,
    evaluationSessions.map((session) => session.slot.id),
  )
  const nextSession = evaluationSessions.find(
    (session) => statusById.get(session.slot.id) === 'next',
  )
  const filtering = date !== ALL || statusFilter !== ALL || query.trim() !== ''

  function handleEvaluationChange(event) {
    const chosen = event.target.value
    setEvaluationId(chosen)
    setStatusFilter(ALL)
    setDate(
      defaultDate(
        sessions.filter((session) => session.slot.evaluationId === chosen),
        today,
      ),
    )
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Booked Sessions"
        description={
          sessions.length > 0
            ? 'Sessions with bookings, one evaluation at a time. Open one to record marks.'
            : 'Sessions appear here once students book a released slot.'
        }
      />

      {error && <Alert className="mb-4">{error}</Alert>}

      {sessions.length === 0 ? (
        !error && (
          <EmptyState
            title="No bookings yet"
            description="Sessions appear here as soon as students claim released slots."
          />
        )
      ) : (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label
                  htmlFor="session-evaluation"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Evaluation
                </label>
                <select
                  id="session-evaluation"
                  value={evaluationId}
                  onChange={handleEvaluationChange}
                  className={SELECT_CLASS}
                >
                  {evaluations.map((evaluation) => (
                    <option key={evaluation.id} value={evaluation.id}>
                      {evaluation.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-56 flex-1">
                <label
                  htmlFor="session-search"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Search student
                </label>
                <input
                  id="session-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Name or User ID"
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth placeholder:text-ink-muted/70 focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="session-date" className="mb-1.5 block text-sm font-medium text-ink">
                  Date
                </label>
                <select
                  id="session-date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={SELECT_CLASS}
                >
                  <option value={ALL}>All dates</option>
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {d === today ? `Today, ${formatDate(d)}` : formatDate(d)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="session-status"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Status
                </label>
                <select
                  id="session-status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={SELECT_CLASS}
                >
                  <option value={ALL}>All statuses</option>
                  {SUMMARY_ORDER.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>

              {filtering && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setQuery('')
                    setDate(ALL)
                    setStatusFilter(ALL)
                  }}
                >
                  Clear
                </Button>
              )}
            </div>

            {filtering && (
              <p role="status" className="mt-3 text-sm text-ink-muted">
                Showing {visible.length} of {evaluationSessions.length} sessions.
              </p>
            )}
          </Card>

          {evaluationSessions.length > 0 && (
            // Across every date of this evaluation, so "Next" and the marks
            // still owed are true for the whole schedule, whatever is filtered.
            <Card>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5">
                {SUMMARY_ORDER.map((status) => (
                  <div key={status}>
                    <dt className="text-xs text-ink-muted">{STATUS_LABELS[status]}</dt>
                    <dd
                      className={`text-title font-semibold ${
                        status === 'unmarked' && counts.unmarked > 0 ? 'text-danger' : 'text-ink'
                      }`}
                    >
                      {counts[status]}
                    </dd>
                    {status === 'next' && nextSession && (
                      <dd className="mt-0.5 text-xs text-ink-muted">
                        {formatSlotTimes(nextSession.slot)}, {formatDate(nextSession.slot.date)}
                      </dd>
                    )}
                  </div>
                ))}
              </dl>
            </Card>
          )}

          {visible.length === 0 ? (
            filtering || evaluationSessions.length > 0 ? (
              <EmptyState
                title="No sessions match those filters"
                description="Try a different date or status, or clear the filters to see every session."
              />
            ) : (
              <EmptyState
                title="No sessions for this evaluation yet"
                description="Sessions appear here as soon as students book its slots."
              />
            )
          ) : (
            <Card padded={false} className="overflow-hidden">
              {/* Its own scroll container, so a narrow viewport scrolls the table
                  rather than the whole page (ui-ux rule 25). */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-subtle/60">
                    <tr>
                      <th className="px-4 py-3 font-medium text-ink-muted">Date</th>
                      <th className="px-4 py-3 font-medium text-ink-muted">Time</th>
                      <th className="px-4 py-3 font-medium text-ink-muted">Status</th>
                      <th className="px-4 py-3 font-medium text-ink-muted">Students</th>
                      <th className="px-4 py-3 text-right font-medium text-ink-muted">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visible.map((session) => {
                      const status = statusById.get(session.slot.id) ?? 'unknown'

                      return (
                        <tr
                          key={session.slot.id}
                          className={`transition duration-200 ease-smooth ${ROW_CLASS[status]}`}
                        >
                          <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">
                            {formatDate(session.slot.date)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-ink">
                            {formatSlotTimes(session.slot)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {STATUS_LABELS[status] && (
                              <Badge tone={BADGE_TONE[status]}>{STATUS_LABELS[status]}</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              {HAS_STARTED[status] ? (
                                <>
                                  <Badge tone="closed">Closed</Badge>
                                  <span className="text-xs text-ink-muted">
                                    {formatOccupancy(session.studentCount)}
                                  </span>
                                </>
                              ) : (
                                <Badge
                                  tone={session.studentCount >= SLOT_CAPACITY ? 'full' : 'booked'}
                                >
                                  {formatOccupancy(session.studentCount)}
                                </Badge>
                              )}
                            </div>
                            <ul className="mt-1.5 space-y-0.5">
                              {session.students.map((student) => {
                                const state = studentMarkState(
                                  student,
                                  session.slot.evaluationId,
                                  status,
                                )

                                return (
                                  <li key={student.userId} className="text-ink">
                                    {student.name || student.userId}
                                    {state && (
                                      <span
                                        className={`ml-1.5 text-xs ${state === 'pending' ? 'text-danger' : 'text-ink-muted'}`}
                                      >
                                        · {STUDENT_STATE_LABEL[state]}
                                      </span>
                                    )}
                                  </li>
                                )
                              })}
                            </ul>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end">
                              <Link
                                to={`/admin/slots/${session.slot.id}/roster`}
                                className={buttonClassName({ variant: 'ghost', size: 'sm' })}
                              >
                                Show Details
                              </Link>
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
        </div>
      )}
    </main>
  )
}
