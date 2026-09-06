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

// `firstColumn` is where this evaluation's five criteria begin on the Students
// tab. The five criteria, then the total, then the marked-at timestamp occupy
// seven consecutive columns from there.
export const EVALUATIONS = [
  {
    id: 'midPoint',
    label: 'Mid-Point Review Presentation',
    criteria: withMaxima([10, 10, 10, 10, 10]),
    firstColumn: 'E',
  },
  {
    id: 'final',
    label: 'Final Review Presentation',
    criteria: withMaxima([15, 10, 15, 15, 15]),
    firstColumn: 'L',
  },
]

export const CRITERIA_COUNT = CRITERIA.length

export function getEvaluation(evaluationId) {
  return EVALUATIONS.find((e) => e.id === evaluationId) ?? null
}

export function totalMarksFor(evaluation) {
  return evaluation.criteria.reduce((sum, c) => sum + c.max, 0)
}
