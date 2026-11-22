import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { Button } from './Button'

const linkClass = ({ isActive }) =>
  `rounded-control px-3 py-1.5 text-sm transition duration-200 ease-smooth ${
    isActive
      ? 'bg-surface-subtle font-semibold text-brand'
      : 'text-ink-muted hover:bg-surface-subtle hover:text-brand'
  }`

// Renders the application chrome only — pages keep control of their own content
// container, since the admin grid needs far more width than the student views.
export function AppShell({ title, links, identity, banner, onLogout, children }) {
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await onLogout()
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className="min-h-screen">
      {/* Translucent and blurred so content scrolling underneath stays hinted
          at rather than clipping abruptly at the edge. */}
      <header className="sticky top-0 z-10 border-b border-border bg-surface/80 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <span className="text-sm font-semibold tracking-tight text-ink">{title}</span>

          <nav aria-label={title} className="flex flex-wrap items-center gap-1">
            {links.map((link) => (
              <NavLink key={link.to} to={link.to} className={linkClass}>
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            {/* Before the identity, and never hidden: a countdown to something
                imminent outranks knowing which account you are signed in as. */}
            {banner}
            {identity && (
              <span className="hidden text-xs text-ink-muted sm:inline">
                Signed in as <span className="font-medium text-ink">{identity}</span>
              </span>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              loading={loggingOut}
              loadingLabel="Logging out..."
            >
              Log Out
            </Button>
          </div>
        </div>
      </header>

      {children}
    </div>
  )
}
