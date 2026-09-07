import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { AppShell } from './AppShell'

const links = [
  { to: '/admin/slots', label: 'Release/Manage Slots' },
  { to: '/admin/sessions', label: 'Sessions' },
  { to: '/admin/coverage', label: 'Coverage' },
]

export function AdminShell({ username, children }) {
  const navigate = useNavigate()

  async function handleLogout() {
    try {
      await api.post('/admin/auth/logout')
    } finally {
      navigate('/admin/login', { replace: true })
    }
  }

  return (
    <AppShell
      title="NSTEP Admin"
      links={links}
      identity={username || 'Administrator'}
      onLogout={handleLogout}
    >
      {children}
    </AppShell>
  )
}
