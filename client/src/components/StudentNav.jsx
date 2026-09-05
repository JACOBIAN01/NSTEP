import { NavLink, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'

const linkClass = ({ isActive }) =>
  `text-sm ${isActive ? 'font-semibold text-[#174473]' : 'text-[#5B6B7A] hover:text-[#174473]'}`

export function StudentNav() {
  const navigate = useNavigate()

  async function handleLogout() {
    try {
      await api.post('/auth/logout')
    } finally {
      navigate('/login', { replace: true })
    }
  }

  return (
    <nav className="mb-6 flex items-center gap-4 border-b border-[#D9E2EC] px-6 py-3">
      <NavLink to="/book" className={linkClass}>
        Book a Slot
      </NavLink>
      <NavLink to="/my-bookings" className={linkClass}>
        My Bookings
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
