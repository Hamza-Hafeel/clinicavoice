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
  const [showAdminModal, setShowAdminModal] = useState(false)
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
    setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 4200)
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
        'X-Admin-Key': adminKeyInput,
      },
      body: JSON.stringify({ livekit_url: livekitInput }),
    })
    const data = await res.json()
    if (!res.ok) {
      notify(data.detail || 'Unauthorized or invalid LiveKit URL')
      return
    }
    setShowAdminModal(false)
    setAdminKeyInput('')
    notify('Voice transport endpoint updated securely.')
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
      notify(`Registered ${created.patient_name} (${created.id})`)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#0F2942]">
      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#0F2942] text-white px-4 py-3 rounded-xl shadow-xl text-xs font-semibold border border-teal-400/30 max-w-sm">
          {toast}
        </div>
      )}

      {/* Clean Startup Product Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0F2942] to-[#0D9488] text-white flex items-center justify-center shadow-sm shrink-0">
              <Stethoscope className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-base sm:text-lg font-extrabold tracking-tight text-[#0F2942]">
                  ClinicaVoice
                </span>
                <span className="hidden md:inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  CoastalCare OPD · Mangaluru
                </span>
              </div>
            </div>
          </div>

          {/* Segmented SaaS Nav */}
          <nav className="hidden sm:flex items-center bg-slate-100/90 p-1 rounded-xl gap-1">
            {[
              ['workbench', 'OPD Workbench'],
              ['guardrails', 'Audit & Compliance'],
              ['roi', 'Platform & Pricing'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeTab === id
                    ? 'bg-white text-[#0F2942] shadow-xs'
                    : 'text-slate-600 hover:text-[#0F2942]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Right Status & Settings */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {health.voice_ready && health.ai_ready ? 'Clinical AI Online' : 'Connecting...'}
            </span>
            <button
              type="button"
              onClick={() => setShowAdminModal(true)}
              className="p-2 rounded-lg text-slate-400 hover:text-[#0F2942] hover:bg-slate-100 transition"
              title="Clinic Transport Settings"
              aria-label="Clinic Transport Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Nav Row */}
        <div className="sm:hidden px-4 pb-2.5 flex gap-1.5">
          {[
            ['workbench', 'OPD Desk'],
            ['guardrails', 'Compliance'],
            ['roi', 'Pricing & ABDM'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-bold text-center transition ${
                activeTab === id
                  ? 'bg-[#0F2942] text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 flex-1 space-y-5">
        {/* Clean Hospital Operations KPI Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3.5 shadow-2xs">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Today&apos;s OPD Queue
            </span>
            <div className="text-xl font-extrabold text-[#0F2942] mt-1">
              {summary.total_encounters ?? encounters.length} Patients
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3.5 shadow-2xs">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Needs Pre-Auth Proof
            </span>
            <div className="text-xl font-extrabold text-amber-700 mt-1">
              {summary.flagged_for_proof ?? 0} Flagged
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3.5 shadow-2xs">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Claim-Ready Files
            </span>
            <div className="text-xl font-extrabold text-emerald-700 mt-1">
              {summary.claims_ready ?? 0} Verified
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3.5 shadow-2xs">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Cashless Value At Risk
            </span>
            <div className="text-xl font-extrabold text-rose-700 font-mono mt-1">
              ₹{Number(summary.at_risk_inr || 0).toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {activeTab === 'workbench' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left: OPD Queue */}
            <aside className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-teal-600" /> OPD Patient List
                </h2>
                <button
                  type="button"
                  onClick={() => setShowNewModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F2942] hover:bg-[#173a5c] text-white text-[11px] font-bold transition"
                >
                  <Plus className="w-3.5 h-3.5" /> New Visit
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
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {enc.insurer} · ₹{Number(enc.estimated_bill_inr || 0).toLocaleString('en-IN')}
                      </div>
                    </button>
                  )
                })}
              </div>
            </aside>

            {/* Center: Voice & Ambient Scribe */}
            <section className="lg:col-span-4">
              <VoiceConsole
                encounter={selectedEncounter}
                health={health}
                onRefresh={fetchAll}
                onToast={notify}
              />
            </section>

            {/* Right: Cashless Pre-Auth & SOAP Summary */}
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

      {/* Clean Footer */}
      <footer className="border-t border-slate-200/80 bg-white py-3.5 px-4 sm:px-6 text-[11px] text-slate-500">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-[#0F2942]">ClinicaVoice</strong> · Assistive Clinical Voice &amp; Cashless Pre-Auth Copilot
          </span>
          <span>DPDP Act 2023 Consent Logged · ABDM / FHIR R4 Compatible · Physician Sign-Off Required</span>
        </div>
      </footer>

      {/* Protected Admin Transport Settings Modal */}
      {showAdminModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={saveLivekitUrl}
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#0F2942]">
                Clinic Voice Transport Settings
              </h3>
              <button type="button" onClick={() => setShowAdminModal(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Admin authentication (<span className="font-mono">X-Admin-Key</span>) is required to update WebRTC transport settings.
            </p>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1" htmlFor="lk-url">
                WebRTC Server URL
              </label>
              <input
                id="lk-url"
                type="text"
                value={livekitInput}
                onChange={(e) => setLivekitInput(e.target.value)}
                placeholder="wss://your-voice-room.livekit.cloud"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1" htmlFor="adm-key">
                Admin Key
              </label>
              <input
                id="adm-key"
                type="password"
                value={adminKeyInput}
                onChange={(e) => setAdminKeyInput(e.target.value)}
                placeholder="Enter ADMIN_SECRET from server .env"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                required
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAdminModal(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0F2942] hover:bg-[#173a5c] text-white text-xs font-bold"
              >
                Save Settings
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Visit Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={createEncounter}
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#0F2942]">Register OPD Patient</h3>
              <button type="button" onClick={() => setShowNewModal(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <input
              type="text"
              aria-label="Patient Full Name"
              placeholder="Patient Full Name (e.g., Suresh Bhat)"
              value={newPatient.patient_name}
              onChange={(e) => setNewPatient({ ...newPatient, patient_name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              required
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                aria-label="Age and Sex"
                placeholder="Age / Sex (e.g. 50M)"
                value={newPatient.age_sex}
                onChange={(e) => setNewPatient({ ...newPatient, age_sex: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                aria-label="City"
                placeholder="City"
                value={newPatient.city}
                onChange={(e) => setNewPatient({ ...newPatient, city: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Insurance Provider"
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
                type="number"
                aria-label="Estimated Bill INR"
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
                Create Visit
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
