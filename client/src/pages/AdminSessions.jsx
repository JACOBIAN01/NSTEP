import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { Button } from '../components/Button'
import { Badge } from '../components/Badge'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { LoadingState } from '../components/LoadingState'
import { formatDate, formatHour } from '../lib/format'

const ALL_DATES = 'all'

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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [date, setDate] = useState(ALL_DATES)
  const [query, setQuery] = useState('')

  useEffect(() => {
    api
      .get('/admin/sessions')
      .then((data) => setSessions(data.sessions))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  // Only the dates that actually have sessions, so the filter cannot select an
  // empty result by mistake.
  const dates = useMemo(
    () => [...new Set(sessions.map((s) => s.slot.date))].sort(),
    [sessions],
  )

  const visible = useMemo(
    () =>
      sessions.filter(
        (session) =>
          (date === ALL_DATES || session.slot.date === date) && matchesQuery(session, query.trim()),
      ),
    [sessions, date, query],
  )

  if (loading) {
    return <LoadingState label="Loading sessions..." />
  }

  const filtering = date !== ALL_DATES || query.trim() !== ''

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Booked Sessions"
        description={
          sessions.length > 0
            ? `${sessions.length} session${sessions.length === 1 ? '' : 's'} with bookings. Open one to record marks.`
            : 'Sessions appear here once students book a released slot.'
        }
      />

      {error && (
        <p role="alert" className="mb-4 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {sessions.length === 0 ? (
        !error && (
          <EmptyState
            title="No bookings yet"
            description="Sessions appear here as soon as students claim released slots."
          />
        )
      ) : (
        <>
          <Card className="mb-4">
            <div className="flex flex-wrap items-end gap-4">
              <div className="min-w-56 flex-1">
                <label htmlFor="session-search" className="mb-1.5 block text-sm font-medium text-ink">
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
                  className="rounded-control border border-border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none"
                >
                  <option value={ALL_DATES}>All dates</option>
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {formatDate(d)}
                    </option>
                  ))}
                </select>
              </div>

              {filtering && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setQuery('')
                    setDate(ALL_DATES)
                  }}
                >
                  Clear
                </Button>
              )}
            </div>

            {filtering && (
              <p role="status" className="mt-3 text-sm text-ink-muted">
                Showing {visible.length} of {sessions.length} sessions.
              </p>
            )}
          </Card>

          {visible.length === 0 ? (
            <EmptyState
              title="No sessions match those filters"
              description="Try a different date, or clear the search to see every session."
            />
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
                      <th className="px-4 py-3 font-medium text-ink-muted">Students</th>
                      <th className="px-4 py-3 text-right font-medium text-ink-muted">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visible.map((session) => (
                      <tr
                        key={session.slot.id}
                        className="transition duration-200 ease-smooth hover:bg-surface-subtle/40"
                      >
                        <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">
                          {formatDate(session.slot.date)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-ink">
                          {formatHour(session.slot.startHour)} - {formatHour(session.slot.endHour)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={session.studentCount >= 5 ? 'full' : 'booked'}>
                              {session.studentCount}/5
                            </Badge>
                            <span className="text-ink">
                              {session.students
                                .map((s) => s.name || s.userId)
                                .join(', ')}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end">
                            <Link to={`/admin/slots/${session.slot.id}/roster`}>
                              <Button variant="ghost" size="sm">
                                Show Details
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </main>
  )
}
