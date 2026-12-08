import { Card } from './Card'
import { Badge } from './Badge'
import { formatBookedAt } from '../lib/format'

// One evaluation's breakdown. `evaluation` is null until someone has been
// marked, which is why an unmarked review renders a pending state rather than a
// row of zeroes. `submissionLink` is independent of that — a student can
// submit their presentation before anyone has evaluated them. `reviva` marks a
// student who was absent and rebooked; maxTotal then already reflects any
// deduction.
export function EvaluationCard({ title, evaluation, maxTotal, submissionLink, reviva = false }) {
  return (
    <Card padded={false} className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-5 py-4">
        <h2 className="text-title font-semibold text-ink">{title}</h2>
        {reviva && (
          <Badge tone="full" className="ml-auto">
            Previously absent · Rebooked
          </Badge>
        )}
        {evaluation ? (
          <Badge tone="booked" className={reviva ? '' : 'ml-auto'}>
            {evaluation.total} / {evaluation.maxTotal}
          </Badge>
        ) : (
          <Badge tone="closed" className={reviva ? '' : 'ml-auto'}>
            Not yet evaluated
          </Badge>
        )}
      </div>

      {submissionLink && (
        <a
          href={submissionLink}
          target="_blank"
          rel="noreferrer"
          className="block border-b border-border px-5 py-2.5 text-sm font-medium text-brand transition duration-200 ease-smooth hover:text-brand-hover"
        >
          View submission →
        </a>
      )}

      {evaluation ? (
        <>
          <ul className="divide-y divide-border">
            {evaluation.criteria.map((criterion) => (
              <li
                key={criterion.key}
                className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3"
              >
                <span className="text-sm text-ink">{criterion.label}</span>
                <span className="ml-auto text-sm font-medium text-ink">
                  {criterion.score ?? '—'}
                  <span className="text-ink-muted"> / {criterion.max}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="border-t border-border bg-surface-subtle/40 px-5 py-3 text-xs text-ink-muted">
            Marked {formatBookedAt(evaluation.markedAt)}
          </p>
        </>
      ) : (
        <p className="px-5 py-6 text-sm text-ink-muted">
          This review has not been assessed yet. Marks appear here once your examiner submits
          them, out of {maxTotal} in total.
        </p>
      )}
    </Card>
  )
}
