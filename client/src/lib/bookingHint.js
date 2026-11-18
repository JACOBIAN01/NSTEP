/**
 * The guidance at the top of Book a Slot, worked out from the statuses the
 * server already gave each slot. A booking only rules out the slots it clashes
 * with, so holding one says nothing about a separate release that is still open.
 */
export function bookingHintFor(dateGroups) {
  const statuses = dateGroups.flatMap((group) => group.slots.map((slot) => slot.status))

  if (!statuses.includes('blockedByOtherBooking')) {
    return 'Choose any open one-hour slot. You can hold one booking per release.'
  }

  const clash = 'Slots marked Unavailable clash with a booking you already hold.'

  return statuses.includes('open') ? `${clash} You can still book any slot marked Open.` : clash
}
