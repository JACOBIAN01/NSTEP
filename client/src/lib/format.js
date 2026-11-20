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

// Same UTC-anchored date as formatDate above, without the weekday — for tight
// spaces like the nav bar's viva pill, where "Wednesday, 10 September" would
// overflow.
export function formatShortDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
}

// Slots start on a quarter hour, so a time is an hour and a minute together.
// The minute is optional throughout: absent means on the hour, which is what
// every slot released before quarter-hour starts existed already meant.
export function formatTime(hour, minute = 0) {
  const suffix = hour < 12 ? 'AM' : 'PM'
  const display = hour % 12 === 0 ? 12 : hour % 12
  return `${display}:${String(minute ?? 0).padStart(2, '0')} ${suffix}`
}

export function formatSlotTimes(slot) {
  return `${formatTime(slot.startHour, slot.startMinute)} - ${formatTime(slot.endHour, slot.endMinute)}`
}

export function formatSlotRange(slot) {
  if (!slot) {
    return 'Unknown slot'
  }
  return `${formatDate(slot.date)}, ${formatSlotTimes(slot)}`
}

// Mirrors the server's SLOT_CAPACITY (vivaSchedule.js) — kept in sync manually
// since the two run in different runtimes and this is purely a UI guardrail,
// not a source of truth.
export const SLOT_CAPACITY = 4

// A slot is one hour shared equally between its seats.
export const MINUTES_PER_STUDENT = 60 / SLOT_CAPACITY

// "3/4". A slot filled under an earlier, higher cap reads as full ("5/5")
// rather than as impossibly over capacity ("5/4").
export function formatOccupancy(bookedCount) {
  return `${bookedCount}/${Math.max(SLOT_CAPACITY, bookedCount)}`
}

// The student-facing count against the promised total, or null when none is set.
export function seatsLeftLabel(seats) {
  if (!seats) return null
  if (seats.left === 0) return `No seats left of ${seats.total}`
  return `${seats.left} of ${seats.total} seat${seats.total === 1 ? '' : 's'} left`
}

// Quarter-hour start times an admin can release. Vivas run 10 AM to 7 PM —
// 19:00 is the last valid start, still ending within the day at 8 PM — the
// same bound the server enforces.
const FIRST_START_MINUTES = 10 * 60
const LAST_START_MINUTES = 19 * 60

export const START_TIME_OPTIONS = Array.from(
  { length: (LAST_START_MINUTES - FIRST_START_MINUTES) / 15 + 1 },
  (_, i) => FIRST_START_MINUTES + i * 15,
).map((minutes) => ({
  minutes,
  hour: Math.floor(minutes / 60),
  minute: minutes % 60,
  label: formatTime(Math.floor(minutes / 60), minutes % 60),
}))

// bookedAt is a real instant, so it genuinely converts into IST rather than
// being pinned to UTC like the calendar dates above.
export function formatBookedAt(iso) {
  return `${new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  })} IST`
}
