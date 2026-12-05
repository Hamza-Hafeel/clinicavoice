import { Building2, IndianRupee, MapPin, FileJson, CheckCircle2 } from 'lucide-react'

export default function RoiPilotTab({ encounter }) {
  const fhirBundle = {
    resourceType: 'Bundle',
    type: 'document',
    timestamp: encounter?.updated_at,
    meta: { profile: ['https://nrces.in/ndhm/fhir/r4/StructureDefinition/OPConsultRecord'] },
    entry: [
      {
        resource: {
          resourceType: 'Patient',
          id: encounter?.id,
          name: [{ text: encounter?.patient_name }],
          address: [{ city: encounter?.city, state: 'Karnataka', country: 'IN' }],
        },
      },
      {
        resource: {
          resourceType: 'Condition',
          code: {
            coding: (encounter?.icd_codes || []).map((c) => ({
              system: 'http://hl7.org/fhir/sid/icd-10',
              code: c.code,
              display: c.description,
            })),
          },
          note: [{ text: encounter?.soap?.assessment }],
        },
      },
      {
        resource: {
          resourceType: 'Claim',
          status: encounter?.guardrails?.doctor_signed_off ? 'active' : 'draft',
          insurer: { display: encounter?.insurer },
          supportingInfo: encounter?.tpa_audit?.checked_items || [],
        },
      },
    ],
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-6 space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
              ClinicaVoice Plans
            </span>
            <h2 className="text-lg font-extrabold text-[#0F2942] mt-0.5 flex items-center gap-2">
              <IndianRupee className="w-5 h-5 text-teal-600" />
              Built for Tier-2 Clinics &amp; Multi-Specialty Hospitals
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
              <div className="text-xs font-bold text-slate-500 uppercase">Clinic Starter</div>
              <div className="text-2xl font-extrabold text-[#0F2942]">
                ₹999 <span className="text-xs font-medium text-slate-500">/ doctor / mo</span>
              </div>
              <ul className="text-xs text-slate-600 space-y-1 pt-1">
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" /> Multilingual patient voice intake</li>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" /> Instant ABDM SOAP dictation</li>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" /> Under ₹35/day per physician</li>
              </ul>
            </div>
            <div className="rounded-2xl border-2 border-teal-600 bg-teal-50/40 p-4 space-y-2">
              <div className="text-xs font-bold text-teal-700 uppercase">Hospital TPA Pro</div>
              <div className="text-2xl font-extrabold text-[#0F2942]">
                ₹9,999 <span className="text-xs font-medium text-slate-500">/ hospital / mo</span>
              </div>
              <ul className="text-xs text-slate-600 space-y-1 pt-1">
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" /> 20–100 bed cashless pre-auth audit</li>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" /> Real-time missing lab/vitals blocker</li>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" /> Recovering 1 claim pays 2+ months</li>
              </ul>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 space-y-1.5 text-xs text-slate-700">
            <div className="font-bold text-[#0F2942] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-600" /> Works Alongside Any Existing HMS
            </div>
            <p>
              Zero rip-and-replace IT migration. Clinics run ClinicaVoice in any browser and export clean ABDM FHIR R4 bundles and printable pre-auth sheets alongside existing billing software.
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-[#0F2942] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-teal-600" /> Coastal Karnataka Deployment Path
          </h3>
          <div className="space-y-2 text-xs text-slate-700">
            <p><strong>Phase 1 (Mangaluru &amp; Moodbidri):</strong> Deploy shadow-mode voice pre-triage &amp; claim audit across 3 partner OPDs with zero workflow disruption.</p>
            <p><strong>Phase 2 (14-Day Value Proof):</strong> Track saved consultation minutes and blocked TPA query errors per 100 cashless cases.</p>
            <p><strong>Phase 3 (Regional Network):</strong> Expand across Dakshina Kannada &amp; Udupi specialty clinics via local HMS integrators.</p>
          </div>
        </div>
      </div>

      <div className="lg:col-span-6 bg-[#0F2942] text-slate-100 rounded-2xl p-5 shadow-xs flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
              Standards Export
            </span>
            <h3 className="text-base font-bold flex items-center gap-2">
              <FileJson className="w-4 h-4 text-teal-300 shrink-0" />
              ABDM / FHIR R4 Bundle ({encounter?.id})
            </h3>
          </div>
          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white/10 text-teal-200 whitespace-nowrap shrink-0">
            NRCES Profile
          </span>
        </div>
        <pre className="font-mono text-[11px] bg-slate-950/60 border border-white/10 rounded-xl p-4 overflow-auto max-h-[480px] text-teal-100 leading-relaxed">
          {JSON.stringify(fhirBundle, null, 2)}
        </pre>
      </div>
    </div>
  )
}
