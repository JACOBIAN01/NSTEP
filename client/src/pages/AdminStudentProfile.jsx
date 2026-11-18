import { useParams, useNavigate } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/Button'
import { ProfileSkeleton } from '../components/PageSkeletons'
import { EmptyState } from '../components/EmptyState'
import { StudentProfileView } from '../components/StudentProfileView'
import { Alert } from '../components/Alert'
import { useProfileFetch } from '../lib/useProfileFetch'

export function AdminStudentProfile() {
  const { userId } = useParams()
  const navigate = useNavigate()
  const { loading, profile, error } = useProfileFetch(`/admin/students/${userId}`)

  if (loading) {
    return <ProfileSkeleton label="Loading student profile..." withAction />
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

      {error && <Alert className="mb-4">{error}</Alert>}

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
