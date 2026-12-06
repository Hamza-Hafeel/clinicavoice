import { useState } from 'react'
import { Button, Icon, ReadinessRing, cx } from '../ui'
import { inr } from '../../data/demo'
import type { Clinic, Encounter, TraceEvent } from '../../lib/api'
import { checkRoomRentCap, getGapQuickMacros } from '../../lib/clinicalEngine'

interface AuditPanelProps {
  encounter: Encounter
  clinic: Clinic
  traces: TraceEvent[]
  auditing: boolean
  uploadingProof: boolean
  onTriggerUpload: () => void
  onResolveGap: (text: string) => Promise<void>
  onContinueToSignOff: () => void
  onShareDoctorLink: () => void
  pingLoading: boolean
  onDownloadPdf: () => void
  onOpenPreview: () => void
  onExportFhir: () => void
}

export function AuditPanel({
  encounter,
  clinic,
  traces,
  auditing,
  uploadingProof,
  onTriggerUpload,
  onResolveGap,
  onContinueToSignOff,
  onShareDoctorLink,
  pingLoading,
  onDownloadPdf,
  onOpenPreview,
  onExportFhir,
}: AuditPanelProps) {
  const [addendum, setAddendum] = useState('')
  const [logOpen, setLogOpen] = useState(false)

  const readiness = encounter.tpa_audit?.claim_readiness_pct ?? 45
  const denialRisk = Math.max(0, 100 - readiness)
  const checkedItems = encounter.tpa_audit?.checked_items || []
  const missingItems = encounter.tpa_audit?.missing_items || []
  const macros = getGapQuickMacros(encounter)
  const isSigned = Boolean(encounter.guardrails?.doctor_signed_off)
  const isReady = missingItems.length === 0 && readiness >= 85
  const riskAmount = isReady ? 0 : encounter.tpa_audit?.estimated_deduction_at_risk_inr || encounter.estimated_bill_inr || 0
  const roomCap = checkRoomRentCap(encounter)

  const handleSubmitAddendum = async () => {
    const trimmed = addendum.trim()
    if (!trimmed) return
    await onResolveGap(trimmed)
    setAddendum('')
  }

  return (
    <div className="space-y-5">
      {/* 1. Live Readiness, Value at Risk & Room-Rent Cap */}
      <section className="rounded-2xl border border-teal-100 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-5">
          <ReadinessRing value={readiness} size={132} label={isReady ? 'TPA Ready' : 'Readiness'} />

          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2 border-b border-teal-100 pb-2">
              <span className="text-xs font-medium text-muted">
                {isReady ? 'Claim Value Protected' : 'Est. Value at Risk'}
              </span>
              <span
                className={cx(
                  'text-2xl font-bold tabular-nums',
                  isReady ? 'text-[#0c7a5d]' : 'text-[#b9402f]',
                )}
              >
                {inr(isReady ? encounter.estimated_bill_inr : riskAmount)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted tabular-nums">
              <span>
                Denial Risk: <strong className={isReady ? 'text-[#0c7a5d]' : 'text-[#b9402f]'}>{denialRisk}%</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Gaps: <strong className="text-teal-950">{missingItems.length}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Sign-Off: <strong className={isSigned ? 'text-[#0c7a5d]' : 'text-amber-700'}>{isSigned ? 'Locked' : 'Pending'}</strong>
              </span>
            </div>

            <div
              className={cx(
                'rounded-xl px-3 py-2 text-xs',
                roomCap.exceeds ? 'bg-amber-50 text-amber-950 ring-1 ring-amber-200' : 'bg-[#f6fbfb] text-teal-950 ring-1 ring-teal-100',
              )}
            >
              <span className="font-semibold">
                {roomCap.exceeds ? 'Room-Rent Cap Alert: ' : 'Room-Rent Cap OK: '}
              </span>
              <span className="tabular-nums">
                {encounter.ward_category || 'Semi-Private Ward'} ({inr(roomCap.rentPerDay)}/d vs {inr(roomCap.capPerDay)}/d cap)
              </span>
              {roomCap.exceeds && (
                <span className="ml-1 font-semibold text-amber-900">
                  — ~{roomCap.proportionateCutPct}% proportionate deduction risk
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Insurer Checklist & 1-Click Gap Closure */}
      <section className="rounded-2xl border border-teal-100 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-teal-100/80 pb-3.5">
          <div>
            <h2 className="text-base font-semibold text-teal-950">2. {encounter.insurer} Pre-Auth Audit</h2>
            <p className="mt-0.5 text-xs text-muted">{encounter.tpa_audit?.rule_reference}</p>
          </div>
          <span
            className={cx(
              'text-xs font-semibold whitespace-nowrap',
              missingItems.length === 0 ? 'text-[#0c7a5d]' : 'text-[#b9402f]',
            )}
          >
            {auditing ? 'Re-auditing…' : missingItems.length === 0 ? 'All proofs verified' : `${missingItems.length} red flag${missingItems.length === 1 ? '' : 's'}`}
          </span>
        </div>

        <ul className="mt-4 space-y-2">
          {checkedItems.map((item, idx) => (
            <li key={`ok-${idx}`} className="flex items-start gap-2.5 rounded-xl bg-[#f5fbf9] px-3.5 py-2.5 text-sm text-teal-950">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#13a27d] text-white">
                <Icon name="check" className="size-3" strokeWidth={3} />
              </span>
              <span>{item}</span>
            </li>
          ))}

          {macros.map((m, idx) => (
            <li
              key={`miss-${idx}`}
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-alert-soft px-3.5 py-2.5 text-sm text-teal-950"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-alert text-white">
                  <Icon name="x" className="size-3" strokeWidth={3} />
                </span>
                <span className="font-medium">{m.missingText}</span>
              </div>
              <button
                type="button"
                disabled={auditing}
                onClick={() => onResolveGap(m.macroText)}
                className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-teal-900 ring-1 ring-teal-200 transition hover:bg-teal-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {m.shortLabel}
              </button>
            </li>
          ))}
        </ul>

        {/* Inline addendum & Lab PDF upload */}
        {(!isSigned || missingItems.length > 0) && (
          <div className="mt-4 space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <label htmlFor="gap-addendum-input" className="sr-only">
                Add missing clinical proof or vitals
              </label>
              <input
                id="gap-addendum-input"
                value={addendum}
                onChange={(e) => setAddendum(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSubmitAddendum()
                }}
                placeholder="Add vitals (BP 100/70, Temp 102.4°F) or lab note…"
                className="h-10 min-w-0 flex-1 rounded-xl border border-teal-200 bg-[#fbfdfd] px-3.5 text-sm text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={handleSubmitAddendum}
                disabled={!addendum.trim() || auditing}
                className="whitespace-nowrap shrink-0"
              >
                {auditing ? 'Checking…' : 'Verify'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={onTriggerUpload}
                disabled={uploadingProof || auditing}
                className="whitespace-nowrap shrink-0"
              >
                <Icon name="upload" className="size-4" />
                {uploadingProof ? 'Extracting…' : 'Upload Lab PDF'}
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* 3. Zespan Guardrails & Audit Checks */}
      <section className="rounded-2xl border border-teal-100 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-100/80 pb-3">
          <div className="flex items-center gap-2">
            <Icon name="shield" className="size-4 text-teal-700" />
            <h2 className="text-base font-semibold text-teal-950">Zespan Guardrails &amp; Audit Checks</h2>
          </div>
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            className="text-xs font-semibold text-teal-800 hover:underline"
          >
            {logOpen ? `Hide trace log (${traces.length})` : `View Zespan trace log (${traces.length})`}
          </button>
        </div>

        <ul className="mt-3.5 grid gap-2 sm:grid-cols-2">
          {(encounter.guardrails?.checks || []).map((chk, idx) => (
            <li
              key={idx}
              className={cx(
                'rounded-xl border px-3.5 py-2.5 text-xs',
                chk.status === 'PASS'
                  ? 'border-emerald-200/80 bg-[#f5fbf9] text-teal-950'
                  : 'border-amber-200 bg-amber-50/60 text-amber-950',
              )}
            >
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span>{chk.rule}</span>
                <span className={chk.status === 'PASS' ? 'text-[#0c7a5d]' : 'text-amber-800'}>{chk.status}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-muted">{chk.detail}</div>
            </li>
          ))}
        </ul>

        {logOpen && (
          <div className="mt-3.5 max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-teal-100 bg-[#f8fbfb] p-3">
            {traces.length === 0 ? (
              <div className="text-xs text-muted">No Zespan trace events recorded yet.</div>
            ) : (
              traces.map((t) => (
                <div key={t.id} className="rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-teal-100">
                  <div className="flex items-center justify-between gap-2 font-semibold text-teal-950">
                    <span>{t.title}</span>
                    <span className="font-mono text-[10px] text-muted">{t.category}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted">{t.detail}</div>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Next Step Action */}
      <section className="rounded-2xl border border-teal-100 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-teal-950">
              {isSigned ? `Signed & Locked by ${encounter.guardrails?.signed_by || clinic.attending_doctor}` : 'Ready for Physician Sign-Off'}
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {isSigned
                ? 'Pre-auth dossier verified and locked for insurer submission.'
                : 'Doctor approves on the next step or via 1-tap mobile phone link.'}
            </p>
          </div>
          {!isSigned ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={onShareDoctorLink} disabled={pingLoading} className="whitespace-nowrap shrink-0">
                <Icon name="phone" className="size-4" /> {pingLoading ? 'Creating…' : 'Send 1-Tap Mobile Link'}
              </Button>
              <Button size="sm" onClick={onContinueToSignOff} className="whitespace-nowrap shrink-0">
                Continue to Sign-Off <Icon name="arrow" className="size-4" />
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={onDownloadPdf}>
                <Icon name="doc" className="size-4" /> Download A4 PDF
              </Button>
              <Button size="sm" variant="outline" onClick={onOpenPreview}>
                <Icon name="printer" className="size-4" /> Preview
              </Button>
              <Button size="sm" variant="outline" onClick={onExportFhir}>
                <Icon name="shield" className="size-4" /> Export FHIR R4
              </Button>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
