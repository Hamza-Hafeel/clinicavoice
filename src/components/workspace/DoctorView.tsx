import { Button, Icon, WaveBars, cx } from '../ui'
import type { Clinic, Encounter } from '../../lib/api'
import { getGapQuickMacros } from '../../lib/clinicalEngine'
import { VOICE_LANGS, type VoiceLang } from './CapturePanel'

interface DoctorViewProps {
  encounter: Encounter
  clinic: Clinic
  noteInput: string
  onNoteChange: (val: string) => void
  voiceLang: VoiceLang
  onVoiceLangChange: (lang: VoiceLang) => void
  recording: boolean
  copilotReply?: string | null
  onToggleVoice: () => void
  uploadingProof: boolean
  onTriggerUpload: () => void
  analyzing: boolean
  onAnalyze: () => void
  onResolveGap: (text: string) => Promise<void>
  signing: boolean
  onSignOff: () => void
  onShareDoctorLink: () => void
  pingLoading: boolean
  onDownloadPdf: () => void
  onOpenPreview: () => void
  onExportFhir: () => void
}

export function DoctorView({
  encounter,
  clinic,
  noteInput,
  onNoteChange,
  voiceLang,
  onVoiceLangChange,
  recording,
  copilotReply,
  onToggleVoice,
  uploadingProof,
  onTriggerUpload,
  analyzing,
  onAnalyze,
  onResolveGap,
  signing,
  onSignOff,
  onShareDoctorLink,
  pingLoading,
  onDownloadPdf,
  onOpenPreview,
  onExportFhir,
}: DoctorViewProps) {
  const isSigned = Boolean(encounter.guardrails?.doctor_signed_off)
  const hasSoap = Boolean(encounter.soap?.subjective)
  const macros = getGapQuickMacros(encounter)

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      {/* Left: Doctor Dictation & Missing Clinical Details */}
      <section className="rounded-2xl border border-teal-100 bg-white p-6">
        <div className="border-b border-teal-100/80 pb-3.5">
          <h2 className="text-base font-semibold text-teal-950">Attending Physician Clinical Input</h2>
          <p className="mt-0.5 text-xs text-muted">
            Zero billing screens — dictate clinical findings or confirm missing vitals and approve.
          </p>
        </div>

        {macros.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-teal-950">
            <div className="font-semibold text-amber-900">Clinical Details Needed from Ward ({macros.length}):</div>
            <ul className="mt-2 space-y-2">
              {macros.map((m, idx) => (
                <li key={idx} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{m.missingText}</span>
                  <button
                    type="button"
                    onClick={() => onResolveGap(m.macroText)}
                    className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-teal-900 ring-1 ring-amber-300 hover:bg-amber-100/40 whitespace-nowrap shrink-0"
                  >
                    {m.shortLabel}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-teal-100 bg-[#f6fbfb] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleVoice}
              className={cx(
                'inline-flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold text-white transition whitespace-nowrap shrink-0',
                recording ? 'bg-alert hover:bg-[#df5b49]' : 'bg-teal-700 hover:bg-teal-800',
              )}
            >
              <Icon name="mic" className="size-4" />
              {recording ? 'Stop Dictation' : 'Speak Note'}
            </button>
            {recording ? (
              <WaveBars n={5} bar="bg-teal-700" className="h-4" />
            ) : (
              <div className="flex gap-1">
                {VOICE_LANGS.map(([code, lbl]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onVoiceLangChange(code)}
                    className={cx(
                      'rounded-md px-2 py-1 text-xs font-semibold',
                      voiceLang === code ? 'bg-teal-700 text-white' : 'bg-white text-teal-900 ring-1 ring-teal-200',
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}
          </div>

          <Button size="sm" variant="outline" onClick={onTriggerUpload} disabled={uploadingProof} className="whitespace-nowrap shrink-0">
            <Icon name="upload" className="size-4" />
            {uploadingProof ? 'Extracting…' : 'Upload Lab PDF'}
          </Button>
        </div>

        {copilotReply && (
          <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50/80 px-3.5 py-2.5 text-xs text-teal-950">
            <span className="font-semibold text-teal-800">Hey Koala Copilot:</span> {copilotReply}
          </div>
        )}

        <textarea
          value={noteInput}
          onChange={(e) => onNoteChange(e.target.value)}
          rows={6}
          aria-label="Physician clinical dictation"
          placeholder="Speak or type findings, baseline vitals (BP, Pulse, Temp), and inpatient plan…"
          className="mt-4 w-full resize-y rounded-xl border border-teal-200 bg-[#fbfdfd] p-3.5 text-sm leading-relaxed text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
        />

        <Button size="md" variant="outline" className="mt-4 w-full" onClick={onAnalyze} disabled={analyzing || !noteInput.trim()}>
          {analyzing ? 'Updating Clinical Note…' : 'Update Structured SOAP Note'}
        </Button>
      </section>

      {/* Right: Clinical Note Review & Mandatory Lock */}
      <section className="flex flex-col rounded-2xl border border-teal-100 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-100/80 pb-3.5">
          <div>
            <h2 className="text-base font-semibold text-teal-950">Review &amp; Approve Clinical Note</h2>
            <p className="mt-0.5 text-xs text-muted">
              {encounter.patient_name}, {encounter.age_sex} · {encounter.ward_category || 'Semi-Private Ward'}
            </p>
          </div>
          <span className={cx('text-xs font-semibold', isSigned ? 'text-[#0c7a5d]' : 'text-amber-700')}>
            {isSigned ? 'Signed & Locked' : 'Pending Physician Lock'}
          </span>
        </div>

        {!hasSoap ? (
          <div className="mt-4 grid flex-1 place-items-center rounded-xl border border-dashed border-teal-200 bg-[#f9fcfc] p-10 text-center text-sm text-muted">
            Dictate or update clinical findings on the left to review the SOAP note.
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-2.5">
              {(
                [
                  ['S', 'Subjective', encounter.soap.subjective, '#d9961d'],
                  ['O', 'Objective & Vitals', encounter.soap.objective, '#108e97'],
                  ['A', 'Assessment', encounter.soap.assessment, '#5b4dc2'],
                  ['P', 'Treatment Plan', encounter.soap.plan, '#13a27d'],
                ] as const
              ).map(([k, label, txt, col]) => (
                <div key={k} className="flex gap-3 rounded-xl border border-teal-100 bg-[#f9fcfc] p-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-md text-xs font-bold text-white" style={{ background: col }}>
                    {k}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-muted">{label}</div>
                    <p className="mt-0.5 text-sm leading-snug text-teal-950">{txt || '—'}</p>
                  </div>
                </div>
              ))}
            </div>

            {(encounter.icd_codes?.length ?? 0) > 0 && (
              <div className="mt-4 flex flex-wrap gap-3 text-xs text-teal-900">
                {encounter.icd_codes.map((c, idx) => (
                  <span key={idx} className="font-mono font-semibold text-[#4f43a3]">
                    {c.code} <span className="font-sans font-normal text-muted">· {c.description}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="mt-auto pt-5">
              <div className={cx('rounded-xl p-4', isSigned ? 'bg-ok-soft' : 'border border-teal-200 bg-[#f7fbfb]')}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-teal-950">
                      {isSigned ? 'Signed & Released to TPA Desk' : `Approve as ${clinic.attending_doctor}`}
                    </div>
                    <div className="text-xs text-muted">
                      {isSigned
                        ? `Locked by ${encounter.guardrails?.signed_by || clinic.attending_doctor}`
                        : 'Once locked, the TPA coordinator can export the A4 PDF and FHIR R4 packet.'}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!isSigned ? (
                      <>
                        <Button size="sm" variant="outline" onClick={onShareDoctorLink} disabled={pingLoading} className="whitespace-nowrap shrink-0">
                          <Icon name="phone" className="size-4" /> {pingLoading ? 'Creating…' : 'Send Mobile Link'}
                        </Button>
                        <Button size="sm" disabled={signing} onClick={onSignOff} className="whitespace-nowrap shrink-0">
                          <Icon name="check" className="size-4" />
                          {signing ? 'Signing…' : 'Approve & Lock Note'}
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button size="sm" onClick={onDownloadPdf} className="whitespace-nowrap shrink-0">
                          <Icon name="doc" className="size-4" /> Download A4 PDF
                        </Button>
                        <Button size="sm" variant="outline" onClick={onOpenPreview} className="whitespace-nowrap shrink-0">
                          <Icon name="printer" className="size-4" /> Preview
                        </Button>
                        <Button size="sm" variant="outline" onClick={onExportFhir} className="whitespace-nowrap shrink-0">
                          <Icon name="shield" className="size-4" /> Export FHIR R4
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
