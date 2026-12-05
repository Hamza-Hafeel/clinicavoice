import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  ShieldCheck,
  Sparkles,
  Lock,
  Printer,
} from 'lucide-react'

const CLINICAL_MACROS = {
  'OPD-104':
    'Baseline vitals recorded: BP 102/70 mmHg, Pulse 98/min, Temp 101.6F, SpO2 98% RA. Both Positive NS1 Antigen report and formal CBC lab report (platelets 74,000/cumm) from treating hospital lab attached.',
  'OPD-105':
    'Patient completed 8 weeks supervised physiotherapy and oral NSAIDs with persistent locking. Positive McMurray test; pre-op vitals BP 124/78, HR 76.',
}

export default function PreAuthPanel({ encounter, onRefresh, onToast }) {
  const [addendum, setAddendum] = useState('')
  const [resolving, setResolving] = useState(false)
  const [signing, setSigning] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)

  if (!encounter) return null

  const tpa = encounter.tpa_audit || {}
  const soap = encounter.soap || {}
  const guardrails = encounter.guardrails || {}
  const readiness = tpa.claim_readiness_pct ?? 0
  const isReady = readiness >= 85
  const isSigned = Boolean(guardrails.doctor_signed_off)

  async function resolveGaps(textOverride) {
    const text = (textOverride ?? addendum).trim()
    if (!text) return
    setResolving(true)
    try {
      const res = await fetch(`/api/encounters/${encounter.id}/resolve-gap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ addendum_text: text }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Resolution failed')
      setAddendum('')
      onToast(
        `Pre-auth readiness updated to ${data.tpa_audit?.claim_readiness_pct}% (${encounter.insurer})`
      )
      await onRefresh()
    } catch (err) {
      onToast(err.message || 'Could not verify addendum')
    } finally {
      setResolving(false)
    }
  }

  async function signOff() {
    setSigning(true)
    try {
      const res = await fetch(`/api/encounters/${encounter.id}/signoff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doctor_name: 'Dr. Arvind Kamath (Attending)' }),
      })
      if (!res.ok) throw new Error('Sign-off failed')
      onToast(`Signed off ${encounter.id} · Pre-Auth packet ready`)
      await onRefresh()
    } catch (err) {
      onToast(err.message)
    } finally {
      setSigning(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Cashless Pre-Auth Verification Card */}
      <div
        className={`rounded-2xl border p-5 shadow-xs transition ${
          isReady
            ? 'bg-emerald-50/60 border-emerald-200'
            : 'bg-amber-50/70 border-amber-300/90'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Cashless Pre-Auth Readiness
            </span>
            <h3 className="text-base font-extrabold text-[#0F2942] mt-0.5 flex flex-wrap items-center gap-2">
              {encounter.insurer}
              <span className="font-mono text-xs font-medium text-slate-500">
                {encounter.policy_no}
              </span>
            </h3>
            <p className="text-[11px] text-slate-600 mt-0.5">{tpa.rule_reference}</p>
          </div>

          <div className="text-right shrink-0">
            <div
              className={`text-2xl font-extrabold font-mono ${
                isReady ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {readiness}%
            </div>
            <div className="text-[11px] font-semibold text-slate-600">
              {isReady ? 'Ready for TPA' : `${tpa.denial_risk_pct}% Denial Risk`}
            </div>
          </div>
        </div>

        <div className="mt-3 h-2.5 w-full bg-white/90 rounded-full overflow-hidden border border-slate-200">
          <div
            className={`h-full transition-all duration-500 ${
              isReady ? 'bg-emerald-600' : 'bg-amber-500'
            }`}
            style={{ width: `${readiness}%` }}
          />
        </div>

        {!isReady && tpa.estimated_deduction_at_risk_inr > 0 && (
          <div className="mt-3 flex items-center justify-between rounded-xl bg-white/90 border border-amber-200 px-3 py-2 text-xs">
            <span className="font-semibold text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              Est. Claim Value at Risk Without Proof
            </span>
            <span className="font-mono font-bold text-rose-700">
              ₹{Number(tpa.estimated_deduction_at_risk_inr).toLocaleString('en-IN')}
            </span>
          </div>
        )}

        <div className="mt-3 space-y-1.5">
          {(tpa.checked_items || []).map((item, idx) => (
            <div key={idx} className="flex items-start gap-2 text-xs text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{item}</span>
            </div>
          ))}
          {(tpa.missing_items || []).map((item, idx) => (
            <div key={idx} className="flex items-start gap-2 text-xs text-amber-950 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{item}</span>
            </div>
          ))}
        </div>

        {!isSigned && (tpa.missing_items || []).length > 0 && (
          <div className="mt-4 pt-3 border-t border-amber-200/80 space-y-2">
            {tpa.suggested_follow_up_question && (
              <p className="text-[11px] italic text-amber-900 bg-white/80 rounded-lg px-2.5 py-1.5 border border-amber-200/70">
                Suggested Voice Prompt: &ldquo;{tpa.suggested_follow_up_question}&rdquo;
              </p>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <label htmlFor="tpa-addendum" className="sr-only">
                Clinical proof addendum
              </label>
              <input
                id="tpa-addendum"
                name="tpa-addendum"
                type="text"
                value={addendum}
                onChange={(e) => setAddendum(e.target.value)}
                placeholder="Add vitals, lab attachment, or clinical history..."
                className="flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs text-[#0F2942] focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="button"
                disabled={resolving || !addendum.trim()}
                onClick={() => resolveGaps()}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold shrink-0"
              >
                {resolving ? 'Verifying...' : 'Verify Proof'}
              </button>
            </div>
            {CLINICAL_MACROS[encounter.id] && (
              <button
                type="button"
                disabled={resolving}
                onClick={() => resolveGaps(CLINICAL_MACROS[encounter.id])}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0F2942] hover:text-teal-700 underline"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                Apply Quick Macro: Attach Vitals &amp; Lab Report
              </button>
            )}
          </div>
        )}
      </div>

      {/* Structured Clinical Note & Sign-Off */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
              Structured Clinical Record
            </span>
            <h3 className="text-sm font-extrabold text-[#0F2942]">
              ABDM SOAP Note &amp; ICD-10 Coding
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(encounter.icd_codes || []).map((c, idx) => (
              <span
                key={idx}
                className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-[#0F2942] border border-slate-200"
                title={c.description}
              >
                {c.code} · {c.description}
              </span>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {[
            ['Subjective', soap.subjective],
            ['Objective', soap.objective],
            ['Assessment (Assistive)', soap.assessment],
            ['Care Plan', soap.plan],
          ].map(([label, val]) => (
            <div key={label} className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                {label}
              </div>
              <p className="text-slate-800 leading-relaxed">{val || 'Awaiting clinical dictation...'}</p>
            </div>
          ))}
        </div>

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
                <span>Attending physician sign-off required before TPA submission</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isSigned && (
              <button
                type="button"
                onClick={() => setShowExportModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-[#0F2942]"
              >
                <Printer className="w-3.5 h-3.5" /> Pre-Auth Packet
              </button>
            )}
            <button
              type="button"
              onClick={signOff}
              disabled={signing || isSigned}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-xs transition ${
                isSigned
                  ? 'bg-emerald-600 text-white cursor-default'
                  : 'bg-teal-600 hover:bg-teal-700 text-white'
              }`}
            >
              <FileCheck2 className="w-4 h-4" />
              {isSigned ? 'Signed & Export Ready' : signing ? 'Signing...' : 'Approve & Sign Off'}
            </button>
          </div>
        </div>
      </div>

      {showExportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <span className="text-[11px] font-bold uppercase text-teal-700">
                  Cashless Pre-Auth &amp; DPDP Audit Packet
                </span>
                <h4 className="text-lg font-extrabold text-[#0F2942]">
                  {encounter.id} · {encounter.patient_name} ({encounter.insurer})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold"
              >
                Close
              </button>
            </div>
            <div className="text-xs space-y-2 text-slate-700">
              <p><strong>Policy Number:</strong> {encounter.policy_no} · <strong>Claim Readiness:</strong> {readiness}%</p>
              <p><strong>DPDP Consent:</strong> {encounter.dpdp_consent?.mode} ({encounter.dpdp_consent?.timestamp})</p>
              <p><strong>Subjective:</strong> {soap.subjective}</p>
              <p><strong>Objective:</strong> {soap.objective}</p>
              <p><strong>Assessment:</strong> {soap.assessment}</p>
              <p><strong>Care Plan:</strong> {soap.plan}</p>
              <p><strong>Physician Sign-Off:</strong> {guardrails.signed_by} · {guardrails.signed_at}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
