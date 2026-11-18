// A slot is one hour shared by up to five students, so each student gets a
// twelve-minute window inside it. The window is derived from booking order
// rather than stored.
//
// That means removing one student compacts the session: everyone behind them
// moves twelve minutes earlier. This is deliberate — the windows stay derived,
// and the student portal and its countdown always show the live time — but it
// is why the admin is warned before a removal, so the affected students can be
// told.

export const SLOT_CAPACITY = 5
export const SLOT_MINUTES = 60
export const MINUTES_PER_STUDENT = SLOT_MINUTES / SLOT_CAPACITY

/**
 * How many seats a slot holding `bookedCount` students really has. Normally the
 * capacity, but a slot filled under an earlier, higher cap keeps every student
 * it already holds, so its seats are never reported as fewer than its bookings.
 */
export function seatsFor(bookedCount) {
  return Math.max(SLOT_CAPACITY, bookedCount)
}

/**
 * Returns the viva window for the student at `position` (zero-based) in a slot
 * beginning `slotStart` minutes past midnight IST — use `slotStartMinutes()` to
 * get that from a slot, since a slot can start at 10:15 as easily as at 10:00.
 */
export function vivaWindowFor(slotStart, position, minutesPerStudent = MINUTES_PER_STUDENT) {
  const startMinutes = slotStart + position * minutesPerStudent

  return {
    position,
    startMinutes,
    endMinutes: startMinutes + minutesPerStudent,
    startLabel: formatMinutes(startMinutes),
    endLabel: formatMinutes(startMinutes + minutesPerStudent),
  }
}

/**
 * A slot's start as minutes past midnight IST. The one place the hour and the
 * minute are combined, so they cannot drift apart at each call site.
 *
 * `startMinute` is absent on slots written before quarter-hour starts existed,
 * where it means on the hour.
 */
export function slotStartMinutes(slot) {
  return slot.startHour * 60 + (slot.startMinute ?? 0)
}

/**
 * A slot's end as minutes past midnight IST.
 *
 * Derived from the start plus the slot length rather than read from
 * `endHour`/`endMinute`, so it can never disagree with `assignVivaWindows`,
 * which lays its five windows forward from the same start.
 */
export function slotEndMinutes(slot) {
  return slotStartMinutes(slot) + SLOT_MINUTES
}

// The quarter-hour ticks a 1-hour slot occupies, as [start, end) — a slot
// starting at 10:00 occupies {10:00, 10:15, 10:30, 10:45}, not 11:00, so a
// slot starting exactly when this one ends is correctly not an overlap. Used
// by ScheduleLock to turn "does this overlap a booking I already hold" into a
// real unique-index conflict.
export function ticksForSlot(slot) {
  const start = slotStartMinutes(slot)
  return [start, start + 15, start + 30, start + 45]
}

// IST has no daylight saving and has held a single UTC+5:30 offset since the
// timezone was defined, so converting a slot's wall-clock minute to an instant
// is arithmetic rather than a timezone lookup.
export const IST_OFFSET_MINUTES = 330

/**
 * The absolute instant at which `minutesPastMidnight` IST falls, on a slot's
 * `date` — a plain `YYYY-MM-DD` IST calendar string, not an instant itself.
 *
 * Returns `null` for an unparseable date rather than an Invalid Date, so a
 * caller cannot serialise `null` where it meant to serialise a time.
 */
export function instantFor(date, minutesPastMidnight) {
  const utcMidnight = Date.parse(`${date}T00:00:00Z`)

  if (Number.isNaN(utcMidnight)) {
    return null
  }

  return new Date(utcMidnight + (minutesPastMidnight - IST_OFFSET_MINUTES) * 60_000)
}

/**
 * Whether a slot's start instant has passed — the point at which it stops
 * being bookable, regardless of `isOpenByAdmin`. Derived on every call rather
 * than stored, so the admin's own open/closed setting is never overwritten.
 * The start itself counts as started.
 */
export function hasSlotStarted(slot, now = new Date()) {
  const startsAt = instantFor(slot.date, slotStartMinutes(slot))

  return startsAt !== null && now >= startsAt
}

function formatMinutes(totalMinutes) {
  const hour = Math.floor(totalMinutes / 60) % 24
  const minute = totalMinutes % 60
  const suffix = hour < 12 ? 'AM' : 'PM'
  const display = hour % 12 === 0 ? 12 : hour % 12

  return `${display}:${String(minute).padStart(2, '0')} ${suffix}`
}

/**
 * Assigns each booking on one slot its position and window, ordered by
 * `bookedAt` ascending — first to book is seen first. `_id` breaks a tie so the
 * ordering is total and stable across calls even if two bookings share a
 * millisecond.
 *
 * The hour is shared across the slot's real seats, so a slot filled under an
 * earlier, higher cap still fits all its students inside its hour.
 */
export function assignVivaWindows(slotStart, bookings) {
  const minutesPerStudent = SLOT_MINUTES / seatsFor(bookings.length)

  return [...bookings]
    .sort((a, b) => {
      const byTime = new Date(a.bookedAt).getTime() - new Date(b.bookedAt).getTime()
      return byTime !== 0 ? byTime : String(a._id).localeCompare(String(b._id))
    })
    .map((booking, position) => ({ booking, viva: vivaWindowFor(slotStart, position, minutesPerStudent) }))
}
