import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { Card } from './Card'
import { Field } from './Field'
import { Button } from './Button'
import { Alert } from './Alert'

// Shared by AdminLogin and StudentLogin, which differ only in heading text,
// which endpoint they post to, where a successful login redirects, and an
// optional footnote below the card.
export function LoginPage({ heading, subheading, loginPath, redirectTo, footnote }) {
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
      await api.post(loginPath, { username, password })
      navigate(redirectTo)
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
          <h1 className="text-display font-semibold text-ink">{heading}</h1>
          <p className="mt-1 text-sm text-ink-muted">{subheading}</p>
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

            {error && <Alert>{error}</Alert>}

            <Button type="submit" loading={loading} loadingLabel="Signing in..." className="w-full">
              Sign In
            </Button>
          </form>
        </Card>

        {footnote && <p className="mt-6 text-center text-xs text-ink-muted">{footnote}</p>}
      </div>
    </main>
  )
}
