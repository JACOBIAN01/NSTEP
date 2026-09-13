// A new slot `id` appearing between polls means an admin released a batch —
// booking or capacity changes never mint a new slot id, so id-diffing is a
// sufficient signal without the API exposing batchId/createdAt to students.
export function collectSlotIds(dateGroups) {
  const ids = new Set()
  for (const group of dateGroups) {
    for (const slot of group.slots) {
      ids.add(slot.id)
    }
  }
  return ids
}

export function countNewSlots(latestGroups, knownIds) {
  let count = 0
  for (const id of collectSlotIds(latestGroups)) {
    if (!knownIds.has(id)) {
      count += 1
    }
  }
  return count
}
