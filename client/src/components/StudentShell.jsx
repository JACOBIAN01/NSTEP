import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { AppShell } from './AppShell'
import { StudentBookingsProvider } from './StudentBookingsProvider'
import { StudentSlotsProvider } from './StudentSlotsProvider'
import { NewSlotsPill } from './NewSlotsPill'
import { SeatsLeftPill } from './SeatsLeftPill'
import { VivaBar } from './VivaBar'

const links = [
  { to: '/book', label: 'Book a Slot' },
  { to: '/my-bookings', label: 'My Bookings' },
  { to: '/profile', label: 'Profile' },
]

export function StudentShell({ username, children }) {
  const navigate = useNavigate()

  async function handleLogout() {
    try {
      await api.post('/auth/logout')
    } finally {
      navigate('/login', { replace: true })
    }
  }

  return (
    <StudentBookingsProvider>
      <StudentSlotsProvider>
        <AppShell
          title="NSTEP"
          links={links}
          identity={username}
          banner={
            <span className="flex flex-wrap items-center gap-2">
              <SeatsLeftPill />
              <NewSlotsPill />
              <VivaBar />
            </span>
          }
          onLogout={handleLogout}
        >
          {children}
        </AppShell>
      </StudentSlotsProvider>
    </StudentBookingsProvider>
  )
}
