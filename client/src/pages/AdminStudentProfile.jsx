import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/Button'
import { LoadingState } from '../components/LoadingState'
import { EmptyState } from '../components/EmptyState'
import { StudentProfileView } from '../components/StudentProfileView'

export function AdminStudentProfile() {
  const { userId } = useParams()
  const navigate = useNavigate()
  // One state object rather than three, so a re-fetch for a different userId
  // transitions atomically and the effect needs no synchronous setState.
  const [state, setState] = useState({ loading: true, profile: null, error: '' })

  useEffect(() => {
    // Guards against a slow response for a previous userId landing after a
    // newer one and overwriting it.
    let active = true

    api
      .get(`/admin/students/${userId}`)
      .then((data) => {
        if (active) setState({ loading: false, profile: data.profile, error: '' })
      })
      .catch((err) => {
        if (active) setState({ loading: false, profile: null, error: err.message })
      })

    return () => {
      active = false
    }
  }, [userId])

  const { loading, profile, error } = state

  if (loading) {
    return <LoadingState label="Loading student profile..." />
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageHeader
        title={profile?.name || 'Student Profile'}
        description={profile ? `User ID ${profile.userId}` : `User ID ${userId}`}
        actions={
          <Button variant="secondary" size="sm" onClick={() => navigate(-1)}>
            Back
          </Button>
        }
      />

      {error && (
        <p role="alert" className="mb-4 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {profile ? (
        <StudentProfileView profile={profile} />
      ) : (
        !error && (
          <EmptyState
            title="No student record found"
            description={`No row in the directory matches User ID ${userId}.`}
          />
        )
      )}
    </main>
  )
}
