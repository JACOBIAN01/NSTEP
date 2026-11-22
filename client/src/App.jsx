import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { StudentLogin } from './pages/StudentLogin'
import { BookSlot } from './pages/BookSlot'
import { MyBookings } from './pages/MyBookings'
import { Profile } from './pages/Profile'
import { AdminLogin } from './pages/AdminLogin'
import { AdminSlotGrid } from './pages/AdminSlotGrid'
import { AdminSessions } from './pages/AdminSessions'
import { AdminCoverage } from './pages/AdminCoverage'
import { AdminStudentProfile } from './pages/AdminStudentProfile'
import { AdminSlotRoster } from './pages/AdminSlotRoster'
import { AdminMarks } from './pages/AdminMarks'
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
        <Route
          path="/profile"
          element={
            <RequireStudent>
              <Profile />
            </RequireStudent>
          }
        />
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route
          path="/admin/slots"
          element={
            <RequireAdmin>
              <AdminSlotGrid />
            </RequireAdmin>
          }
        />
        <Route path="/admin/bookings" element={<Navigate to="/admin/sessions" replace />} />
        <Route
          path="/admin/sessions"
          element={
            <RequireAdmin>
              <AdminSessions />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/coverage"
          element={
            <RequireAdmin>
              <AdminCoverage />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/marks"
          element={
            <RequireAdmin>
              <AdminMarks />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/slots/:slotId/roster"
          element={
            <RequireAdmin>
              <AdminSlotRoster />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/students/:userId"
          element={
            <RequireAdmin>
              <AdminStudentProfile />
            </RequireAdmin>
          }
        />
      </Routes>
    </BrowserRouter>
  )
}

export default App
