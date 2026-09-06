const base =
  'inline-flex items-center justify-center gap-2 rounded-control font-medium transition ' +
  'duration-200 ease-smooth focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-brand-hover disabled:cursor-not-allowed disabled:opacity-50'

const variants = {
  primary: 'bg-brand text-white shadow-card hover:bg-brand-hover active:scale-[0.98]',
  secondary:
    'border border-border bg-surface text-brand shadow-card hover:border-border-strong hover:bg-surface-subtle active:scale-[0.98]',
  destructive: 'bg-danger text-white shadow-card hover:brightness-110 active:scale-[0.98]',
  ghost: 'text-ink-muted hover:bg-surface-subtle hover:text-brand',
}

const sizes = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
  lg: 'px-5 py-2.5 text-base',
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingLabel,
  disabled,
  className = '',
  children,
  ...props
}) {
  return (
    <button
      type="button"
      // A loading button must not accept a second click, so loading implies disabled.
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading ? (loadingLabel ?? children) : children}
    </button>
  )
}
