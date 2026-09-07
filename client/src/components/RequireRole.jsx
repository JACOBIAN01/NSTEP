import { useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { api } from '../lib/api'
import { LoadingState } from './LoadingState'

// Shared by RequireAdmin and RequireStudent, which differ in which endpoint
// establishes identity, where an unauthorized visitor is sent, and how the
// shell is rendered. isAuthorized defaults to "the request succeeded" (right
// for /admin/me, which is already admin-gated server-side); RequireStudent
// passes its own predicate because /auth/me is shared across roles and only
// the response body says which one this session actually is.
export function RequireRole({ path, loginPath, isAuthorized = () => true, renderShell, children }) {
  const [status, setStatus] = useState('checking') // checking | authorized | unauthorized
  const [data, setData] = useState(null)

  // A ref, not a dependency: isAuthorized is a fresh inline function from the
  // caller on every render, and the identity check below should run once per
  // path, always against whichever predicate is current — not re-fetch
  // whenever the caller happens to re-render with a new function reference.
  const isAuthorizedRef = useRef(isAuthorized)
  useEffect(() => {
    isAuthorizedRef.current = isAuthorized
  })

  useEffect(() => {
    api
      .get(path)
      .then((result) => {
        setData(result)
        setStatus(isAuthorizedRef.current(result) ? 'authorized' : 'unauthorized')
      })
      .catch(() => setStatus('unauthorized'))
  }, [path])

  if (status === 'checking') {
    return <LoadingState label="Checking session..." />
  }

  if (status === 'unauthorized') {
    return <Navigate to={loginPath} replace />
  }

  return renderShell(data, children)
}
