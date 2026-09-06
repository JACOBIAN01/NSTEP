import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { AppShell } from './AppShell'

const links = [
  { to: '/admin/slots', label: 'Release/Manage Slots' },
  { to: '/admin/bookings', label: 'Bookings' },
]

export function AdminShell({ children }) {
  const navigate = useNavigate()

  async function handleLogout() {
    try {
      await api.post('/admin/auth/logout')
    } finally {
      navigate('/admin/login', { replace: true })
    }
  }

  // The admin has no username — the role is the identity (see /admin/me).
  return (
    <AppShell title="NSTEP Admin" links={links} identity="Administrator" onLogout={handleLogout}>
      {children}
    </AppShell>
  )
}
