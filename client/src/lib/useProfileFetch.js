import { useEffect, useState } from 'react'
import { api } from './api'

// Shared by Profile (a student's own record) and AdminStudentProfile (an
// admin's view of one student) — same shape either way. Guards against a
// slow response landing after `path` has already changed (or the page has
// unmounted) and overwriting newer state.
export function useProfileFetch(path) {
  const [state, setState] = useState({ loading: true, profile: null, error: '' })

  useEffect(() => {
    let active = true

    api
      .get(path)
      .then((data) => {
        if (active) setState({ loading: false, profile: data.profile, error: '' })
      })
      .catch((err) => {
        if (active) setState({ loading: false, profile: null, error: err.message })
      })

    return () => {
      active = false
    }
  }, [path])

  return state
}
