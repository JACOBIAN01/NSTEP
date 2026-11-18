import { PageHeader } from '../components/PageHeader'
import { ProfileSkeleton } from '../components/PageSkeletons'
import { EmptyState } from '../components/EmptyState'
import { StudentProfileView } from '../components/StudentProfileView'
import { Alert } from '../components/Alert'
import { useProfileFetch } from '../lib/useProfileFetch'

export function Profile() {
  const { loading, profile, error } = useProfileFetch('/students/me')

  if (loading) {
    return <ProfileSkeleton label="Loading your profile..." />
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageHeader title="My Profile" description="Your details and evaluation results." />

      {error && <Alert className="mb-4">{error}</Alert>}

      {profile ? (
        <StudentProfileView profile={profile} editable />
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
