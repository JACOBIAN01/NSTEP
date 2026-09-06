import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { Card } from '../components/Card'
import { Field } from '../components/Field'
import { Button } from '../components/Button'

export function AdminLogin() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await api.post('/admin/auth/login', { username, password })
      navigate('/admin/slots')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="text-display font-semibold text-ink">NSTEP Admin</h1>
          <p className="mt-1 text-sm text-ink-muted">Manage slot releases and bookings.</p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Field
              label="Username"
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
            <Field
              label="Password"
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />

            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}

            <Button type="submit" loading={loading} loadingLabel="Signing in..." className="w-full">
              Sign In
            </Button>
          </form>
        </Card>
      </div>
    </main>
  )
}
