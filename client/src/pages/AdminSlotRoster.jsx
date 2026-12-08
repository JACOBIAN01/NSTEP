import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { api } from '../lib/api'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { buttonClassName } from '../components/buttonStyles'
import { EmptyState } from '../components/EmptyState'
import { RosterSkeleton } from '../components/PageSkeletons'
import { Alert } from '../components/Alert'
import { formatSlotRange, formatBookedAt, MINUTES_PER_STUDENT } from '../lib/format'
import { useTicker } from '../lib/useTicker'
import { loadMarksDraft, saveMarksDraft, browserStorage } from '../lib/marksDraft'
import { statusesFor, statusTickIntervalFor, STATUS_LABELS } from '../lib/sessionStatus'
import { evaluationToMark } from '../lib/reviva'

// Blank rather than 0, so a criterion nobody has scored yet is distinguishable
// from one deliberately awarded nothing. Submit stays blocked until all are set.
function emptyScores(criteria) {
  return Object.fromEntries(criteria.map((c) => [c.key, '']))
}

function scoresFromEvaluation(evaluation, criteria) {
  if (!evaluation) {
    return emptyScores(criteria)
  }

  return Object.fromEntries(
    criteria.map((c) => {
      const existing = evaluation.criteria.find((e) => e.key === c.key)
      return [c.key, Number.isFinite(existing?.score) ? String(existing.score) : '']
    }),
  )
}

// A coloured left edge rather than a tinted surface, so the number inputs keep
// full contrast and four stacked cards do not read as a wash of colour. Every
// status carries border-l-4, so a card does not shift sideways when its status
// changes mid-session.
const EDGE_CLASS = {
  ongoing: 'border-l-4 border-l-success',
  next: 'border-l-4 border-l-warning',
  done: 'border-l-4 border-l-border-strong',
  scheduled: 'border-l-4 border-l-border',
  unknown: 'border-l-4 border-l-border',
}

const BADGE_TONE = {
  ongoing: 'open',
  next: 'full',
  done: 'closed',
  scheduled: 'booked',
  unknown: 'booked',
}

