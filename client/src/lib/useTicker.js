import { useEffect, useState } from 'react'

// Shared by VivaBar, AdminSessions, and AdminSlotRoster: each needs a
// Date.now() reading that re-renders on its own schedule, chosen by how soon
// whatever it's counting down to next needs the clock checked again.
//
// `derive` runs once per render against the current reading and returns both
// what the caller renders AND `intervalMs` for the next tick (null/undefined
// stops the ticking without unmounting anything) — one derivation feeds both,
// so it only has to run once instead of once for scheduling and again for
// display.
export function useTicker(derive) {
  const [reading, setReading] = useState(() => Date.now())
  const derived = derive(reading)

  useEffect(() => {
    if (derived.intervalMs == null) {
      return undefined
    }

    const id = setInterval(() => setReading(Date.now()), derived.intervalMs)
    return () => clearInterval(id)
  }, [derived.intervalMs])

  return derived
}
