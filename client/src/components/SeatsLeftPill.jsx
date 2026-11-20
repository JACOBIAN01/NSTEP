import { useStudentSlots } from '../lib/studentSlots'
import { seatsLeftLabel } from '../lib/format'

// Same pill family as NewSlotsPill and VivaBar. Neutral while seats remain and
// warning once they run out; the words carry the meaning either way.
export function SeatsLeftPill() {
  const { seats } = useStudentSlots()
  const label = seatsLeftLabel(seats)

  if (!label) {
    return null
  }

  const tone = seats.left === 0 ? 'bg-warning-soft text-warning' : 'bg-surface-subtle text-ink'

  return (
    <span
      role="status"
      title={`${seats.label}: ${seats.booked} of ${seats.total} promised seats booked`}
      className={`rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap ${tone}`}
    >
      {label}
    </span>
  )
}
