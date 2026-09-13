import { createContext, useContext } from 'react'

/**
 * The signed-in student's open slots, fetched once and polled by
 * `StudentSlotsProvider` rather than per page.
 *
 * Two consumers need the same data — the nav bar's "new slots" pill and the
 * Book a Slot list — and polling in each would issue duplicate requests.
 */
export const StudentSlotsContext = createContext(null)

export function useStudentSlots() {
  const value = useContext(StudentSlotsContext)

  if (!value) {
    throw new Error('useStudentSlots must be used inside a StudentSlotsProvider')
  }

  return value
}
