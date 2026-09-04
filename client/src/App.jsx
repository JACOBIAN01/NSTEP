import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AdminLogin } from './pages/AdminLogin'
import { AdminSlotTemplate } from './pages/AdminSlotTemplate'
import { AdminSlotGrid } from './pages/AdminSlotGrid'
import { AdminBookings } from './pages/AdminBookings'
import { RequireAdmin } from './components/RequireAdmin'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/admin/login" replace />} />
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route
          path="/admin/slot-template"
          element={
            <RequireAdmin>
              <AdminSlotTemplate />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/slots"
          element={
            <RequireAdmin>
              <AdminSlotGrid />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/bookings"
          element={
            <RequireAdmin>
              <AdminBookings />
            </RequireAdmin>
          }
        />
      </Routes>
    </BrowserRouter>
  )
}

export default App
