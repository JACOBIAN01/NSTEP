// Each tone pairs a tint with readable text. The label always carries the
// meaning too, so status is never conveyed by colour alone (ui-ux rule 15).
const tones = {
  open: 'bg-success-soft text-success',
  full: 'bg-warning-soft text-warning',
  closed: 'bg-surface-subtle text-ink-muted',
  booked: 'bg-brand/10 text-brand',
  danger: 'bg-danger-soft text-danger',
}

export function Badge({ tone = 'closed', children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  )
}
