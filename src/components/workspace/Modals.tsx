import { useState } from 'react'
import { Button, Icon } from '../ui'
import { inr } from '../../data/demo'
import { createEncounter, type Clinic, type DoctorPingLink, type Encounter, type StaffRole } from '../../lib/api'
import { checkRoomRentCap } from '../../lib/clinicalEngine'

export function AdmitPatientModal({
  clinicId,
  staffRole,
  defaultCity,
  onClose,
  onCreated,
}: {
  clinicId: string
  staffRole: StaffRole
  defaultCity: string
  onClose: () => void
  onCreated: (enc: Encounter) => void
}) {
  const [name, setName] = useState('')
  const [ageSex, setAgeSex] = useState('48M')
  const [city, setCity] = useState(defaultCity || 'Mangaluru')
  const [insurer, setInsurer] = useState('Star Health')
  const [ward, setWard] = useState('Semi-Private Ward')
  const [bill, setBill] = useState(26500)
  const [consent, setConsent] = useState(true)
  const [saving, setSaving] = useState(false)

  const rentByWard: Record<string, number> = {
    'General Ward': 2500,
    'Semi-Private Ward': 4000,
    'Private AC Room': 7500,
  }

  const submit = async () => {
    if (!name.trim()) return
    setSaving(true)
    try {
      const created = await createEncounter(
        {
          clinic_id: clinicId,
          patient_name: name.trim(),
          age_sex: ageSex,
          city,
          insurer,
          ward_category: ward,
          room_rent_per_day: rentByWard[ward] ?? 4000,
          policy_room_cap_per_day: 5000,
          estimated_bill_inr: bill,
          dpdp_standing_consent: consent,
        },
        clinicId,
        staffRole,
      )
      onCreated(created)
    } finally {
      setSaving(false)
    }
  }

  const field =
    'mt-1.5 h-10 w-full rounded-xl border border-teal-200 bg-[#f9fcfc] px-3.5 text-sm text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500'

  return (
    <div className="no-print fixed inset-0 z-50 grid place-items-center bg-teal-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New patient admission"
        className="w-full max-w-md overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-teal-100 bg-[#074448] px-6 py-4 text-white">
          <div className="text-xs font-medium text-teal-200">IPD Cashless Desk</div>
          <h2 className="mt-0.5 text-lg font-semibold">New Patient Admission</h2>
        </div>
        <div className="space-y-3 p-6">
          <label className="block text-xs font-semibold text-teal-950">
            Patient Name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Suresh Bhat" className={field} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-teal-950">
              Age / Sex
              <input value={ageSex} onChange={(e) => setAgeSex(e.target.value)} className={field} />
            </label>
            <label className="block text-xs font-semibold text-teal-950">
              City
              <input value={city} onChange={(e) => setCity(e.target.value)} className={field} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-teal-950">
              Insurer
              <select value={insurer} onChange={(e) => setInsurer(e.target.value)} className={field}>
                <option value="Star Health">Star Health</option>
                <option value="HDFC Ergo">HDFC Ergo</option>
                <option value="New India Assurance">New India Assurance</option>
                <option value="ICICI Lombard">ICICI Lombard</option>
                <option value="Niva Bupa">Niva Bupa</option>
                <option value="Self-Pay (Cash)">Self-Pay (Cash)</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-teal-950">
              Est. Bill (INR)
              <input type="number" value={bill} onChange={(e) => setBill(Number(e.target.value) || 0)} className={field} />
            </label>
          </div>
          <label className="block text-xs font-semibold text-teal-950">
            Ward Category (Policy Cap: ₹5,000/day)
            <select value={ward} onChange={(e) => setWard(e.target.value)} className={field}>
              <option value="General Ward">General Ward (₹2,500/day)</option>
              <option value="Semi-Private Ward">Semi-Private Ward (₹4,000/day)</option>
              <option value="Private AC Room">Private AC Room (₹7,500/day · Exceeds cap)</option>
            </select>
          </label>
          <label className="flex items-center gap-2.5 pt-1 text-xs font-medium text-teal-950">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="size-4 rounded border-teal-300 text-teal-700"
            />
            Log DPDP Act 2023 verbal admission consent with timestamp
          </label>
          <div className="mt-4 flex justify-end gap-2 border-t border-teal-100 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" disabled={!name.trim() || saving} onClick={submit}>
              {saving ? 'Admitting…' : 'Admit Patient'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function DoctorShareModal({
  doctorPing,
  encounter,
  onCopy,
  onClose,
}: {
  doctorPing: DoctorPingLink
  encounter: Encounter
  onCopy: () => void
  onClose: () => void
}) {
  return (
    <div className="no-print fixed inset-0 z-50 grid place-items-center bg-teal-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share mobile doctor sign-off link"
        className="w-full max-w-md overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-teal-100 bg-[#074448] px-6 py-4 text-white">
          <div className="text-xs font-medium text-teal-200">1-Tap Ward Rounds Sign-Off</div>
          <h2 className="mt-0.5 text-lg font-semibold">Mobile Link for {doctorPing.doctor_name}</h2>
        </div>
        <div className="space-y-4 p-6 text-xs">
          <p className="leading-relaxed text-muted">
            Send this signed link to the doctor’s phone for <strong>{encounter.patient_name} ({encounter.id})</strong>. They can dictate missing vitals and tap <strong>Approve &amp; Lock</strong> with zero billing screens.
          </p>
          <div className="rounded-xl border border-teal-200 bg-[#f8fbfb] p-3 font-mono text-[11px] break-all text-teal-950">
            {doctorPing.mobile_url}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                navigator.clipboard?.writeText(doctorPing.mobile_url)
                onCopy()
              }}
            >
              Copy Link
            </Button>
            <a
              href={`/#/doctor-signoff?token=${encodeURIComponent(doctorPing.token)}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-teal-700 px-4 text-xs font-semibold text-white transition hover:bg-teal-800"
            >
              Open Mobile Sign-Off View <Icon name="arrow" className="size-3.5" />
            </a>
          </div>
          <div className="flex justify-end border-t border-teal-100 pt-3">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function PacketPreviewModal({
  encounter,
  clinic,
  onDownloadPdf,
  onExportFhir,
  onClose,
}: {
  encounter: Encounter
  clinic: Clinic
  onDownloadPdf: () => void
  onExportFhir: () => void
  onClose: () => void
}) {
  const roomCap = checkRoomRentCap(encounter)

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-teal-950/60 p-4 backdrop-blur-sm overflow-y-auto" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Printable Pre-Auth and DPDP Audit Packet"
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#074448] px-6 py-4 text-white">
          <div>
            <div className="text-xs text-teal-200">{clinic.name} · {clinic.city}</div>
            <h2 className="text-lg font-semibold">ABDM / NHCX Cashless Pre-Auth Packet ({encounter.id})</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close packet preview"
            className="no-print grid size-8 place-items-center rounded-lg hover:bg-white/10"
          >
            <Icon name="x" className="size-4" />
          </button>
        </div>

        {/* Printable A4 content */}
        <div className="max-h-[70vh] space-y-5 overflow-y-auto p-6 text-sm text-teal-950">
          <div className="grid gap-3 rounded-xl border border-teal-100 bg-[#f9fcfc] p-4 sm:grid-cols-2 text-xs">
            <div><span className="text-muted">Patient:</span> <strong>{encounter.patient_name} ({encounter.age_sex})</strong></div>
            <div><span className="text-muted">Insurer / Policy:</span> <strong>{encounter.insurer} · {encounter.policy_no || 'N/A'}</strong></div>
            <div><span className="text-muted">Ward &amp; Cap:</span> <strong>{encounter.ward_category} ({inr(roomCap.rentPerDay)}/d vs {inr(roomCap.capPerDay)}/d)</strong></div>
            <div><span className="text-muted">Estimated Bill:</span> <strong className="tabular-nums">{inr(encounter.estimated_bill_inr)}</strong></div>
            <div className="sm:col-span-2">
              <span className="text-muted">DPDP Act 2023 Consent:</span>{' '}
              <strong>
                {encounter.dpdp_consent.granted
                  ? `Verified (${encounter.dpdp_consent.timestamp ? new Date(encounter.dpdp_consent.timestamp).toLocaleString('en-IN') : 'Logged'})`
                  : 'Pending'}
              </strong>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-teal-800">Structured ABDM SOAP Note</h3>
            <dl className="mt-2 space-y-1.5 text-xs leading-relaxed">
              <div><dt className="inline font-semibold">Subjective: </dt><dd className="inline">{encounter.soap.subjective}</dd></div>
              <div><dt className="inline font-semibold">Objective: </dt><dd className="inline">{encounter.soap.objective}</dd></div>
              <div><dt className="inline font-semibold">Assessment: </dt><dd className="inline">{encounter.soap.assessment}</dd></div>
              <div><dt className="inline font-semibold">Plan: </dt><dd className="inline">{encounter.soap.plan}</dd></div>
            </dl>
            <div className="mt-2 text-xs">
              <span className="font-semibold">ICD-10-CM: </span>
              {(encounter.icd_codes || []).map((c) => `${c.code} (${c.description})`).join(' · ') || 'Pending'}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-teal-800">
              Payer Audit ({encounter.tpa_audit.claim_readiness_pct}% Ready)
            </h3>
            <ul className="mt-2 space-y-1 text-xs">
              {encounter.tpa_audit.checked_items.map((item, i) => (
                <li key={i} className="text-[#0c7a5d]">✓ {item}</li>
              ))}
              {encounter.tpa_audit.missing_items.map((item, i) => (
                <li key={i} className="text-[#b9402f]">✕ {item}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs">
            <strong>Attending Physician Sign-Off: </strong>
            {encounter.guardrails.doctor_signed_off
              ? `Approved & Locked by ${encounter.guardrails.signed_by || clinic.attending_doctor} (${
                  encounter.guardrails.signed_at ? new Date(encounter.guardrails.signed_at).toLocaleString('en-IN') : 'Verified'
                })`
              : 'Draft — Pending Attending Physician Approval'}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="no-print flex flex-wrap items-center justify-end gap-2 border-t border-teal-100 bg-[#f8fbfb] px-6 py-3.5">
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Icon name="printer" className="size-4" /> Print Page
          </Button>
          <Button size="sm" variant="outline" onClick={onExportFhir}>
            <Icon name="shield" className="size-4" /> Export FHIR R4
          </Button>
          <Button size="sm" onClick={onDownloadPdf}>
            <Icon name="doc" className="size-4" /> Download A4 PDF
          </Button>
        </div>
      </div>
    </div>
  )
}
