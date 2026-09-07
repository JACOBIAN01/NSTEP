// Shared by VivaBar and MyBookings: a link once the window is open, a
// disabled lookalike while it's coming up, and nothing otherwise — the same
// pill either way, so the two surfaces never drift on what "Join Meet" looks
// like.
export function MeetLinkPill({ meetLink, phase }) {
  if (!meetLink) {
    return null
  }

  if (phase === 'open') {
    return (
      <a
        href={meetLink}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-full bg-success-soft px-3 py-1 text-xs font-semibold whitespace-nowrap text-success transition duration-200 ease-smooth hover:bg-success-soft/70"
      >
        Join Meet
      </a>
    )
  }

  if (phase === 'soon') {
    return (
      <span
        aria-disabled="true"
        title="Available once your window opens"
        className="rounded-full bg-surface-subtle px-3 py-1 text-xs font-semibold whitespace-nowrap text-ink-muted"
      >
        Join Meet
      </span>
    )
  }

  return null
}
