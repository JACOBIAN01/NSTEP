import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { api } from '../lib/api'
import { AdminShell } from './AdminShell'
import { LoadingState } from './LoadingState'

export function RequireAdmin({ children }) {
  const [status, setStatus] = useState('checking') // checking | authorized | unauthorized

  useEffect(() => {
    api
      .get('/admin/me')
      .then(() => setStatus('authorized'))
      .catch(() => setStatus('unauthorized'))
  }, [])

  if (status === 'checking') {
    return <LoadingState label="Checking session..." />
  }

  if (status === 'unauthorized') {
    return <Navigate to="/admin/login" replace />
  }

  return <AdminShell>{children}</AdminShell>
}
