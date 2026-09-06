import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { AppShell } from './AppShell'
import { StudentBookingsProvider } from './StudentBookingsProvider'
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
      <AppShell title="NSTEP" links={links} identity={username} banner={<VivaBar />} onLogout={handleLogout}>
        {children}
      </AppShell>
    </StudentBookingsProvider>
  )
}
