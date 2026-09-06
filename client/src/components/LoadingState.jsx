export function LoadingState({ label = 'Loading...' }) {
  return (
    <div className="flex items-center gap-3 px-6 py-12 text-sm text-ink-muted" role="status">
      <span
        aria-hidden="true"
        className="size-4 animate-spin rounded-full border-2 border-border border-t-brand"
      />
      {label}
    </div>
  )
}
