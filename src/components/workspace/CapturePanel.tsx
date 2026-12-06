import { useEffect, useRef } from 'react'
import { Button, Icon, WaveBars, cx } from '../ui'
import type { Encounter } from '../../lib/api'
import { SAMPLE_DICTATIONS, redactPii } from '../../lib/clinicalEngine'

export interface VoiceTurn {
  id: string
  speaker: 'agent' | 'user'
  text: string
  final?: boolean
}

export function VoiceChatFeed({ turns, live }: { turns: VoiceTurn[]; live: boolean }) {
  const boxRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (boxRef.current) {
      boxRef.current.scrollTop = boxRef.current.scrollHeight
    }
  }, [turns])

  if (turns.length === 0 && !live) return null

  return (
    <div className="mt-3.5 rounded-xl border border-teal-100 bg-[#f7fbfb] p-3">
      <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-teal-800">
        <span>Hey Koala Live Transcript</span>
        {live && <span className="text-[#0c7a5d]">● Live</span>}
      </div>
      <div ref={boxRef} className="max-h-44 space-y-2 overflow-y-auto pr-1">
        {turns.length === 0 ? (
          <div className="text-xs text-muted">Connecting to ClinicaVoice Copilot…</div>
        ) : (
          turns.map((t) => (
            <div key={t.id} className={cx('flex', t.speaker === 'user' ? 'justify-end' : 'justify-start')}>
              <div
                className={cx(
                  'max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed shadow-xs',
                  t.speaker === 'user'
                    ? 'rounded-br-sm bg-teal-700 text-white'
                    : 'rounded-bl-sm bg-white text-teal-950 ring-1 ring-teal-200/80',
                )}
              >
                <div
                  className={cx(
                    'mb-0.5 text-[10px] font-semibold',
                    t.speaker === 'user' ? 'text-teal-100' : 'text-teal-700',
                  )}
                >
                  {t.speaker === 'user' ? 'You' : 'Hey Koala Copilot'}
                </div>
                <div>{t.text}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

export const VOICE_LANGS = [
  ['en-IN', 'EN'],
  ['hi-IN', 'HI'],
  ['kn-IN', 'KN'],
  ['ml-IN', 'ML'],
] as const

export type VoiceLang = (typeof VOICE_LANGS)[number][0]

interface CapturePanelProps {
  encounter: Encounter
  noteInput: string
  onNoteChange: (val: string) => void
  voiceLang: VoiceLang
  onVoiceLangChange: (lang: VoiceLang) => void
  recording: boolean
  voiceTurns?: VoiceTurn[]
  onToggleVoice: () => void
  uploadingProof: boolean
  onTriggerUpload: () => void
  analyzing: boolean
  onAnalyze: () => void
  onToggleConsent: () => void
}

export function CapturePanel({
  encounter,
  noteInput,
  onNoteChange,
  voiceLang,
  onVoiceLangChange,
  recording,
  voiceTurns = [],
  onToggleVoice,
  uploadingProof,
  onTriggerUpload,
  analyzing,
  onAnalyze,
  onToggleConsent,
}: CapturePanelProps) {
  const piiPreview = redactPii(noteInput)
  const hasSoap = Boolean(encounter.soap?.subjective)
  const consentTime = encounter.dpdp_consent?.timestamp
    ? new Date(encounter.dpdp_consent.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <div className="space-y-5">
      {/* 1. Voice Dictation & Clinical Input Card */}
      <section className="rounded-2xl border border-teal-100 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-100/80 pb-4">
          <div>
            <h2 className="text-base font-semibold text-teal-950">1. Clinical Dictation &amp; Lab Upload</h2>
            <p className="mt-0.5 text-xs text-muted">
              Speak for 20 seconds or upload a lab PDF / slip — unstated vitals are flagged, never guessed.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleConsent}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0',
              encounter.dpdp_consent?.granted
                ? 'bg-ok-soft text-[#0c7a5d] hover:bg-[#cdeee2]'
                : 'bg-amber-50 text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100',
            )}
          >
            <Icon name="shield" className="size-3.5" />
            {encounter.dpdp_consent?.granted
              ? `DPDP Consent Logged${consentTime ? ` · ${consentTime}` : ''}`
              : 'Log DPDP Verbal Consent'}
          </button>
        </div>

        {/* Single unified voice & upload action strip */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-100 bg-[#f6fbfb] p-3.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleVoice}
              className={cx(
                'inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition active:scale-[0.98] whitespace-nowrap shrink-0',
                recording ? 'bg-alert hover:bg-[#df5b49]' : 'bg-teal-700 hover:bg-teal-800',
              )}
              aria-label={recording ? 'Stop voice dictation' : 'Start 20-second voice dictation'}
            >
              <Icon name="mic" className="size-4" />
              {recording ? 'Stop Dictation' : 'Dictate (20s)'}
            </button>

            {recording ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-teal-900">
                <WaveBars n={5} bar="bg-teal-700" className="h-4" />
                <span>Listening…</span>
              </div>
            ) : (
              <div className="flex items-center gap-1" role="group" aria-label="Dictation language">
                {VOICE_LANGS.map(([code, lbl]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onVoiceLangChange(code)}
                    className={cx(
                      'rounded-md px-2 py-1 text-xs font-semibold transition',
                      voiceLang === code ? 'bg-teal-700 text-white' : 'bg-white text-teal-900 ring-1 ring-teal-200 hover:bg-teal-50',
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
            {uploadingProof ? 'Extracting…' : 'Upload Lab PDF / Slip'}
          </Button>
        </div>

        {/* Live Hey Koala Chat Transcript */}
        <VoiceChatFeed turns={voiceTurns} live={recording} />

        {/* Clinical transcript box */}
        <div className="mt-4">
          <label htmlFor="clinical-note-input" className="sr-only">
            Clinical admission summary
          </label>
          <textarea
            id="clinical-note-input"
            value={noteInput}
            onChange={(e) => onNoteChange(e.target.value)}
            rows={4}
            placeholder="Dictate or type admission summary, symptom duration, vitals (BP, HR, Temp), labs, and ward plan…"
            className="w-full resize-none rounded-xl border border-teal-200 bg-[#fbfdfd] p-3.5 text-sm leading-relaxed text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
          />
          {piiPreview.count > 0 && (
            <p className="mt-1.5 text-xs font-medium text-teal-800">
              DPDP PII Guardrail: {piiPreview.count} phone / government ID number{piiPreview.count > 1 ? 's' : ''} will be masked automatically before extraction.
            </p>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() =>
                onNoteChange(
                  SAMPLE_DICTATIONS[encounter.id] ||
                    `Admitting ${encounter.patient_name}, ${encounter.age_sex}, acute symptoms for 3 days, ${encounter.ward_category || 'Semi-Private Ward'}, ${encounter.insurer} cashless.`,
                )
              }
              className="text-xs font-semibold text-teal-800 hover:text-teal-950 hover:underline"
            >
              Insert sample 20s dictation
            </button>
            <a
              href={
                encounter.id === 'IPD-105'
                  ? '/samples/Lakshmi-Bhat-Knee-MRI-Physio-Report.pdf'
                  : '/samples/Ramesh-Shetty-Dengue-NS1-CBC-Lab-Report.pdf'
              }
              download
              className="text-xs font-semibold text-teal-700 hover:text-teal-950 hover:underline"
            >
              Download sample Lab PDF
            </a>
          </div>

          <Button size="sm" onClick={onAnalyze} disabled={analyzing || !noteInput.trim()} className="whitespace-nowrap shrink-0">
            {analyzing ? 'Auditing Claim…' : 'Extract SOAP & Run Payer Audit'}
            <Icon name="arrow" className="size-4" />
          </Button>
        </div>

        {(encounter.attachments?.length ?? 0) > 0 && (
          <div className="mt-4 border-t border-teal-100 pt-3">
            <div className="text-xs font-semibold text-teal-900">Attached Proofs ({encounter.attachments!.length})</div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {encounter.attachments!.map((att) => (
                <span key={att.id}>
                  <strong className="text-teal-950">{att.document_type}</strong> ({att.filename})
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Structured ABDM SOAP Note & ICD-10-CM Coding (Always visible alongside audit) */}
      <section className="rounded-2xl border border-teal-100 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-100/80 pb-3.5">
          <div>
            <h2 className="text-base font-semibold text-teal-950">Structured ABDM SOAP &amp; ICD-10-CM</h2>
            <p className="mt-0.5 text-xs text-muted">
              Zero-hallucination clinical fields extracted from speech and attachments
            </p>
          </div>
          {(encounter.icd_codes?.length ?? 0) > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-teal-900">
              {encounter.icd_codes.map((c, idx) => (
                <span key={idx} className="font-mono font-semibold text-[#4f43a3]">
                  {c.code}
                  <span className="ml-1 font-sans font-normal text-muted">({c.description})</span>
                </span>
              ))}
            </div>
          )}
        </div>

        {!hasSoap ? (
          <div className="mt-4 rounded-xl border border-dashed border-teal-200 bg-[#f9fcfc] p-8 text-center text-sm text-muted">
            Dictate or insert a clinical note above, then click <strong>Extract SOAP &amp; Run Payer Audit</strong>.
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(
              [
                ['S', 'Subjective', encounter.soap.subjective, '#d9961d'],
                ['O', 'Objective & Vitals', encounter.soap.objective, '#108e97'],
                ['A', 'Assessment', encounter.soap.assessment, '#5b4dc2'],
                ['P', 'Treatment Plan', encounter.soap.plan, '#13a27d'],
              ] as const
            ).map(([letter, label, content, color]) => {
              const hasMissing = /MISSING/i.test(content || '')
              return (
                <div
                  key={letter}
                  className={cx(
                    'rounded-xl border p-3.5',
                    hasMissing ? 'border-amber-200 bg-amber-50/50' : 'border-teal-100 bg-[#f9fcfc]',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="grid size-6 shrink-0 place-items-center rounded-md text-xs font-bold text-white"
                      style={{ background: color }}
                    >
                      {letter}
                    </span>
                    <span className="text-xs font-semibold text-teal-950">{label}</span>
                  </div>
                  <p className="mt-2 text-sm leading-snug text-teal-950">{content || '—'}</p>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
