import { Card } from './Card'
import { EvaluationCard } from './EvaluationCard'

// The two evaluations, in the order a student meets them. The maxima are only
// needed for the pending state, where there is no evaluation object to read
// them from.
const REVIEWS = [
  { id: 'midPoint', title: 'Mid-Point Review Presentation', maxTotal: 50 },
  { id: 'final', title: 'Final Review Presentation', maxTotal: 70 },
]

function DetailRow({ label, value }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium break-words text-ink">{value || '—'}</dd>
    </div>
  )
}

// Shared by the student's own profile and the admin's view of any student, so
// both surfaces show identical information and cannot drift apart.
export function StudentProfileView({ profile }) {
  return (
    <div className="space-y-6">
      <Card>
        <dl className="grid gap-4 sm:grid-cols-2">
          <DetailRow label="Name" value={profile.name} />
          <DetailRow label="User ID" value={profile.userId} />
          <DetailRow label="Enrollment No" value={profile.enrollmentNo} />
          <DetailRow label="Email" value={profile.email} />
        </dl>
      </Card>

      {REVIEWS.map((review) => (
        <EvaluationCard
          key={review.id}
          title={review.title}
          evaluation={profile.evaluations?.[review.id] ?? null}
          maxTotal={review.maxTotal}
        />
      ))}
    </div>
  )
}
