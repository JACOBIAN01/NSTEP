// Shared by Button and by links styled as buttons. Kept out of Button.jsx so
// that file exports only a component.
export const base =
  'inline-flex items-center justify-center gap-2 rounded-control font-medium transition ' +
  'duration-200 ease-smooth focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-brand-hover disabled:cursor-not-allowed disabled:opacity-50'

export const variants = {
  primary: 'bg-brand text-white shadow-card hover:bg-brand-hover active:scale-[0.98]',
  secondary:
    'border border-border bg-surface text-brand shadow-card hover:border-border-strong hover:bg-surface-subtle active:scale-[0.98]',
  destructive: 'bg-danger text-white shadow-card hover:brightness-110 active:scale-[0.98]',
  ghost: 'text-ink-muted hover:bg-surface-subtle hover:text-brand',
}

export const sizes = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
  lg: 'px-5 py-2.5 text-base',
}

// For a link that should look like a button, so it is never a button nested
// inside a link (two interactive elements for one action).
export function buttonClassName({ variant = 'primary', size = 'md', className = '' } = {}) {
  return `${base} ${variants[variant]} ${sizes[size]} ${className}`
}
