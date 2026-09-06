// Slot dates are plain YYYY-MM-DD IST calendar dates. They are formatted in UTC
// so the rendered day is exactly the stored one, never shifted into the
// viewer's own timezone.
export function formatDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
}

export function formatHour(hour) {
  const suffix = hour < 12 ? 'AM' : 'PM'
  const display = hour % 12 === 0 ? 12 : hour % 12
  return `${display}:00 ${suffix}`
}

export function formatSlotRange(slot) {
  if (!slot) {
    return 'Unknown slot'
  }
  return `${formatDate(slot.date)}, ${formatHour(slot.startHour)} - ${formatHour(slot.endHour)}`
}

// bookedAt is a real instant, so it genuinely converts into IST rather than
// being pinned to UTC like the calendar dates above.
export function formatBookedAt(iso) {
  return `${new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  })} IST`
}
