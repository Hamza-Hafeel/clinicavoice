import Home from './pages/Home'
import DoctorSignOff from './pages/DoctorSignOff'
import { LegalPage } from './pages/Legal'
import LoginPage from './pages/Login'
import PlansPage from './pages/Plans'
import Workspace from './pages/Workspace'
import { useRoute } from './lib/hooks'

export default function App() {
  const route = useRoute()
  if (route === 'app') return <Workspace />
  if (route === 'login') return <LoginPage mode="login" />
  if (route === 'onboarding') return <LoginPage mode="onboarding" />
  if (route === 'plans') return <PlansPage />
  if (route === 'doctor-signoff') return <DoctorSignOff />
  if (route === 'privacy') return <LegalPage kind="privacy" />
  if (route === 'terms') return <LegalPage kind="terms" />
  return <Home />
}
