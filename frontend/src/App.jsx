import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Plus,
  ShieldCheck,
  Stethoscope,
  Wifi,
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
  const [showLivekitModal, setShowLivekitModal] = useState(false)
  const [livekitInput, setLivekitInput] = useState('')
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
        const h = await healthRes.json()
        setHealth(h)
        if (h.livekit_url) setLivekitInput((prev) => prev || h.livekit_url)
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ livekit_url: livekitInput }),
    })
    const data = await res.json()
    if (!res.ok) {
      notify(data.detail || 'Invalid LiveKit URL')
      return
    }
    setShowLivekitModal(false)
    notify('Saved LiveKit WebRTC server URL!')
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
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#0F2942] text-white px-4 py-3 rounded-xl shadow-lg text-xs font-semibold border border-teal-400/40 max-w-sm">
          {toast}
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0F2942] text-white flex items-center justify-center shadow-sm">
              <Stethoscope className="w-5 h-5 text-teal-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[#0F2942]">
                  ClinicaVoice
                </h1>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                  Team ForkNMerge · #18
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                OPD Voice Triage · Ambient SOAP Scribe · TPA Pre-Auth Guardrail
              </p>
            </div>
          </div>

          {/* Live Stack Indicators + Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              AWS Bedrock
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
              Hey Koala API
            </span>
            <button
              type="button"
              onClick={() => setShowLivekitModal(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                health.livekit_url_configured
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
              }`}
            >
              <Wifi className="w-3 h-3" />
              {health.livekit_url_configured ? 'LiveKit Connected' : 'Set LiveKit URL'}
            </button>
          </div>
        </div>

        {/* Sub-nav Tabs */}
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto border-t border-slate-100">
          {[
            ['workbench', 'Clinical Workbench'],
            ['guardrails', `Guardrails & Live Traces (${traces.length})`],
            ['roi', 'Hospital ROI & ABDM Bundle'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition ${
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

      {/* Main Content */}
      <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 flex-1 space-y-5">
        {/* Compact Metrics Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-slate-200/90 px-4 py-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Active OPD Queue</span>
            <div className="text-xl font-extrabold text-[#0F2942] mt-0.5">
              {summary.total_encounters ?? encounters.length} Encounters
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/90 px-4 py-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase">TPA Pre-Auth Flagged</span>
            <div className="text-xl font-extrabold text-amber-700 mt-0.5">
              {summary.flagged_for_proof ?? 0} Pending Proof
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/90 px-4 py-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Claims Ready (&ge;85%)</span>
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
            {/* Left OPD Patient Queue */}
            <aside className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-teal-600" /> OPD Queue
                </h2>
                <button
                  type="button"
                  onClick={() => setShowNewModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F2942] hover:bg-[#173a5c] text-white text-[11px] font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> Walk-In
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

            {/* Center: Voice & Dictation Console */}
            <section className="lg:col-span-4">
              <VoiceConsole
                encounter={selectedEncounter}
                health={health}
                onRefresh={fetchAll}
                onOpenLivekitModal={() => setShowLivekitModal(true)}
                onToast={notify}
              />
            </section>

            {/* Right: TPA Pre-Auth Guardrail + SOAP + Sign-Off */}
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

      {/* Modal: Save LiveKit Server URL */}
      {showLivekitModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={saveLivekitUrl}
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#0F2942]">
                Configure LiveKit WebRTC URL
              </h3>
              <button type="button" onClick={() => setShowLivekitModal(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Hey Koala returns your room token via <span className="font-mono">/webCall</span>.
              Ask <span className="font-semibold">#help-desk</span> on Discord for the LiveKit server{' '}
              <span className="font-mono">wss://...livekit.cloud</span> URL and paste it below to connect live audio.
            </p>
            <input
              type="text"
              value={livekitInput}
              onChange={(e) => setLivekitInput(e.target.value)}
              placeholder="wss://heykoala-xxxx.livekit.cloud"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLivekitModal(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
              >
                Save URL
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: New Walk-In Patient */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={createEncounter}
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#0F2942]">New Walk-In Encounter</h3>
              <button type="button" onClick={() => setShowNewModal(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <input
              type="text"
              placeholder="Patient Full Name (e.g., Suresh Bhat)"
              value={newPatient.patient_name}
              onChange={(e) => setNewPatient({ ...newPatient, patient_name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              required
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Age / Sex (e.g. 50M)"
                value={newPatient.age_sex}
                onChange={(e) => setNewPatient({ ...newPatient, age_sex: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="City"
                value={newPatient.city}
                onChange={(e) => setNewPatient({ ...newPatient, city: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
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
                Create Patient
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
