// The label always carries the meaning; the tone only reinforces it (ui-ux
// rule 23). Each tone has a sensible default role, but a call site that
// intentionally departs from it (e.g. a non-blocking danger-toned note) can
// still override it.
const TONES = {
  danger: { className: 'bg-danger-soft text-danger', defaultRole: 'alert' },
  success: { className: 'bg-success-soft text-success', defaultRole: 'status' },
  warning: { className: 'bg-warning-soft text-warning', defaultRole: 'status' },
}

export function Alert({ tone = 'danger', role, padding = 'px-4 py-3', className = '', children }) {
  const { className: toneClassName, defaultRole } = TONES[tone]

  return (
    <p role={role ?? defaultRole} className={`rounded-control ${padding} text-sm ${toneClassName} ${className}`}>
      {children}
    </p>
  )
}
