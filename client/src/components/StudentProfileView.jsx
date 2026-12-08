import { useState } from 'react'
import { Card } from './Card'
import { EvaluationCard } from './EvaluationCard'
import { SubmissionLinkForm } from './SubmissionLinkForm'

// The two evaluations, in the order a student meets them. The maxima are only
// needed for the pending state, where there is no evaluation object to read
// them from.
const REVIEWS = [
  { id: 'midPoint', title: 'Mid-Point Review Presentation', formLabel: 'Mid-Point presentation link', maxTotal: 50 },
  { id: 'final', title: 'Final Review Presentation', formLabel: 'Final presentation link', maxTotal: 70 },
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
// both surfaces show identical information and cannot drift apart. `editable`
// is the one difference: only the student's own view lets them set their own
// submission link, so the admin's read-only view leaves it out entirely.
export function StudentProfileView({ profile, editable = false }) {
  const [links, setLinks] = useState(profile.submissionLinks ?? {})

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
        <div key={review.id} className="space-y-3">
          <EvaluationCard
            title={review.title}
            evaluation={profile.evaluations?.[review.id] ?? null}
            maxTotal={profile.revivas?.[review.id]?.maxTotal ?? review.maxTotal}
            reviva={Boolean(profile.revivas?.[review.id])}
            submissionLink={links[review.id] ?? null}
          />
          {editable && (
            <SubmissionLinkForm
              evaluationId={review.id}
              label={review.formLabel}
              initialLink={links[review.id] ?? ''}
              onSaved={(link) => setLinks((prev) => ({ ...prev, [review.id]: link }))}
            />
          )}
        </div>
      ))}
    </div>
  )
}
