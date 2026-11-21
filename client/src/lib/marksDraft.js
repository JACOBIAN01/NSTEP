// Unsaved marks typed on a slot's roster, kept in this browser so a reload or
// a step back does not throw them away. Save needs every student marked, so an
// examiner holds the first students' marks in the page until the last viva in
// the hour ends. This is a convenience only: the Sheet stays the record, and a
// draft is dropped as soon as a save succeeds.

const EMPTY = { edits: {}, attendanceEdits: {} }

export function marksDraftKey(slotId, evaluationId) {
  return `nstep:marks-draft:${slotId}:${evaluationId}`
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

// Storage can be missing or throw (private windows, blocked site data), and a
// stored value can be anything, so every failure reads as "no draft".
export function loadMarksDraft(storage, slotId, evaluationId) {
  if (!storage || !slotId || !evaluationId) return EMPTY

  try {
    const parsed = JSON.parse(storage.getItem(marksDraftKey(slotId, evaluationId)) ?? 'null')
    if (!isPlainObject(parsed)) return EMPTY

    return {
      edits: isPlainObject(parsed.edits) ? parsed.edits : {},
      attendanceEdits: isPlainObject(parsed.attendanceEdits) ? parsed.attendanceEdits : {},
    }
  } catch {
    return EMPTY
  }
}

// An empty draft removes the key, so a saved roster leaves nothing behind.
export function saveMarksDraft(storage, slotId, evaluationId, draft) {
  if (!storage || !slotId || !evaluationId) return

  const key = marksDraftKey(slotId, evaluationId)
  const empty =
    Object.keys(draft.edits).length === 0 && Object.keys(draft.attendanceEdits).length === 0

  try {
    if (empty) {
      storage.removeItem(key)
    } else {
      storage.setItem(key, JSON.stringify(draft))
    }
  } catch {
    // Full or blocked storage: the marks are still on screen, just not kept.
  }
}

export function browserStorage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
