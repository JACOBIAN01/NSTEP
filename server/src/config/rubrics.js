// The evaluation rubrics, held as data rather than as fields, because the two
// evaluations score the same five criteria out of different maxima. The client
// renders its inputs from this definition (via GET /api/admin/rubrics) so the
// maxima exist in exactly one place — duplicating them client-side would let a
// drift silently accept an out-of-range mark.

const CRITERIA = [
  { key: 'presentationContent', label: 'Presentation content' },
  { key: 'communication', label: 'Communication and presentation structure' },
  { key: 'workValidation', label: 'Work validation' },
  { key: 'learningProgress', label: 'Learning and progress' },
  { key: 'contribution', label: 'Student contribution and ownership' },
]

function withMaxima(maxima) {
  return CRITERIA.map((criterion, i) => ({ ...criterion, max: maxima[i] }))
}

// The two values the attendance column holds. Empty is a third state and means
// not yet recorded — an unmarked student is not a present one.
export const ATTENDANCE = { present: 'Present', absent: 'Absent' }

export function isAttendance(value) {
  return value === ATTENDANCE.present || value === ATTENDANCE.absent
}

// Where this evaluation lives on the Students tab, named rather than computed.
//
// Every column is stated explicitly instead of being derived as an offset from
// a single starting letter. An off-by-one in that arithmetic would write into
// the *neighbouring* evaluation's columns — the failure database.md rule 8
// exists to prevent — and adding a column or an evaluation should be a data
// change, not an arithmetic one.
//
// Attendance comes first in each block because it is the precondition for
// everything after it: whether the student turned up, then how they scored.
export const EVALUATIONS = [
  {
    id: 'midPoint',
    label: 'Mid-Point Review Presentation',
    criteria: withMaxima([10, 10, 10, 10, 10]),
    columns: { attendance: 'E', firstCriterion: 'F', total: 'K', markedAt: 'L', link: 'U' },
  },
  {
    id: 'final',
    label: 'Final Review Presentation',
    criteria: withMaxima([15, 10, 15, 15, 15]),
    columns: { attendance: 'M', firstCriterion: 'N', total: 'S', markedAt: 'T', link: 'V' },
    // Marks taken off a re-viva (a student absent the first time and freed to
    // rebook): 70 − 20 = out of 50. Mid-Point has no deduction.
    revivaDeduction: 20,
  },
]

export const CRITERIA_COUNT = CRITERIA.length

export function getEvaluation(evaluationId) {
  return EVALUATIONS.find((e) => e.id === evaluationId) ?? null
}

export function totalMarksFor(evaluation) {
  return evaluation.criteria.reduce((sum, c) => sum + c.max, 0)
}

// The full A1 span of one evaluation's columns, which are contiguous by
// construction, so a single write covers the whole block.
export function columnSpanFor(evaluation) {
  return { first: evaluation.columns.attendance, last: evaluation.columns.markedAt }
}

// The student's own submission-link column. Deliberately not part of
// `columnSpanFor` — U and V sit after both evaluations' contiguous blocks
// (E:L, M:T), not adjacent to either, so a marks write must never touch it.
export function linkColumnFor(evaluation) {
  return evaluation.columns.link
}
