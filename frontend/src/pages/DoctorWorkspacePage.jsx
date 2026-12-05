import { ArrowRight, CheckCircle2, FileCheck2, Lock, ShieldCheck, AlertTriangle } from 'lucide-react'
import { useState } from 'react'
import VoiceConsole from '../components/VoiceConsole'

export default function DoctorWorkspacePage({
  encounters,
  selectedEncounter,
  onSelectId,
  health,
  onRefresh,
  onOpenSettingsModal,
  onToast,
  onNavigate,
}) {
  const [signing, setSigning] = useState(false)
  const soap = selectedEncounter?.soap || {}
  const guardrails = selectedEncounter?.guardrails || {}
  const tpa = selectedEncounter?.tpa_audit || {}
  const isSigned = Boolean(guardrails.doctor_signed_off)
  const readiness = tpa.claim_readiness_pct ?? 0

  async function signOff() {
    if (!selectedEncounter) return
    setSigning(true)
    try {
      const res = await fetch(`/api/encounters/${selectedEncounter.id}/signoff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doctor_name: 'Dr. Arvind Kamath (Attending)' }),
      })
      if (!res.ok) throw new Error('Sign-off failed')
      onToast(`Note signed by Dr. Arvind Kamath · Ready for TPA Desk`)
      await onRefresh()
    } catch (err) {
      onToast(err.message)
    } finally {
      setSigning(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
            Step 2 of 3 · Consultation Room
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0F2942] mt-0.5">
            Doctor 20-Second Ambient Scribe &amp; SOAP Approval
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Review patient pre-triage, dictate findings hands-free, and sign structured ABDM SOAP notes
            with instant TPA gap visibility.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('/tpa')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2942] hover:bg-[#173a5c] text-white text-xs font-bold"
        >
          Next: Insurance &amp; TPA Desk <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Patient Selector Strip */}
      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {encounters.map((enc) => {
          const active = selectedEncounter?.id === enc.id
          return (
            <button
              key={enc.id}
              type="button"
              onClick={() => onSelectId(enc.id)}
              className={`px-4 py-2.5 rounded-xl border text-left shrink-0 transition ${
                active
                  ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-extrabold text-[#0F2942]">
                {enc.id} · {enc.patient_name}
              </div>
              <div className="text-[11px] text-slate-500">
                {enc.intake?.triage_level || 'Routine'} · {enc.insurer}
              </div>
            </button>
          )
        })}
      </div>

      {/* Clean 2-Column Doctor Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 space-y-4">
          {selectedEncounter && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Pre-Visit Intake Summary (From Patient Portal)
              </div>
              <p className="text-sm font-bold text-[#0F2942]">
                {selectedEncounter.intake?.chief_complaint}
              </p>
              <p className="text-xs text-slate-600">
                Duration: <strong>{selectedEncounter.intake?.duration}</strong> · Allergies:{' '}
                <strong>{selectedEncounter.intake?.allergies}</strong>
              </p>
            </div>
          )}

          <VoiceConsole
            encounter={selectedEncounter}
            health={health}
            forcedMode="doctor_scribe"
            onRefresh={onRefresh}
            onOpenSettingsModal={onOpenSettingsModal}
            onToast={onToast}
          />
        </div>

        {/* Right: Structured SOAP Note + Subtle Pre-Auth Warning */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                  Generated Clinical Documentation
                </span>
                <h2 className="text-base font-extrabold text-[#0F2942]">
                  ABDM SOAP Note &amp; ICD-10 Coding
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(selectedEncounter?.icd_codes || []).map((c, i) => (
                  <span
                    key={i}
                    className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-[#0F2942] border border-slate-200"
                  >
                    {c.code} · {c.description}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {[
                ['Subjective', soap.subjective],
                ['Objective', soap.objective],
                ['Assessment (Assistive)', soap.assessment],
                ['Care Plan', soap.plan],
              ].map(([label, val]) => (
                <div key={label} className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    {label}
                  </div>
                  <p className="text-slate-800 leading-relaxed">{val || 'Awaiting dictation...'}</p>
                </div>
              ))}
            </div>

            {/* Subtle Pre-Auth Head-Up for Doctor */}
            {readiness < 85 ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2 text-xs text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>{selectedEncounter?.insurer} Alert ({readiness}% Ready):</strong>{' '}
                    {tpa.missing_items?.[0] || 'Missing documentation before cashless approval.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/tpa')}
                  className="text-xs font-extrabold text-amber-900 underline shrink-0"
                >
                  Fix on TPA Desk →
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-center gap-2 text-xs text-emerald-900 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                {selectedEncounter?.insurer} Cashless Proof Complete ({readiness}% Ready)
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                {isSigned ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span className="font-semibold text-emerald-800">
                      Signed by {guardrails.signed_by || 'Attending Physician'}
                    </span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 text-amber-600" />
                    <span>Physician sign-off required to lock clinical note</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={signOff}
                disabled={signing || isSigned}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
                  isSigned
                    ? 'bg-emerald-600 text-white cursor-default'
                    : 'bg-teal-600 hover:bg-teal-700 text-white'
                }`}
              >
                <FileCheck2 className="w-4 h-4" />
                {isSigned ? 'Signed & Locked' : signing ? 'Signing...' : 'Approve & Sign Note'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
