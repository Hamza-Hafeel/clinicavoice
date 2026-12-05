import GuardrailsTab from '../components/GuardrailsTab'
import RoiPilotTab from '../components/RoiPilotTab'

export default function CompliancePage({ encounter, traces }) {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
          Governance, Privacy &amp; Interoperability
        </span>
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#0F2942] mt-0.5">
          DPDP Act 2023 Audit Trail &amp; ABDM FHIR Export
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Every verbal consent capture, PII redaction, TPA rule evaluation, and attending physician
          sign-off is logged immutably for hospital compliance.
        </p>
      </div>

      <GuardrailsTab encounter={encounter} traces={traces} />
      <RoiPilotTab encounter={encounter} />
    </div>
  )
}
