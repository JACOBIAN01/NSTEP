import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { AppShell } from './AppShell'

const links = [
  { to: '/admin/slots', label: 'Release/Manage Slots' },
  { to: '/admin/sessions', label: 'Sessions' },
  { to: '/admin/coverage', label: 'Coverage' },
  { to: '/admin/marks', label: 'Marks' },
]

export function AdminShell({ name, children }) {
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
      identity={name || 'Administrator'}
      onLogout={handleLogout}
    >
      {children}
    </AppShell>
  )
}
