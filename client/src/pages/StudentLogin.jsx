import { LoginPage } from '../components/LoginPage'

export function StudentLogin() {
  return (
    <LoginPage
      heading="NSTEP"
      subheading="Sign in to book your slot."
      loginPath="/auth/login"
      redirectTo="/book"
      footnote="Credentials are issued by your administrator."
    />
  )
}
