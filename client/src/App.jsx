import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { StudentLogin } from './pages/StudentLogin'
import { BookSlot } from './pages/BookSlot'
import { MyBookings } from './pages/MyBookings'
import { AdminLogin } from './pages/AdminLogin'
import { AdminSlotTemplate } from './pages/AdminSlotTemplate'
import { AdminSlotGrid } from './pages/AdminSlotGrid'
import { AdminBookings } from './pages/AdminBookings'
import { RequireAdmin } from './components/RequireAdmin'
import { RequireStudent } from './components/RequireStudent'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<StudentLogin />} />
        <Route
          path="/book"
          element={
            <RequireStudent>
              <BookSlot />
            </RequireStudent>
          }
        />
        <Route
          path="/my-bookings"
          element={
            <RequireStudent>
              <MyBookings />
            </RequireStudent>
          }
        />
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
