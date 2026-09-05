import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { api } from '../lib/api'
import { StudentNav } from './StudentNav'

export function RequireStudent({ children }) {
  const [status, setStatus] = useState('checking') // checking | authorized | unauthorized

  useEffect(() => {
    api
      .get('/auth/me')
      .then((data) => setStatus(data.role === 'student' ? 'authorized' : 'unauthorized'))
      .catch(() => setStatus('unauthorized'))
  }, [])

  if (status === 'checking') {
    return <p className="p-6 text-[#5B6B7A]">Checking session...</p>
  }

  if (status === 'unauthorized') {
    return <Navigate to="/login" replace />
  }

  return (
    <>
      <StudentNav />
      {children}
    </>
  )
}
