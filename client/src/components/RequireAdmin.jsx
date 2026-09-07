import { RequireRole } from './RequireRole'
import { AdminShell } from './AdminShell'

export function RequireAdmin({ children }) {
  return (
    <RequireRole
      path="/admin/me"
      loginPath="/admin/login"
      renderShell={(data, kids) => <AdminShell name={data.name ?? data.username ?? ''}>{kids}</AdminShell>}
    >
      {children}
    </RequireRole>
  )
}
