// Pure helpers for the admin Sessions list. Extension-qualified imports, like
// sessionStatus.js, because Node's test runner loads this file directly.

export const ALL = 'all'

// The evaluation an admin most likely wants: the one with the latest session.
export function defaultEvaluationId(sessions, evaluations) {
  const latest = sessions.reduce(
    (found, session) =>
      session.slot.evaluationId && (!found || session.slot.date > found.slot.date)
        ? session
        : found,
    null,
  )

  return latest?.slot.evaluationId ?? evaluations[0]?.id ?? ''
}

// Today when there is anything on today, otherwise every date.
export function defaultDate(sessions, today) {
  return sessions.some((session) => session.slot.date === today) ? today : ALL
}

// How many of the given sessions are in each status.
export function summarize(statusById, ids) {
  const counts = { ongoing: 0, next: 0, scheduled: 0, done: 0, unmarked: 0 }

  for (const id of ids) {
    const status = statusById.get(id)
    if (status in counts) counts[status] += 1
  }

  return counts
}

const ENDED = new Set(['done', 'unmarked'])

// One student's state for display: what was recorded, or that it is still
// missing once the session has ended. Null while there is nothing to report.
export function studentMarkState(student, evaluationId, sessionStatus) {
  if (!ENDED.has(sessionStatus) || !student.inDirectory) {
    return null
  }

  const attendance = student.attendance?.[evaluationId] ?? null

  if (attendance === 'Present') return 'present'
  if (attendance === 'Absent') return 'absent'
  return 'pending'
}

// IST calendar date for an instant, matching how slot dates are stored.
export function istDate(epochMs) {
  return new Date(epochMs + 330 * 60 * 1000).toISOString().slice(0, 10)
}
