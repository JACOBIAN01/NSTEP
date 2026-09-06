import { createContext, useContext } from 'react'

/**
 * The signed-in student's bookings, fetched once per session by
 * `StudentBookingsProvider` rather than per page.
 *
 * Two consumers need the same data — the app bar's viva countdown and the My
 * Bookings list — and fetching in each would issue two identical requests on
 * the one page that shows both.
 */
export const StudentBookingsContext = createContext(null)

export function useStudentBookings() {
  const value = useContext(StudentBookingsContext)

  if (!value) {
    throw new Error('useStudentBookings must be used inside a StudentBookingsProvider')
  }

  return value
}
