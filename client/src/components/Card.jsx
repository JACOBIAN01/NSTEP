// Depth comes from the shadow, not a heavy border — one hairline keeps the
// edge crisp on the off-white canvas without boxing the content in.
export function Card({ padded = true, className = '', children, ...props }) {
  return (
    <div
      className={`rounded-card border border-border bg-surface shadow-card ${padded ? 'p-5' : ''} ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}
