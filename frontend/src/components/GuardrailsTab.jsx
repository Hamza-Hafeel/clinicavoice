import { ShieldCheck, AlertTriangle, Activity, FileClock } from 'lucide-react'

export default function GuardrailsTab({ encounter, traces }) {
  const checks = encounter?.guardrails?.checks || []

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
            Clinical Governance &amp; Privacy
          </span>
          <h2 className="text-lg font-extrabold text-[#0F2942] mt-0.5">
            DPDP Consent &amp; Safety Gates ({encounter?.id})
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Automated checks enforced on every patient interaction, clinical summary, and insurer submission.
          </p>
        </div>

        <div className="space-y-2.5">
          {checks.map((c, idx) => (
            <div
              key={idx}
              className={`rounded-xl border p-3 flex items-start gap-3 ${
                c.status === 'PASS'
                  ? 'bg-emerald-50/60 border-emerald-200'
                  : 'bg-amber-50/70 border-amber-200'
              }`}
            >
              {c.status === 'PASS' ? (
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#0F2942]">{c.rule}</span>
                  <span
                    className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      c.status === 'PASS'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">{c.detail}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-[#0F2942] text-white p-4 space-y-2 text-xs">
          <div className="font-bold flex items-center gap-2">
            <Activity className="w-4 h-4 text-teal-300" />
            Mandatory Hospital Policy Invariants
          </div>
          <ul className="space-y-1 text-slate-200 list-disc pl-4">
            <li>Assistive only: zero autonomous prescriptions without attending sign-off.</li>
            <li>Personal phone and ID numbers masked before external clinical inference (DPDP Act 2023).</li>
            <li>Missing vitals or diagnostics are explicitly flagged rather than inferred.</li>
          </ul>
        </div>
      </div>

      <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
              Immutable Activity Log
            </span>
            <h2 className="text-lg font-extrabold text-[#0F2942] flex items-center gap-2">
              <FileClock className="w-4 h-4 text-teal-600 shrink-0" />
              Voice Session, Tool &amp; Compliance Audit Trail
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-500 whitespace-nowrap shrink-0">
            {traces?.length || 0} events
          </span>
        </div>

        <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
          {(traces || []).map((t) => (
            <div
              key={t.id}
              className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 flex items-start justify-between gap-3"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#0F2942] text-white">
                    {t.category}
                  </span>
                  <span className="text-xs font-bold text-[#0F2942]">{t.title}</span>
                  {t.encounter_id && (
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                      {t.encounter_id}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600">{t.detail}</p>
              </div>
              <span
                className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                  t.status === 'PASS'
                    ? 'bg-emerald-100 text-emerald-800'
                    : t.status === 'ERROR'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {t.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
