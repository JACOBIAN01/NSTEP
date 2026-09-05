import { NavLink, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'

const linkClass = ({ isActive }) =>
  `text-sm ${isActive ? 'font-semibold text-[#174473]' : 'text-[#5B6B7A] hover:text-[#174473]'}`

export function AdminNav() {
  const navigate = useNavigate()

  async function handleLogout() {
    try {
      await api.post('/admin/auth/logout')
    } finally {
      navigate('/admin/login', { replace: true })
    }
  }

  return (
    <nav className="mb-6 flex items-center gap-4 border-b border-[#D9E2EC] px-6 py-3">
      <NavLink to="/admin/slot-template" className={linkClass}>
        Slot Template
      </NavLink>
      <NavLink to="/admin/slots" className={linkClass}>
        Open/Close Slots
      </NavLink>
      <NavLink to="/admin/bookings" className={linkClass}>
        Bookings
      </NavLink>
      <button
        type="button"
        onClick={handleLogout}
        className="ml-auto text-sm text-[#5B6B7A] hover:text-[#174473]"
      >
        Log Out
      </button>
    </nav>
  )
}
