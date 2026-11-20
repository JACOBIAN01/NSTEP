import { base, variants, sizes } from './buttonStyles'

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
