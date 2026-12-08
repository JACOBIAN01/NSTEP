// What a roster card should start from for one evaluation. A re-viva not yet
// marked since being freed still carries the first attempt's Absent and
// zeros in the sheet, so its card opens unmarked instead of pre-filled.
export function evaluationToMark(stored, reviva) {
  if (stored && reviva && !(Date.parse(stored.markedAt) > Date.parse(reviva.freedAt))) {
    return null
  }

  return stored
}
