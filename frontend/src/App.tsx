import Home from './pages/Home'
import Workspace from './pages/Workspace'
import { useRoute } from './lib/hooks'

export default function App() {
  const route = useRoute()
  return route === 'app' ? <Workspace /> : <Home />
}
