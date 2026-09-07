import { LoginPage } from '../components/LoginPage'

export function AdminLogin() {
  return (
    <LoginPage
      heading="NSTEP Admin"
      subheading="Manage slot releases and bookings."
      loginPath="/admin/auth/login"
      redirectTo="/admin/slots"
    />
  )
}
