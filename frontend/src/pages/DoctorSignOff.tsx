import { useEffect, useRef, useState } from 'react'
import { Button, Icon, Logo, Pill, cx } from '../components/ui'
import { completeDoctorPing, fetchDoctorPing, sendDoctorPingLive, type DoctorPingContext } from '../lib/api'

type SpeechRec = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error?: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

function getSpeechRec(): SpeechRec | null {
  const w = window as unknown as Record<string, new () => SpeechRec>
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition
  return Ctor ? new Ctor() : null
}

function readTokenFromLocation(): string {
  const fromSearch = new URLSearchParams(window.location.search).get('token')
  if (fromSearch) return fromSearch
  const hash = window.location.hash || ''
  const qIdx = hash.indexOf('?')
  if (qIdx >= 0) {
    return new URLSearchParams(hash.slice(qIdx + 1)).get('token') || ''
  }
  return ''
}

const LANG_OPTIONS = [
  { code: 'en-IN', label: 'English' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'kn-IN', label: 'Kannada' },
  { code: 'ml-IN', label: 'Malayalam' },
]

export default function DoctorSignOff() {
  const [token] = useState(readTokenFromLocation)
  const [ctx, setCtx] = useState<DoctorPingContext | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dictation, setDictation] = useState('')
  const [doctorName, setDoctorName] = useState('')
  const [lang, setLang] = useState('en-IN')
  const [recording, setRecording] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [doneBanner, setDoneBanner] = useState<string | null>(null)
  const [liveSynced, setLiveSynced] = useState(false)
  const recRef = useRef<SpeechRec | null>(null)
  const liveTimerRef = useRef<number | null>(null)
  const skipNextLiveRef = useRef(false)

  useEffect(() => {
    if (!token) {
      setError('No mobile sign-off token provided. Generate a Ping link from the TPA Workspace first.')
      setLoading(false)
      return
    }
    fetchDoctorPing(token)
      .then((res) => {
        setCtx(res)
        setDoctorName(res.doctor_name)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to verify mobile doctor link')
      })
      .finally(() => setLoading(false))

    return () => {
      recRef.current?.stop()
      if (liveTimerRef.current) window.clearTimeout(liveTimerRef.current)
    }
  }, [token])

  useEffect(() => {
    if (!token || !ctx || submitting) return
    if (skipNextLiveRef.current) {
      skipNextLiveRef.current = false
      return
    }
    if (liveTimerRef.current) window.clearTimeout(liveTimerRef.current)
    liveTimerRef.current = window.setTimeout(() => {
      sendDoctorPingLive(token, {
        draft_text: dictation,
        doctor_name: doctorName.trim() || ctx.doctor_name,
        is_speaking: recording,
      })
        .then(() => setLiveSynced(Boolean(dictation.trim() || recording)))
        .catch(() => {})
    }, 220)
    return () => {
      if (liveTimerRef.current) window.clearTimeout(liveTimerRef.current)
    }
  }, [dictation, recording, doctorName, token, ctx, submitting])

  const toggleMic = () => {
    if (recording) {
      recRef.current?.stop()
      setRecording(false)
      return
    }
    const rec = getSpeechRec()
    if (!rec) {
      setError('Live voice mic is unavailable in this browser — type missing vitals or use quick fill below.')
      return
    }
    setError(null)
    rec.lang = lang
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (e) => {
      const spoken = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join(' ')
        .trim()
      if (spoken) setDictation(spoken)
    }
    rec.onerror = () => setRecording(false)
    rec.onend = () => setRecording(false)
    recRef.current = rec
    rec.start()
    setRecording(true)
  }

  const submitQuickFix = async (approveAndLock: boolean) => {
    if (!token || !ctx) return
    if (liveTimerRef.current) window.clearTimeout(liveTimerRef.current)
    if (recording) {
      recRef.current?.stop()
      setRecording(false)
    }
    setSubmitting(true)
    setError(null)
    try {
      const res = await completeDoctorPing(token, {
        dictation_text: dictation.trim(),
        approve_and_lock: approveAndLock,
        doctor_name: doctorName.trim() || ctx.doctor_name,
      })
      skipNextLiveRef.current = true
      setCtx((prev) => (prev ? { ...prev, encounter: res.encounter } : prev))
      setDictation('')
      setLiveSynced(false)
      setDoneBanner(
        approveAndLock
          ? `Signed & locked by ${res.doctor_name}. Sent back to hospital desk.`
          : 'Clinical update sent to hospital desk.',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit clarification')
    } finally {
      setSubmitting(false)
    }
  }

  const enc = ctx?.encounter
  const requestedClinicalItems = enc?.tpa_audit?.missing_items || []
  const isSigned = Boolean(enc?.guardrails?.doctor_signed_off)

  return (
    <div className="min-h-screen bg-[#f5fbfb] px-4 py-6 text-teal-950 sm:py-10">
      <div className="mx-auto max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <Logo />
          <span className="rounded-full bg-teal-50 px-3 py-1 text-[11px] font-semibold text-teal-800 ring-1 ring-teal-200">
            Doctor Mobile Sign-Off
          </span>
        </div>

        <div className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-teal-100 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <Pill tone="teal">
              <Icon name="phone" className="size-3.5" /> 1-Tap Clinical Sign-Off
            </Pill>
            <span className="text-[11px] font-medium text-muted">No billing screens</span>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-muted">Loading patient summary…</div>
          ) : error && !enc ? (
            <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>
          ) : enc && ctx ? (
            <div className="mt-4 space-y-5">
              <div className="flex items-start justify-between gap-3 rounded-2xl bg-[#f7fbfb] p-4 ring-1 ring-teal-100">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                    {ctx.clinic.name} · {enc.id}
                  </div>
                  <h1 className="mt-1 truncate text-lg font-bold text-teal-950">
                    {enc.patient_name}, {enc.age_sex}
                  </h1>
                  <div className="mt-0.5 text-xs text-muted">
                    {enc.ward_category || 'Semi-Private Ward'}
                  </div>
                  {enc.intake?.chief_complaint && !enc.intake.chief_complaint.startsWith('Awaiting') && (
                    <div className="mt-2 text-xs text-teal-900">
                      <span className="font-semibold">Summary:</span> {enc.intake.chief_complaint}
                    </div>
                  )}
                </div>
                <div className="shrink-0">
                  <Pill tone={isSigned ? 'ok' : 'amber'}>{isSigned ? 'Signed' : 'Pending'}</Pill>
                </div>
              </div>

              {ctx.note_for_doctor && (
                <div className="rounded-xl bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900 ring-1 ring-teal-200">
                  <span className="font-semibold">Desk Request:</span> {ctx.note_for_doctor}
                </div>
              )}

              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-muted">
                  {requestedClinicalItems.length > 0
                    ? `Clinical Details Needed (${requestedClinicalItems.length})`
                    : 'Clinical Record Complete'}
                </div>
                {requestedClinicalItems.length > 0 ? (
                  <ul className="mt-2 space-y-1.5">
                    {requestedClinicalItems.map((m, idx) => (
                      <li key={idx} className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2 text-xs font-medium text-teal-950 ring-1 ring-amber-200">
                        <Icon name="stetho" className="mt-0.5 size-3.5 shrink-0 text-amber-700" />
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="mt-2 flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200">
                    <Icon name="check" className="size-4 text-emerald-600" strokeWidth={3} />
                    Clinical findings documented. Ready for your sign-off.
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-teal-200 bg-[#f9fcfc] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-teal-950">Speak Clinical Note / Vitals</span>
                    {(recording || liveSynced) && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        <span className="size-1.5 animate-pulse rounded-full bg-emerald-600" />
                        {recording ? 'Streaming voice live' : 'Live on TPA desk'}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1">
                    {LANG_OPTIONS.map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => setLang(l.code)}
                        className={cx(
                          'rounded-full px-2 py-0.5 text-[11px] font-medium transition',
                          lang === l.code ? 'bg-teal-700 text-white' : 'bg-white text-muted ring-1 ring-teal-100',
                        )}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  value={dictation}
                  onChange={(e) => setDictation(e.target.value)}
                  rows={3}
                  placeholder="Speak or type missing vitals/proof (e.g. BP 102/70, HR 98, Temp 101.6F, NS1 Antigen positive)"
                  className="mt-3 w-full resize-none rounded-xl border border-teal-200 bg-white p-3 text-sm text-teal-950 outline-none focus:ring-2 focus:ring-teal-500"
                />

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={recording ? 'primary' : 'outline'}
                    onClick={toggleMic}
                    className="flex-1"
                  >
                    <Icon name="mic" className="size-4" />
                    {recording ? 'Stop voice mic' : 'Tap to speak vitals'}
                  </Button>
                  <button
                    type="button"
                    onClick={() =>
                      setDictation(
                        'BP 102/70 mmHg, Pulse 98/min, Temp 101.6F, SpO2 98% RA. Positive NS1 Antigen and formal CBC (platelets 74,000/cumm) verified.',
                      )
                    }
                    className="rounded-full bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 ring-1 ring-teal-200 hover:bg-teal-100"
                  >
                    Quick fill vitals
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Approving Physician Name
                </label>
                <input
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-teal-200 bg-white px-3 text-sm font-medium text-teal-950 outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>
              )}
              {doneBanner && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                  {doneBanner}
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <Button
                  size="lg"
                  className="w-full"
                  disabled={submitting || (!dictation.trim() && isSigned)}
                  onClick={() => submitQuickFix(true)}
                >
                  <Icon name="lock" className="size-4" />
                  {submitting
                    ? 'Signing…'
                    : dictation.trim()
                    ? 'Save Clinical Note & Approve'
                    : isSigned
                    ? 'Already Signed & Locked'
                    : 'Approve & Sign Off Note'}
                </Button>
                {dictation.trim() && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    disabled={submitting}
                    onClick={() => submitQuickFix(false)}
                  >
                    Save clinical note without locking yet
                  </Button>
                )}
              </div>

              <p className="text-center text-[11px] text-muted">
                Physician approval is locked under your name · Hospital Helpdesk handles all TPA paperwork automatically.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
