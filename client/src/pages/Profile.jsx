import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { PageHeader } from '../components/PageHeader'
import { LoadingState } from '../components/LoadingState'
import { EmptyState } from '../components/EmptyState'
import { StudentProfileView } from '../components/StudentProfileView'
import { Alert } from '../components/Alert'

export function Profile() {
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get('/students/me')
      .then((data) => setProfile(data.profile))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return <LoadingState label="Loading your profile..." />
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageHeader title="My Profile" description="Your details and evaluation results." />

      {error && <Alert className="mb-4">{error}</Alert>}

      {profile ? (
        <StudentProfileView profile={profile} />
      ) : (
        !error && (
          <EmptyState
            title="No student record found"
            description="Your account exists but has no directory entry yet. Contact your administrator."
          />
        )
      )}
    </main>
  )
}
