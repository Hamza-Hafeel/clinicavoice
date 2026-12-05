import Home from './pages/Home'
import { LegalPage } from './pages/Legal'
import Workspace from './pages/Workspace'
import { useRoute } from './lib/hooks'

export default function App() {
  const route = useRoute()
  if (route === 'app') return <Workspace />
  if (route === 'privacy') return <LegalPage kind="privacy" />
  if (route === 'terms') return <LegalPage kind="terms" />
  return <Home />
}
