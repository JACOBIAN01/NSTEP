import { useId } from 'react'

// Wraps the label/input/error pattern both login forms duplicate. The label is
// always rendered — placeholder text is never the only label (ui-ux rule 11).
export function Field({ label, description, error, className = '', ...inputProps }) {
  const generatedId = useId()
  const id = inputProps.id ?? generatedId
  const descriptionId = description ? `${id}-description` : undefined
  const errorId = error ? `${id}-error` : undefined

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      <input
        {...inputProps}
        id={id}
        aria-invalid={error ? true : undefined}
        // Points at both when both are present, so a reader gets the hint and
        // the failure rather than only one of them.
        aria-describedby={[descriptionId, errorId].filter(Boolean).join(' ') || undefined}
        className={`w-full rounded-control border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-brand-hover/30 ${
          error ? 'border-danger focus:border-danger' : 'border-border focus:border-brand-hover'
        }`}
      />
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
