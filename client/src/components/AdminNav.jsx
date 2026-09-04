import { NavLink } from 'react-router-dom'

const linkClass = ({ isActive }) =>
  `text-sm ${isActive ? 'font-semibold text-[#174473]' : 'text-[#5B6B7A] hover:text-[#174473]'}`

export function AdminNav() {
  return (
    <nav className="mb-6 flex gap-4 border-b border-[#D9E2EC] px-6 py-3">
      <NavLink to="/admin/slot-template" className={linkClass}>
        Slot Template
      </NavLink>
      <NavLink to="/admin/slots" className={linkClass}>
        Open/Close Slots
      </NavLink>
      <NavLink to="/admin/bookings" className={linkClass}>
        Bookings
      </NavLink>
    </nav>
  )
}
