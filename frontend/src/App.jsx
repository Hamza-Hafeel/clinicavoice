import { useCallback, useEffect, useState } from 'react'
import { Settings, Stethoscope, X } from 'lucide-react'
import LandingPage from './pages/LandingPage'
import PatientPortalPage from './pages/PatientPortalPage'
import DoctorWorkspacePage from './pages/DoctorWorkspacePage'
import TpaDeskPage from './pages/TpaDeskPage'
import CompliancePage from './pages/CompliancePage'

const NAV_LINKS = [
  ['/', 'Overview'],
  ['/patient', '1. Patient Kiosk'],
  ['/doctor', '2. Doctor Room'],
  ['/tpa', '3. TPA Insurance Desk'],
  ['/compliance', 'Compliance & ABDM'],
]

function normalizeRoute(path) {
  const clean = path === '/' ? '/' : path.replace(/\/+$/, '')
  return NAV_LINKS.some(([r]) => r === clean) ? clean : '/'
}

export default function App() {
  const [route, setRoute] = useState(() => normalizeRoute(window.location.pathname))
  const [encounters, setEncounters] = useState([])
  const [selectedId, setSelectedId] = useState('OPD-104')
  const [summary, setSummary] = useState({})
  const [traces, setTraces] = useState([])
  const [health, setHealth] = useState({})
  const [toast, setToast] = useState('')
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [livekitInput, setLivekitInput] = useState('')
  const [adminKeyInput, setAdminKeyInput] = useState('')

  useEffect(() => {
    const onPop = () => setRoute(normalizeRoute(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = useCallback((target) => {
    const next = normalizeRoute(target)
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', next)
    }
    setRoute(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const notify = useCallback((msg) => {
    setToast(msg)
    setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 4500)
  }, [])

  const fetchAll = useCallback(async () => {
    try {
      const [encRes, healthRes] = await Promise.all([
        fetch('/api/encounters'),
        fetch('/api/health'),
      ])
      if (encRes.ok) {
        const data = await encRes.json()
        setEncounters(data.encounters || [])
        setSummary(data.summary || {})
        setTraces(data.traces || [])
      }
      if (healthRes.ok) {
        setHealth(await healthRes.json())
      }
    } catch {}
  }, [])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  const selectedEncounter =
    encounters.find((e) => e.id === selectedId) || encounters[0] || null

  async function saveLivekitUrl(e) {
    e.preventDefault()
    const res = await fetch('/api/config/livekit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Key': adminKeyInput.trim(),
      },
      body: JSON.stringify({ livekit_url: livekitInput }),
    })
    const data = await res.json()
    if (!res.ok) {
      notify(data.detail || 'Unauthorized or invalid LiveKit URL')
      return
    }
    setShowSettingsModal(false)
    setAdminKeyInput('')
    notify('Voice WebRTC transport configured')
    fetchAll()
  }

  async function handleCreateEncounter(newPatient) {
    const res = await fetch('/api/encounters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newPatient),
    })
    if (res.ok) {
      const created = await res.json()
      await fetchAll()
      setSelectedId(created.id)
      notify(`Checked in ${created.patient_name} (${created.id})`)
      return created
    }
    return null
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#0F2942]">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#0F2942] text-white px-4 py-3 rounded-xl shadow-lg text-xs font-semibold border border-teal-400/40 max-w-sm">
          {toast}
        </div>
      )}

      {/* Clean Startup Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-3 text-left shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0F2942] to-[#0D9488] text-white flex items-center justify-center shadow-xs">
              <Stethoscope className="w-4 h-4" />
            </div>
            <div>
              <div className="text-base sm:text-lg font-extrabold tracking-tight text-[#0F2942]">
                ClinicaVoice
              </div>
              <div className="hidden sm:block text-[11px] text-slate-500 -mt-0.5">
                CoastalCare OPD · Mangaluru
              </div>
            </div>
          </button>

          {/* Desktop Dedicated Pages Nav */}
          <nav className="hidden md:flex items-center bg-slate-100 p-1 rounded-xl gap-1">
            {NAV_LINKS.map(([path, label]) => (
              <button
                key={path}
                type="button"
                onClick={() => navigate(path)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                  route === path
                    ? 'bg-white text-[#0F2942] shadow-xs'
                    : 'text-slate-600 hover:text-[#0F2942]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${
                health.voice_ready && health.ai_ready
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  health.voice_ready && health.ai_ready ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              {health.livekit_url_configured ? 'Voice Online' : 'AI Online'}
            </span>
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-500"
              title="Clinic Admin Settings"
              aria-label="Clinic Admin Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Route Bar */}
        <div className="md:hidden px-4 pb-2.5 flex gap-1.5 overflow-x-auto">
          {NAV_LINKS.map(([path, label]) => (
            <button
              key={path}
              type="button"
              onClick={() => navigate(path)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                route === path
                  ? 'bg-[#0F2942] text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Active Route View */}
      <main className="max-w-[1380px] w-full mx-auto px-4 sm:px-6 py-6 flex-1">
        {route === '/' && <LandingPage onNavigate={navigate} summary={summary} />}

        {route === '/patient' && (
          <PatientPortalPage
            encounters={encounters}
            selectedEncounter={selectedEncounter}
            onSelectId={setSelectedId}
            health={health}
            onRefresh={fetchAll}
            onOpenSettingsModal={() => setShowSettingsModal(true)}
            onToast={notify}
            onNavigate={navigate}
            onCreateEncounter={handleCreateEncounter}
          />
        )}

        {route === '/doctor' && (
          <DoctorWorkspacePage
            encounters={encounters}
            selectedEncounter={selectedEncounter}
            onSelectId={setSelectedId}
            health={health}
            onRefresh={fetchAll}
            onOpenSettingsModal={() => setShowSettingsModal(true)}
            onToast={notify}
            onNavigate={navigate}
          />
        )}

        {route === '/tpa' && (
          <TpaDeskPage
            encounters={encounters}
            selectedEncounter={selectedEncounter}
            onSelectId={setSelectedId}
            onRefresh={fetchAll}
            onToast={notify}
            onNavigate={navigate}
          />
        )}

        {route === '/compliance' && (
          <CompliancePage encounter={selectedEncounter} traces={traces} />
        )}
      </main>

      <footer className="border-t border-slate-200/80 bg-white py-3.5 px-4 sm:px-6 text-[11px] text-slate-500">
        <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-[#0F2942]">ClinicaVoice</strong> · Voice-First OPD Scribe &amp; TPA Pre-Auth Copilot
          </span>
          <span>DPDP Act 2023 Consent Logged · ABDM FHIR R4 · Doctor Sign-Off Lock</span>
        </div>
      </footer>

      {/* Protected Admin Transport Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={saveLivekitUrl}
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#0F2942]">
                Clinic Admin · Voice Transport
              </h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                aria-label="Close Settings"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Admin key (<span className="font-mono">X-Admin-Key</span>) required to update the live WebRTC server URL.
            </p>
            <div>
              <label htmlFor="admin-key-input" className="block text-[11px] font-bold text-slate-600 mb-1">
                Admin Key
              </label>
              <input
                id="admin-key-input"
                type="password"
                value={adminKeyInput}
                onChange={(e) => setAdminKeyInput(e.target.value)}
                placeholder="Enter ADMIN_SECRET"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                required
              />
            </div>
            <div>
              <label htmlFor="livekit-url-input" className="block text-[11px] font-bold text-slate-600 mb-1">
                LiveKit Server URL
              </label>
              <input
                id="livekit-url-input"
                type="text"
                value={livekitInput}
                onChange={(e) => setLivekitInput(e.target.value)}
                placeholder="wss://your-app.livekit.cloud"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                required
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
              >
                Save Transport
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
