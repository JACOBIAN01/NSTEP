import { Link } from 'react-router-dom'
import { useStudentSlots } from '../lib/studentSlots'

// Matches VivaBar's pill styling/tone exactly, so the two read as one family
// of app-bar indicators rather than two different notification idioms.
export function NewSlotsPill() {
  const { newSlotCount } = useStudentSlots()

  if (!newSlotCount) {
    return null
  }

  return (
    <Link
      to="/book"
      className="rounded-full bg-success-soft px-3 py-1 text-xs font-semibold whitespace-nowrap text-success transition duration-200 ease-smooth hover:brightness-95"
    >
      {newSlotCount} new {newSlotCount === 1 ? 'slot' : 'slots'}
    </Link>
  )
}
