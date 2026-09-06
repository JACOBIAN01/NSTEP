// Never a blank region: says what is missing and, where it helps, what happens
// next (ui-ux rule 22).
export function EmptyState({ title, description, action }) {
  return (
    <div className="rounded-card border border-dashed border-border bg-surface/60 px-6 py-12 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}
