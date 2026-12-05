import { AlertTriangle, CheckCircle2, ShieldCheck, ArrowLeft } from 'lucide-react'
import PreAuthPanel from '../components/PreAuthPanel'

export default function TpaDeskPage({
  encounters,
  selectedEncounter,
  onSelectId,
  onRefresh,
  onToast,
  onNavigate,
}) {
  return (
    <div className="space-y-5">
      {/* Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
            Step 3 of 3 · Hospital Billing &amp; Cashless Insurance Desk
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0F2942] mt-0.5">
            Catch Missing TPA Proofs Before Submitting Cashless Claims
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Audits signed &amp; in-progress OPD notes against insurer rules (Star Health, HDFC Ergo,
            New India) to prevent avoidable claim deductions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('/compliance')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0F2942] text-xs font-bold"
        >
          View Compliance &amp; ABDM Log
        </button>
      </div>

      {/* Clean 2-Column Layout: Claims Queue + Pre-Auth Verification Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Cashless Claims Queue
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/doctor')}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:underline"
            >
              <ArrowLeft className="w-3 h-3" /> Back to Doctor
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
                  onClick={() => onSelectId(enc.id)}
                  className={`w-full text-left rounded-xl border p-3.5 transition ${
                    active
                      ? 'border-teal-600 bg-teal-50/50 ring-1 ring-teal-600/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-slate-500">{enc.id}</span>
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
                  <div className="text-sm font-extrabold text-[#0F2942] mt-1">
                    {enc.patient_name}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {enc.insurer} · ₹{Number(enc.estimated_bill_inr || 0).toLocaleString('en-IN')}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        <div className="lg:col-span-8">
          <PreAuthPanel
            encounter={selectedEncounter}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        </div>
      </div>
    </div>
  )
}
