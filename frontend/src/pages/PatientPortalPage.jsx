import { useState } from 'react'
import { ArrowRight, CheckCircle2, Plus, ShieldCheck, UserCheck } from 'lucide-react'
import VoiceConsole from '../components/VoiceConsole'

export default function PatientPortalPage({
  encounters,
  selectedEncounter,
  onSelectId,
  health,
  onRefresh,
  onOpenSettingsModal,
  onToast,
  onNavigate,
  onCreateEncounter,
}) {
  const [showWalkIn, setShowWalkIn] = useState(false)
  const [form, setForm] = useState({
    patient_name: '',
    age_sex: '45M',
    city: 'Mangaluru',
    insurer: 'Star Health',
    estimated_bill_inr: 45000,
  })

  async function handleCreate(e) {
    e.preventDefault()
    if (!form.patient_name.trim()) return
    const created = await onCreateEncounter(form)
    if (created) {
      setShowWalkIn(false)
      setForm({ ...form, patient_name: '' })
    }
  }

  return (
    <div className="space-y-5">
      {/* Focused Page Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
            Step 1 of 3 · Patient Waiting Room Kiosk
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0F2942] mt-0.5">
            Speak Symptoms &amp; Insurance Details — No Typing Needed
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Designed for clinic tablets or QR codes. Captures DPDP verbal consent and sends a clean
            pre-visit triage card straight to the doctor.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowWalkIn(!showWalkIn)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-[#0F2942]"
          >
            <Plus className="w-4 h-4" /> New Walk-In Patient
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/doctor')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2942] hover:bg-[#173a5c] text-white text-xs font-bold"
          >
            Next: Doctor Room <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inline Walk-In Form */}
      {showWalkIn && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-2xl border border-teal-300 p-4 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end"
        >
          <div className="sm:col-span-2">
            <label htmlFor="kiosk-name" className="block text-[11px] font-bold text-slate-600 mb-1">
              Patient Name
            </label>
            <input
              id="kiosk-name"
              type="text"
              required
              placeholder="e.g., Suresh Bhat"
              value={form.patient_name}
              onChange={(e) => setForm({ ...form, patient_name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="kiosk-age" className="block text-[11px] font-bold text-slate-600 mb-1">
              Age/Sex
            </label>
            <input
              id="kiosk-age"
              type="text"
              value={form.age_sex}
              onChange={(e) => setForm({ ...form, age_sex: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="kiosk-city" className="block text-[11px] font-bold text-slate-600 mb-1">
              City
            </label>
            <input
              id="kiosk-city"
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="kiosk-insurer" className="block text-[11px] font-bold text-slate-600 mb-1">
              Insurer / TPA
            </label>
            <select
              id="kiosk-insurer"
              value={form.insurer}
              onChange={(e) => setForm({ ...form, insurer: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option>Star Health</option>
              <option>HDFC Ergo</option>
              <option>New India Assurance</option>
              <option>ICICI Lombard</option>
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
          >
            Check In
          </button>
        </form>
      )}

      {/* Clean 2-Column Layout: Select Patient + Voice Intake Kiosk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Select Patient Checking In
          </h2>
          <div className="space-y-2">
            {encounters.map((enc) => {
              const active = selectedEncounter?.id === enc.id
              return (
                <button
                  key={enc.id}
                  type="button"
                  onClick={() => onSelectId(enc.id)}
                  className={`w-full text-left rounded-xl border p-3.5 transition ${
                    active
                      ? 'border-teal-600 bg-teal-50/50 ring-1 ring-teal-600/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold text-slate-500">{enc.id}</span>
                    {enc.dpdp_consent?.granted ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        <UserCheck className="w-3 h-3" /> Consent Logged
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                        Needs Check-In
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-extrabold text-[#0F2942] mt-1">{enc.patient_name}</div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {enc.age_sex} · {enc.city} · {enc.insurer}
                  </div>
                </button>
              )
            })}
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5 text-xs text-slate-700">
            <div className="font-bold text-[#0F2942] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-teal-600" /> DPDP Act 2023 Guardrail
            </div>
            <p>
              Voice capture begins only after explicit patient verbal consent. Phone numbers and ID
              digits are automatically masked before inference.
            </p>
          </div>
        </div>

        <div className="lg:col-span-8 space-y-4">
          <VoiceConsole
            encounter={selectedEncounter}
            health={health}
            forcedMode="patient_intake"
            onRefresh={onRefresh}
            onOpenSettingsModal={onOpenSettingsModal}
            onToast={onToast}
          />

          {selectedEncounter && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" /> Pre-Visit Summary Ready for Doctor Room
                </div>
                <p className="text-sm font-bold text-[#0F2942]">
                  Chief Complaint: {selectedEncounter.intake?.chief_complaint}
                </p>
                <p className="text-xs text-slate-600">
                  Priority: <strong>{selectedEncounter.intake?.triage_level}</strong> · Allergies:{' '}
                  <strong>{selectedEncounter.intake?.allergies}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/doctor')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
              >
                Send Patient to Doctor Room <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
