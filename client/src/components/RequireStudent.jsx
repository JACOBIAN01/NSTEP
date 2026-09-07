import { RequireRole } from './RequireRole'
import { StudentShell } from './StudentShell'

export function RequireStudent({ children }) {
  return (
    <RequireRole
      path="/auth/me"
      loginPath="/login"
      // /auth/me is shared across roles, so a successful response alone
      // doesn't mean this session is a student's.
      isAuthorized={(data) => data.role === 'student'}
      renderShell={(data, kids) => <StudentShell username={data.username ?? ''}>{kids}</StudentShell>}
    >
      {children}
    </RequireRole>
  )
}
