import { useId } from 'react'

// Wraps the label/input/error pattern both login forms duplicate. The label is
// always rendered — placeholder text is never the only label (ui-ux rule 11).
export function Field({ label, description, error, action, className = '', ...inputProps }) {
  const generatedId = useId()
  const id = inputProps.id ?? generatedId
  const descriptionId = description ? `${id}-description` : undefined
  const errorId = error ? `${id}-error` : undefined

  const input = (
    <input
      {...inputProps}
      id={id}
      aria-invalid={error ? true : undefined}
      // Points at both when both are present, so a reader gets the hint and
      // the failure rather than only one of them.
      aria-describedby={[descriptionId, errorId].filter(Boolean).join(' ') || undefined}
      className={`rounded-control border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-brand-hover/30 ${
        action ? 'w-full sm:min-w-0 sm:flex-1' : 'w-full'
      } ${error ? 'border-danger focus:border-danger' : 'border-border focus:border-brand-hover'}`}
    />
  )

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      {action ? (
        // Keeps the action button aligned with the input itself, not with
        // the description below — a sibling row wrapping the whole Field
        // would align against the description's baseline instead.
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {input}
          {action}
        </div>
      ) : (
        input
      )}
      {description && !error && (
        <p id={descriptionId} className="mt-1.5 text-xs text-ink-muted">
          {description}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
