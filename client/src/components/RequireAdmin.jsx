import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { api } from '../lib/api'
import { AdminNav } from './AdminNav'

export function RequireAdmin({ children }) {
  const [status, setStatus] = useState('checking') // checking | authorized | unauthorized

  useEffect(() => {
    api
      .get('/admin/me')
      .then(() => setStatus('authorized'))
      .catch(() => setStatus('unauthorized'))
  }, [])

  if (status === 'checking') {
    return <p className="p-6 text-[#5B6B7A]">Checking session...</p>
  }

  if (status === 'unauthorized') {
    return <Navigate to="/admin/login" replace />
  }

  return (
    <>
      <AdminNav />
      {children}
    </>
  )
}
