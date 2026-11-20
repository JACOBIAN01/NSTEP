import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { collectSlotIds, countNewSlots } from '../lib/slotNotifications'
import { StudentSlotsContext } from '../lib/studentSlots'

const POLL_INTERVAL_MS = 30_000

export function StudentSlotsProvider({ children }) {
  const [dateGroups, setDateGroups] = useState([])
  const [pending, setPending] = useState(null)
  const [newSlotCount, setNewSlotCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [seats, setSeats] = useState(null)
  const knownIdsRef = useRef(new Set())

  // Seats left updates on every poll, unlike the slot list, which waits for the
  // student to accept new slots so rows never move under their pointer.
  const fetchSlots = useCallback(
    () =>
      api.get('/slots').then((data) => {
        setSeats(data.seats ?? null)
        return data.slots
      }),
    [],
  )

  function commit(groups) {
    setDateGroups(groups)
    knownIdsRef.current = collectSlotIds(groups)
    setPending(null)
    setNewSlotCount(0)
  }

  useEffect(() => {
    let active = true
    fetchSlots()
      .then((groups) => {
        if (!active) return
        commit(groups)
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [fetchSlots])

  useEffect(() => {
    const id = setInterval(() => {
      // A tab nobody is looking at has no one to tell about new slots, and
      // every student leaving one open would otherwise keep polling all day.
      if (document.hidden) return

      fetchSlots()
        .then((groups) => {
          const count = countNewSlots(groups, knownIdsRef.current)
          setPending(count > 0 ? groups : null)
          setNewSlotCount(count)
        })
        .catch(() => {
          // A failed poll tick just skips this round — the next one tries again,
          // and background polling must never surface an error to the student.
        })
    }, POLL_INTERVAL_MS)
    return () => clearInterval(id)
  }, [fetchSlots])

  function showNewSlots() {
    if (pending) commit(pending)
  }

  async function refetch() {
    const groups = await fetchSlots()
    commit(groups)
    return groups
  }

  const value = { dateGroups, loading, error, newSlotCount, showNewSlots, refetch, seats }

  return <StudentSlotsContext.Provider value={value}>{children}</StudentSlotsContext.Provider>
}
