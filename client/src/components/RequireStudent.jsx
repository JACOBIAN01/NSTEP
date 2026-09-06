import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { api } from '../lib/api'
import { StudentShell } from './StudentShell'
import { LoadingState } from './LoadingState'

export function RequireStudent({ children }) {
  const [status, setStatus] = useState('checking') // checking | authorized | unauthorized
  // /auth/me already returns the username alongside the role, so the shell can
  // name the signed-in student without a second request.
  const [username, setUsername] = useState('')

  useEffect(() => {
    api
      .get('/auth/me')
      .then((data) => {
        setUsername(data.username ?? '')
        setStatus(data.role === 'student' ? 'authorized' : 'unauthorized')
      })
      .catch(() => setStatus('unauthorized'))
  }, [])

  if (status === 'checking') {
    return <LoadingState label="Checking session..." />
  }

  if (status === 'unauthorized') {
    return <Navigate to="/login" replace />
  }

  return <StudentShell username={username}>{children}</StudentShell>
}
