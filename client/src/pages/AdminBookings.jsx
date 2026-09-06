import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { LoadingState } from '../components/LoadingState'
import { formatSlotRange, formatBookedAt } from '../lib/format'

export function AdminBookings() {
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get('/admin/bookings')
      .then((data) => setBookings(data.bookings))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return <LoadingState label="Loading bookings..." />
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Bookings"
        description={
          bookings.length > 0
            ? `${bookings.length} booking${bookings.length === 1 ? '' : 's'} across all released slots.`
            : 'Every booking across all released slots.'
        }
      />

      {error && (
        <p role="alert" className="mb-4 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {bookings.length === 0 ? (
        <EmptyState
          title="No bookings yet"
          description="Bookings appear here as soon as students claim released slots."
        />
      ) : (
        <Card padded={false} className="overflow-hidden">
          {/* Its own scroll container, so a narrow viewport scrolls the table
              rather than the whole page (ui-ux rule 25). */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-subtle/60">
                <tr>
                  <th className="px-4 py-3 font-medium text-ink-muted">Student</th>
                  <th className="px-4 py-3 font-medium text-ink-muted">Slot</th>
                  <th className="px-4 py-3 font-medium text-ink-muted">Booked At</th>
                  <th className="px-4 py-3 text-right font-medium text-ink-muted">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {bookings.map((b) => (
                  <tr key={b.id} className="transition duration-200 ease-smooth hover:bg-surface-subtle/40">
                    <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">
                      {b.studentUsername}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-ink">{formatSlotRange(b.slot)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-ink-muted">
                      {formatBookedAt(b.bookedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end">
                        {b.slot ? (
                          <Link to={`/admin/slots/${b.slot.id}/roster`}>
                            <Button variant="ghost" size="sm">
                              Show Details
                            </Button>
                          </Link>
                        ) : (
                          <span className="text-xs text-ink-muted">Slot removed</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </main>
  )
}