function ConfirmRemoveDialog({ student, laterCount, removing, error, onCancel, onConfirm }) {
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="remove-booking-title"
        className="w-full max-w-md rounded-card border border-border bg-surface p-6 shadow-overlay"
      >
        <h2 id="remove-booking-title" className="text-title font-semibold text-ink">
          Remove this student from the session?
        </h2>
        <p className="mt-2 text-sm font-medium text-ink">
          {student.name || student.userId} · {student.viva.startLabel} - {student.viva.endLabel}
        </p>
        <p className="mt-1 text-sm text-ink-muted">
          They can then book another slot in the same release. This cannot be undone.
        </p>
        {laterCount > 0 && (
          // The windows are derived from booking order, so removing someone
          // pulls everyone behind them earlier. The admin has to know, because
          // those students have already been shown their old time.
          <p className="mt-2 text-sm text-warning">
            {laterCount} student{laterCount === 1 ? '' : 's'} after them will move{' '}
            {MINUTES_PER_STUDENT} minutes earlier. Tell them their new time.
          </p>
        )}

        {error && (
          <Alert padding="px-3 py-2" className="mt-4">
            {error}
          </Alert>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={removing}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            loading={removing}
            loadingLabel="Removing..."
            autoFocus
          >
            Remove Student
          </Button>
        </div>
      </div>
    </div>
  )
}

function StudentMarksCard({
  student,
  status,
  criteria,
  scores,
  absent,
  released,
  togglingRelease,
  submissionLink,
  onChange,
  onAttendanceChange,
  onRemove,
  onToggleRelease,
  onFreeEvaluation,
  freeingEvaluation,
  reviva,
  freed,
  disabled,
}) {
  const complete = absent || criteria.every((c) => scores[c.key] !== '' && scores[c.key] !== undefined)
  const total = absent ? 0 : criteria.reduce((sum, c) => sum + (Number(scores[c.key]) || 0), 0)
  const fullTotal = criteria.reduce((sum, c) => sum + c.max, 0)
  const maxTotal = reviva?.maxTotal ?? fullTotal
  const overCap = Boolean(reviva) && total > maxTotal
  // A freed booking is marked on the student's new slot, never here.
  const inputsDisabled = disabled || freed

  return (
    <Card className={EDGE_CLASS[status]}>
      <div className="mb-4 flex flex-wrap items-start gap-x-3 gap-y-2">
        <div>
          <h3 className="font-medium text-ink">
            {student.name || <span className="text-ink-muted">Not in the student directory</span>}
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            {student.userId}
            {student.enrollmentNo && ` · ${student.enrollmentNo}`} · booked{' '}
            {formatBookedAt(student.bookedAt)}
          </p>
          {reviva && maxTotal < fullTotal && (
            <p className="mt-0.5 text-xs text-ink-muted">
              Marked out of {maxTotal} ({fullTotal - maxTotal}-mark deduction for the missed viva).
            </p>
          )}
          {freed && (
            <p className="mt-0.5 text-xs text-ink-muted">
              Freed for rebooking. Mark this student on their new slot.
            </p>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {/* One pill, not two: the window and its status read as a single
              fact, and the word is what carries the meaning (ui-ux rule 15). */}
          <Badge tone={BADGE_TONE[status]}>
            {student.viva.startLabel} - {student.viva.endLabel}
            {STATUS_LABELS[status] && ` · ${STATUS_LABELS[status]}`}
          </Badge>
          {reviva && <Badge tone="full">Previously absent · Rebooked</Badge>}
          {freed && <Badge tone="closed">Freed for rebooking</Badge>}
          {absent && <Badge tone="danger">Absent</Badge>}
          {student.inDirectory && (
            <>
              <Badge tone={released ? 'booked' : 'closed'}>{released ? 'Released' : 'On hold'}</Badge>
              <Button
                variant="ghost"
                size="sm"
                onClick={onToggleRelease}
                loading={togglingRelease}
                loadingLabel={released ? 'Holding...' : 'Releasing...'}
                disabled={disabled}
              >
                {released ? 'Hold' : 'Release'}
              </Button>
              <Link
                to={`/admin/students/${student.userId}`}
                className={buttonClassName({ variant: 'ghost', size: 'sm' })}
              >
                Profile
              </Link>
              {submissionLink && (
                <a href={submissionLink} target="_blank" rel="noreferrer">
                  <Button variant="ghost" size="sm">
                    View submission
                  </Button>
                </a>
              )}
            </>
          )}
          {student.evaluationId && (
            // Non-destructive: keeps the booking (and this roster row) intact,
            // only releases the per-evaluation uniqueness key so a new booking
            // for this evaluation is possible again (ui-ux rule 27 — no modal
            // needed, this isn't an irreversible action).
            <Button
              variant="ghost"
              size="sm"
              onClick={onFreeEvaluation}
              loading={freeingEvaluation}
              loadingLabel="Freeing..."
              disabled={disabled}
            >
              Free for Rebooking
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onRemove} disabled={disabled}>
            Remove
          </Button>
        </div>
      </div>

      {student.inDirectory ? (
        <>
          <fieldset className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <legend className="sr-only">Attendance for {student.name || student.userId}</legend>
            <span className="text-sm text-ink">Attendance</span>
            {[
              { value: 'Present', label: 'Present' },
              { value: 'Absent', label: 'Absent' },
            ].map((option) => (
              <label
                key={option.value}
                className="flex items-center gap-1.5 text-sm text-ink"
              >
                <input
                  type="radio"
                  name={`${student.userId}-attendance`}
                  value={option.value}
                  checked={absent === (option.value === 'Absent')}
                  disabled={inputsDisabled}
                  onChange={() => onAttendanceChange(option.value)}
                  className="accent-brand"
                />
                {option.label}
              </label>
            ))}
          </fieldset>

          <div className="space-y-2">
            {criteria.map((criterion) => (
              <div key={criterion.key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <label
                  htmlFor={`${student.userId}-${criterion.key}`}
                  className="flex-1 text-sm text-ink"
                >
                  {criterion.label}
                </label>
                <input
                  id={`${student.userId}-${criterion.key}`}
                  type="number"
                  min="0"
                  max={criterion.max}
                  step="1"
                  inputMode="numeric"
                  disabled={inputsDisabled || absent}
                  // Shows the zeros the server will write for an absent
                  // student, rather than leaving the row looking unfilled.
                  value={absent ? 0 : (scores[criterion.key] ?? '')}
                  onChange={(e) => onChange(criterion.key, e.target.value)}
                  className="w-20 rounded-control border border-border bg-surface px-2 py-1.5 text-right text-sm transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none disabled:opacity-50"
                />
                <span className="w-10 text-sm text-ink-muted">/ {criterion.max}</span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
            <span className="text-sm text-ink-muted">Total</span>
            <span className="text-sm font-semibold text-ink">
              {complete ? total : '—'}
              <span className="text-ink-muted"> / {maxTotal}</span>
            </span>
          </div>
          {overCap && (
            <p className="mt-2 text-sm text-warning">
              A re-viva is marked out of {maxTotal}. Lower a criterion so the total is {maxTotal} or
              less.
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-ink-muted">
          This student has a booking but no row in the Students directory, so marks cannot be
          recorded for them.
        </p>
      )}
    </Card>
  )
}

export function AdminSlotRoster() {
  const { slotId } = useParams()
  const navigate = useNavigate()

  const [state, setState] = useState({
    loading: true,
    slot: null,
    students: [],
    clockOffsetMs: 0,
    error: '',
  })
  const [evaluations, setEvaluations] = useState([])
  const [evaluationId, setEvaluationId] = useState('')
  // Only what the examiner has typed. Everything else is derived from the
  // roster during render, so there is no effect copying server data into state
  // and no chance of the two disagreeing.
  const [edits, setEdits] = useState({})
  // Attendance is a per-student choice rather than a per-criterion one, so it
  // gets its own map instead of a reserved key inside `edits`.
  const [attendanceEdits, setAttendanceEdits] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [studentToRemove, setStudentToRemove] = useState(null)
  const [removing, setRemoving] = useState(false)
  // Separate from the page-level error: the dialog's backdrop covers the page,
  // so a failed removal has to report itself inside the dialog to be seen.
  const [removeError, setRemoveError] = useState('')
  const [notice, setNotice] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [togglingUserId, setTogglingUserId] = useState(null)
  const [freeingUserId, setFreeingUserId] = useState(null)
  const [bulkReleasing, setBulkReleasing] = useState(false)

  useEffect(() => {
    let active = true

    Promise.all([api.get(`/admin/slots/${slotId}/roster`), api.get('/admin/rubrics')])
      .then(([roster, rubrics]) => {
        if (!active) return
        setEvaluations(rubrics.evaluations)
        // Open on the evaluation this slot was released for, so a Final slot
        // never starts on Mid-Point and has its marks typed into the wrong
        // columns. Older slots carry no evaluation and fall back to the first.
        const slotEvaluationId = rubrics.evaluations.some((e) => e.id === roster.slot.evaluationId)
          ? roster.slot.evaluationId
          : null
        const openingEvaluationId = slotEvaluationId || rubrics.evaluations[0]?.id || ''
        setEvaluationId(openingEvaluationId)
        // Bring back anything typed here before a reload but not yet saved.
        const draft = loadMarksDraft(browserStorage(), slotId, openingEvaluationId)
        setEdits(draft.edits)
        setAttendanceEdits(draft.attendanceEdits)
        setState({
          loading: false,
          slot: roster.slot,
          students: roster.students,
          clockOffsetMs: roster.now ? Date.parse(roster.now) - Date.now() : 0,
          error: '',
        })
      })
      .catch((err) => {
        if (active) {
          setState({
            loading: false,
            slot: null,
            students: [],
            clockOffsetMs: 0,
            error: err.message,
          })
        }
      })

    return () => {
      active = false
    }
  }, [slotId])

  const evaluation = evaluations.find((e) => e.id === evaluationId) ?? null

  // The re-viva that applies to the evaluation being marked, if any.
  function revivaFor(student) {
    return evaluation && student.reviva?.evaluationId === evaluation.id ? student.reviva : null
  }

  function isFreed(student) {
    return Boolean(evaluation) && student.freedFor === evaluation.id
  }

  function storedEvaluation(student) {
    return evaluationToMark((evaluation && student.evaluations?.[evaluation.id]) ?? null, revivaFor(student))
  }

  // Derived, not stored: whatever has been typed wins, otherwise fall back to
  // what is already recorded — so correcting one criterion does not mean
  // retyping the other four.
  function scoresFor(student) {
    if (!evaluation) return {}

    const stored = scoresFromEvaluation(storedEvaluation(student), evaluation.criteria)

    return Object.fromEntries(
      evaluation.criteria.map((c) => [c.key, edits[`${student.userId}:${c.key}`] ?? stored[c.key]]),
    )
  }

  // Every change is also written to this browser's draft, so a reload before
  // Save does not lose it. The draft is cleared once a save succeeds.
  function keepDraft(nextEdits, nextAttendanceEdits) {
    saveMarksDraft(browserStorage(), slotId, evaluationId, {
      edits: nextEdits,
      attendanceEdits: nextAttendanceEdits,
    })
  }

  function updateScore(userId, key, value) {
    const next = { ...edits, [`${userId}:${key}`]: value }
    setEdits(next)
    keepDraft(next, attendanceEdits)
  }

  // Derived like the scores are: whatever has been chosen wins, otherwise what
  // the sheet already records. Absent by omission is impossible — a student
  // with nothing recorded reads as present, which is the safe default.
  function isAbsent(student) {
    const chosen = attendanceEdits[student.userId]
    if (chosen !== undefined) {
      return chosen === 'Absent'
    }
    return Boolean(storedEvaluation(student)?.absent)
  }

  function updateAttendance(userId, value) {
    const next = { ...attendanceEdits, [userId]: value }
    setAttendanceEdits(next)
    keepDraft(edits, next)
  }

  // Updates the roster in place from the response rather than refetching the
  // whole roster, so toggling one student's release state doesn't discard
  // anything else the examiner has already typed for the others.
  async function toggleRelease(student) {
    if (!evaluation) return

    const nextReleased = !(student.released?.[evaluation.id] ?? false)
    setTogglingUserId(student.userId)
    setSubmitError('')
    try {
      await api.patch(`/admin/students/${student.userId}/marks-release`, {
        evaluationId: evaluation.id,
        released: nextReleased,
      })
      setState((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.userId === student.userId
            ? { ...s, released: { ...s.released, [evaluation.id]: nextReleased } }
            : s,
        ),
      }))
    } catch (err) {
      setSubmitError(err.message)
    } finally {
      setTogglingUserId(null)
    }
  }

  // Frees the student to hold a new booking for this evaluation without
  // touching the booking itself — the roster row, marks and viva window stay
  // exactly as they are. A deliberate, separate action from marking attendance.
  async function freeEvaluation(student) {
    setFreeingUserId(student.userId)
    setSubmitError('')
    try {
      const result = await api.patch(`/admin/bookings/${student.bookingId}/free-evaluation`)
      setState((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.userId === student.userId
            ? { ...s, evaluationId: null, freedFor: result.evaluationId }
            : s,
        ),
      }))
      const name = student.name || student.userId
      setNotice(
        result.reviva
          ? `${name} was absent, so they can now book a new slot as a re-viva.`
          : `${name} can now book a new slot for this evaluation.`,
      )
    } catch (err) {
      setSubmitError(err.message)
    } finally {
      setFreeingUserId(null)
    }
  }

  // The bulk form of toggleRelease above: same in-place update, applied to
  // every markable student on this slot in one request instead of one per
  // student.
  async function bulkSetRelease(released) {
    if (!evaluation || markable.length === 0) return

    setBulkReleasing(true)
    setSubmitError('')
    try {
      const result = await api.patch(`/admin/slots/${slotId}/marks-release`, {
        evaluationId: evaluation.id,
        released,
      })
      setState((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.inDirectory ? { ...s, released: { ...s.released, [evaluation.id]: released } } : s,
        ),
      }))
      setNotice(
        `${released ? 'Released' : 'Held'} for ${result.count} student${result.count === 1 ? '' : 's'}.`,
      )
    } catch (err) {
      setSubmitError(err.message)
    } finally {
      setBulkReleasing(false)
    }
  }

  // Each student's own viva window, not the slot's hour — this page is
  // about who is being examined right now. `marked` is null throughout: the
  // roster IS the marking screen, so flagging a student as unmarked here would
  // only restate what the admin is already looking at.
  const { statusById } = useTicker((reading) => {
    const now = reading + state.clockOffsetMs
    const { byId: statusById, nextBoundaryMs } = statusesFor(
      state.students.map((student) => ({
        id: String(student.bookingId),
        startsAt: student.viva?.startsAt,
        endsAt: student.viva?.endsAt,
        marked: null,
      })),
      now,
    )

    return { statusById, intervalMs: statusTickIntervalFor({ nextBoundaryMs }) }
  })

  async function refreshRoster() {
    const roster = await api.get(`/admin/slots/${slotId}/roster`)
    setEdits({})
    setAttendanceEdits({})
    keepDraft({}, {})
    setState((prev) => ({
      ...prev,
      students: roster.students,
      clockOffsetMs: roster.now ? Date.parse(roster.now) - Date.now() : prev.clockOffsetMs,
    }))
  }

  async function handleRemove() {
    setRemoving(true)
    setRemoveError('')

    try {
      await api.delete(`/admin/bookings/${studentToRemove.bookingId}`)
      setStudentToRemove(null)
      setNotice(`${studentToRemove.name || studentToRemove.userId} was removed from this session.`)
      await refreshRoster()
    } catch (err) {
      // Keep the dialog open so the admin can see which student failed.
      setRemoveError(err.message)
    } finally {
      setRemoving(false)
    }
  }

  const markable = state.students.filter((s) => s.inDirectory)
  // Freed bookings are marked on the student's new slot, so Submit leaves them out.
  const toMark = markable.filter((s) => !isFreed(s))

  function overRevivaCap(student) {
    const reviva = revivaFor(student)
    if (!reviva || isAbsent(student)) return false

    const scores = scoresFor(student)
    return evaluation.criteria.reduce((sum, c) => sum + (Number(scores[c.key]) || 0), 0) > reviva.maxTotal
  }

  const anyOverCap = toMark.some(overRevivaCap)

  const allComplete =
    Boolean(evaluation) &&
    toMark.length > 0 &&
    !anyOverCap &&
    toMark.every((student) => {
      // An absent student needs no scores, so a session of no-shows can still
      // be submitted rather than blocking on inputs that will never be filled.
      if (isAbsent(student)) {
        return true
      }

      const scores = scoresFor(student)
      return evaluation.criteria.every((c) => {
        const raw = scores[c.key]
        return raw !== '' && raw !== undefined && Number.isInteger(Number(raw))
      })
    })

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitting(true)
    setSubmitError('')
    setNotice('')

    try {
      const result = await api.post(`/admin/slots/${slotId}/marks`, {
        evaluationId,
        marks: toMark.map((student) => {
          if (isAbsent(student)) {
            // No scores sent at all: the server writes the zeros, so a client
            // cannot record marks while declaring the student absent.
            return { userId: student.userId, attendance: 'Absent' }
          }

          const scores = scoresFor(student)
          return {
            userId: student.userId,
            attendance: 'Present',
            scores: Object.fromEntries(evaluation.criteria.map((c) => [c.key, Number(scores[c.key])])),
          }
        }),
      })

      setNotice(`Marks saved for ${result.updated} student${result.updated === 1 ? '' : 's'}.`)

      // Drop the edits so the refreshed server values are what is displayed.
      await refreshRoster()
    } catch (err) {
      setSubmitError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (state.loading) {
    return <RosterSkeleton />
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Slot Details"
        description={state.slot ? formatSlotRange(state.slot) : undefined}
        actions={
          <Button variant="secondary" size="sm" onClick={() => navigate('/admin/sessions')}>
            Back to Sessions
          </Button>
        }
      />

      {state.error && <Alert className="mb-4">{state.error}</Alert>}

      {state.students.length === 0
        ? !state.error && (
            <EmptyState
              title="No students in this slot"
              description="Nobody has booked this slot yet, so there is nothing to evaluate."
            />
          )
        : evaluation && (
            <form onSubmit={handleSubmit} className="space-y-6">
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium text-ink">Evaluation</legend>
                    <div className="flex flex-wrap gap-4 text-sm text-ink">
                      {evaluations.map((e) => (
                        <label key={e.id} className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name="evaluation"
                            checked={evaluationId === e.id}
                            onChange={() => {
                              const draft = loadMarksDraft(browserStorage(), slotId, e.id)
                              setEdits(draft.edits)
                              setAttendanceEdits(draft.attendanceEdits)
                              setEvaluationId(e.id)
                            }}
                          />
                          {e.label} ({e.criteria.reduce((sum, c) => sum + c.max, 0)} marks)
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => bulkSetRelease(true)}
                      loading={bulkReleasing}
                      loadingLabel="Releasing..."
                      disabled={!evaluation || markable.length === 0}
                    >
                      Release all
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => bulkSetRelease(false)}
                      loading={bulkReleasing}
                      loadingLabel="Holding..."
                      disabled={!evaluation || markable.length === 0}
                    >
                      Hold all
                    </Button>
                  </div>
                </div>
              </Card>

              {notice && <Alert tone="success">{notice}</Alert>}
              {submitError && <Alert>{submitError}</Alert>}

              {state.students.map((student) => (
                <StudentMarksCard
                  key={student.bookingId}
                  student={student}
                  status={statusById.get(String(student.bookingId)) ?? 'unknown'}
                  criteria={evaluation.criteria}
                  scores={scoresFor(student)}
                  absent={isAbsent(student)}
                  released={student.released?.[evaluation.id] ?? false}
                  togglingRelease={togglingUserId === student.userId}
                  submissionLink={student.submissionLinks?.[evaluation.id] ?? null}
                  onChange={(key, value) => updateScore(student.userId, key, value)}
                  onAttendanceChange={(value) => updateAttendance(student.userId, value)}
                  onToggleRelease={() => toggleRelease(student)}
                  onFreeEvaluation={() => freeEvaluation(student)}
                  freeingEvaluation={freeingUserId === student.userId}
                  reviva={revivaFor(student)}
                  freed={isFreed(student)}
                  onRemove={() => {
                    setRemoveError('')
                    setStudentToRemove(student)
                  }}
                  disabled={submitting}
                />
              ))}

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="submit"
                  loading={submitting}
                  loadingLabel="Saving..."
                  disabled={!allComplete}
                >
                  Submit Marks
                </Button>
                {!allComplete && (
                  <span className="text-sm text-ink-muted">
                    {anyOverCap
                      ? 'A re-viva total is above its limit. Lower it to submit.'
                      : 'Enter every criterion for each student to submit.'}
                  </span>
                )}
              </div>
            </form>
          )}

      {studentToRemove && (
        <ConfirmRemoveDialog
          student={studentToRemove}
          // How many students sit behind them in viva order, and so will be
          // pulled one window earlier by the removal.
          laterCount={state.students.filter(
            (s) => s.viva.position > studentToRemove.viva.position,
          ).length}
          removing={removing}
          error={removeError}
          onCancel={() => setStudentToRemove(null)}
          onConfirm={handleRemove}
        />
      )}
    </main>
  )
}
