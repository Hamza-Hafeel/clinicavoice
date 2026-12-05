import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Settings,
  ShieldCheck,
  Stethoscope,
  X,
} from 'lucide-react'
import VoiceConsole from './components/VoiceConsole'
import PreAuthPanel from './components/PreAuthPanel'
import GuardrailsTab from './components/GuardrailsTab'
import RoiPilotTab from './components/RoiPilotTab'

export default function App() {
  const [activeTab, setActiveTab] = useState('workbench')
  const [encounters, setEncounters] = useState([])
  const [selectedId, setSelectedId] = useState('OPD-104')
  const [summary, setSummary] = useState({})
  const [traces, setTraces] = useState([])
  const [health, setHealth] = useState({})
  const [toast, setToast] = useState('')
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [livekitInput, setLivekitInput] = useState('')
  const [adminKeyInput, setAdminKeyInput] = useState('')
  const [showNewModal, setShowNewModal] = useState(false)
  const [newPatient, setNewPatient] = useState({
    patient_name: '',
    age_sex: '48M',
    city: 'Mangaluru',
    insurer: 'Star Health',
    estimated_bill_inr: 45000,
  })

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

  async function createEncounter(e) {
    e.preventDefault()
    if (!newPatient.patient_name.trim()) return
    const res = await fetch('/api/encounters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newPatient),
    })
    if (res.ok) {
      const created = await res.json()
      setShowNewModal(false)
      setNewPatient({ ...newPatient, patient_name: '' })
      await fetchAll()
      setSelectedId(created.id)
      notify(`Added ${created.id} · ${created.patient_name}`)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FB]">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#0F2942] text-white px-4 py-3 rounded-xl shadow-lg text-xs font-semibold border border-teal-400/40 max-w-sm">
          {toast}
        </div>
      )}

      {/* Clean Startup Product Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0F2942] text-white flex items-center justify-center shadow-xs">
              <Stethoscope className="w-5 h-5 text-teal-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[#0F2942]">
                  ClinicaVoice
                </h1>
                <span className="hidden sm:inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  CoastalCare OPD · Mangaluru
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Ambient OPD Scribe &amp; Cashless Pre-Auth Guardrail
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
              {health.livekit_url_configured ? 'Voice & AI Online' : 'Clinical AI Online'}
            </span>
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
              title="Clinic Administrator Settings"
              aria-label="Clinic Administrator Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex gap-1 sm:gap-2 overflow-x-auto border-t border-slate-100">
          {[
            ['workbench', 'OPD Workspace'],
            ['guardrails', `Compliance (${traces.length})`],
            ['roi', 'ABDM & Plans'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition ${
                activeTab === id
                  ? 'border-teal-600 text-[#0F2942]'
                  : 'border-transparent text-slate-500 hover:text-[#0F2942]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 flex-1 space-y-5">
        {/* Compact Hospital Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-slate-200/90 px-4 py-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Active OPD Queue</span>
            <div className="text-xl font-extrabold text-[#0F2942] mt-0.5">
              {summary.total_encounters ?? encounters.length} Patients
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/90 px-4 py-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Pre-Auth Attention</span>
            <div className="text-xl font-extrabold text-amber-700 mt-0.5">
              {summary.flagged_for_proof ?? 0} Pending Proof
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/90 px-4 py-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Claims Cleared (&ge;85%)</span>
            <div className="text-xl font-extrabold text-emerald-700 mt-0.5">
              {summary.claims_ready ?? 0} Verified
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/90 px-4 py-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Cashless Revenue At Risk</span>
            <div className="text-xl font-extrabold text-rose-700 font-mono mt-0.5">
              ₹{Number(summary.at_risk_inr || 0).toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {activeTab === 'workbench' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <aside className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-teal-600" /> Patient Queue
                </h2>
                <button
                  type="button"
                  onClick={() => setShowNewModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F2942] hover:bg-[#173a5c] text-white text-[11px] font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> New Patient
                </button>
              </div>

              <div className="space-y-2">
                {encounters.map((enc) => {
                  const readiness = enc.tpa_audit?.claim_readiness_pct ?? 0
                  const active = selectedEncounter?.id === enc.id
                  const isSigned = enc.guardrails?.doctor_signed_off
                  return (
                    <button
                      key={enc.id}
                      type="button"
                      onClick={() => setSelectedId(enc.id)}
                      className={`w-full text-left rounded-xl border p-3 transition ${
                        active
                          ? 'border-teal-600 bg-teal-50/50 ring-1 ring-teal-600/20'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-slate-500">
                          {enc.id}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isSigned
                              ? 'bg-emerald-100 text-emerald-800'
                              : readiness >= 85
                              ? 'bg-teal-100 text-teal-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isSigned ? (
                            <>
                              <ShieldCheck className="w-3 h-3" /> Signed
                            </>
                          ) : readiness >= 85 ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" /> {readiness}% Ready
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="w-3 h-3" /> {readiness}% Risk
                            </>
                          )}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-[#0F2942] mt-1">
                        {enc.patient_name}
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {enc.insurer} · ₹{Number(enc.estimated_bill_inr || 0).toLocaleString('en-IN')}
                      </div>
                    </button>
                  )
                })}
              </div>
            </aside>

            <section className="lg:col-span-4">
              <VoiceConsole
                encounter={selectedEncounter}
                health={health}
                onRefresh={fetchAll}
                onOpenSettingsModal={() => setShowSettingsModal(true)}
                onToast={notify}
              />
            </section>

            <section className="lg:col-span-5">
              <PreAuthPanel
                encounter={selectedEncounter}
                onRefresh={fetchAll}
                onToast={notify}
              />
            </section>
          </div>
        )}

        {activeTab === 'guardrails' && (
          <GuardrailsTab encounter={selectedEncounter} traces={traces} />
        )}

        {activeTab === 'roi' && <RoiPilotTab encounter={selectedEncounter} />}
      </main>

      {/* Admin Settings Modal (Protected by X-Admin-Key) */}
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
              Update real-time WebRTC endpoint (requires clinic administrator key).
            </p>
            <div>
              <label htmlFor="admin-key-input" className="block text-[11px] font-bold text-slate-600 mb-1">
                Admin Key
              </label>
              <input
                id="admin-key-input"
                name="admin-key-input"
                type="password"
                value={adminKeyInput}
                onChange={(e) => setAdminKeyInput(e.target.value)}
                placeholder="Enter ADMIN_SECRET"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                required
              />
            </div>
            <div>
              <label htmlFor="livekit-url-input" className="block text-[11px] font-bold text-slate-600 mb-1">
                LiveKit Server URL
              </label>
              <input
                id="livekit-url-input"
                name="livekit-url-input"
                type="text"
                value={livekitInput}
                onChange={(e) => setLivekitInput(e.target.value)}
                placeholder="wss://your-app.livekit.cloud"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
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

      {/* New Patient Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={createEncounter}
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#0F2942]">Register Walk-In Patient</h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                aria-label="Close Register Modal"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div>
              <label htmlFor="new-pat-name" className="sr-only">Patient Full Name</label>
              <input
                id="new-pat-name"
                name="new-pat-name"
                type="text"
                placeholder="Patient Full Name (e.g., Suresh Bhat)"
                value={newPatient.patient_name}
                onChange={(e) => setNewPatient({ ...newPatient, patient_name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                id="new-pat-age"
                name="new-pat-age"
                aria-label="Age and Sex"
                type="text"
                placeholder="Age / Sex (e.g. 50M)"
                value={newPatient.age_sex}
                onChange={(e) => setNewPatient({ ...newPatient, age_sex: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                id="new-pat-city"
                name="new-pat-city"
                aria-label="City"
                type="text"
                placeholder="City"
                value={newPatient.city}
                onChange={(e) => setNewPatient({ ...newPatient, city: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                id="new-pat-insurer"
                name="new-pat-insurer"
                aria-label="Insurer"
                value={newPatient.insurer}
                onChange={(e) => setNewPatient({ ...newPatient, insurer: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                <option>Star Health</option>
                <option>HDFC Ergo</option>
                <option>New India Assurance</option>
                <option>ICICI Lombard</option>
              </select>
              <input
                id="new-pat-bill"
                name="new-pat-bill"
                aria-label="Estimated Bill INR"
                type="number"
                placeholder="Est. Bill (INR)"
                value={newPatient.estimated_bill_inr}
                onChange={(e) =>
                  setNewPatient({ ...newPatient, estimated_bill_inr: Number(e.target.value) || 35000 })
                }
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0F2942] text-white text-xs font-bold"
              >
                Register Patient
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
