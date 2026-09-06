import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { StudentBookingsContext } from '../lib/studentBookings'

/**
 * Fetches the student's bookings once for the whole shell.
 *
 * `clockOffsetMs` is how far this browser's clock sits from the server's,
 * measured from the response — every countdown below is corrected by it, so a
 * machine whose clock is wrong still counts down to the right moment.
 */
export function StudentBookingsProvider({ children }) {
  const [state, setState] = useState({ bookings: [], clockOffsetMs: 0, loading: true, error: '' })

  useEffect(() => {
    let active = true

    api
      .get('/bookings/me')
      .then((data) => {
        if (!active) {
          return
        }
        setState({
          bookings: data.bookings,
          clockOffsetMs: data.now ? Date.parse(data.now) - Date.now() : 0,
          loading: false,
          error: '',
        })
      })
      .catch((err) => {
        if (active) {
          setState({ bookings: [], clockOffsetMs: 0, loading: false, error: err.message })
        }
      })

    return () => {
      active = false
    }
  }, [])

  return <StudentBookingsContext.Provider value={state}>{children}</StudentBookingsContext.Provider>
}
