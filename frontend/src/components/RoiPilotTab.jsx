import { Building2, IndianRupee, MapPin, FileJson } from 'lucide-react'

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
              ClinicaVoice Plans for Indian Providers
            </span>
            <h2 className="text-lg font-extrabold text-[#0F2942] mt-0.5 flex items-center gap-2">
              <IndianRupee className="w-5 h-5 text-teal-600" />
              Transparent SaaS Pricing &amp; Hospital Impact
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-bold text-slate-500 uppercase">Clinic Starter</div>
              <div className="text-2xl font-extrabold text-[#0F2942] mt-1">
                ₹999 <span className="text-xs font-medium text-slate-500">/ doctor / mo</span>
              </div>
              <p className="text-xs text-slate-600 mt-2">
                Voice OPD intake + 20-sec ambient SOAP scribing. Replaces evening EHR typing.
              </p>
            </div>
            <div className="rounded-xl border border-teal-500 bg-teal-50/50 p-4">
              <div className="text-xs font-bold text-teal-700 uppercase">Nursing Home TPA Pro</div>
              <div className="text-2xl font-extrabold text-[#0F2942] mt-1">
                ₹9,999 <span className="text-xs font-medium text-slate-500">/ hospital / mo</span>
              </div>
              <p className="text-xs text-slate-600 mt-2">
                20–100 bed cashless pre-auth guardrails. Preventing even 1 claim deduction pays for 2+ months.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs text-slate-700">
            <div className="font-bold text-[#0F2942] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-600" /> Works Beside Your Existing HMS
            </div>
            <p>
              Runs as a lightweight browser &amp; QR overlay alongside existing billing or EMR tools, outputting
              ABDM/FHIR JSON and cashless TPA pre-auth packets with zero server migration.
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-[#0F2942] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-teal-600" /> Coastal Karnataka Deployment Path
          </h3>
          <div className="space-y-2 text-xs text-slate-700">
            <p><strong>Phase 1:</strong> Shadow-mode OPD &amp; TPA desk validation across Moodbidri &amp; Mangaluru clinics.</p>
            <p><strong>Phase 2:</strong> 14-day QR voice triage + cashless pre-auth guardrail trials in high-volume departments.</p>
            <p><strong>Phase 3:</strong> Multi-hospital rollout across the Mangaluru–Udupi–Manipal medical corridor.</p>
          </div>
        </div>
      </div>

      <div className="lg:col-span-6 bg-[#0F2942] text-slate-100 rounded-2xl p-5 shadow-xs flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
              Standards Compliance
            </span>
            <h3 className="text-base font-bold flex items-center gap-2">
              <FileJson className="w-4 h-4 text-teal-300" />
              Live ABDM / FHIR R4 Record ({encounter?.id})
            </h3>
          </div>
          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white/10 text-teal-200 whitespace-nowrap shrink-0">
            NRCES Profile
          </span>
        </div>
        <pre className="font-mono text-[11px] bg-slate-950/60 border border-white/10 rounded-xl p-4 overflow-auto max-h-[460px] text-teal-100 leading-relaxed">
          {JSON.stringify(fhirBundle, null, 2)}
        </pre>
      </div>
    </div>
  )
}
