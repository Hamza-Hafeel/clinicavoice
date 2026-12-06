import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { HeyKoalaCall, type CallStatus, type TranscriptSegment } from '@heykoalaai/client'
import { Button, Icon, Logo, Pill, ReadinessRing, WaveBars, cx } from '../components/ui'
import { inr } from '../data/demo'
import { readInitialStep } from '../lib/hooks'
import {
  analyzeEncounter,
  createClinic,
  createDoctorPing,
  createEncounter,
  fetchAuthMe,
  fetchClinics,
  fetchEncounterPdfBlob,
  fetchEncounters,
  inviteClinicMember,
  logoutAuth,
  resetEncounter,
  resolveEncounterGap,
  signOffEncounter,
  startVoiceSession,
  switchAuthView,
  updateClinicPlan,
  uploadEncounterProof,
  type AuthSession,
  type Clinic,
  type ClinicPlan,
  type DoctorPingLink,
  type Encounter,
  type StaffRole,
  type TraceEvent,
} from '../lib/api'

const SAMPLE_NOTES: Record<string, string> = {
  'IPD-104': 'Ramesh Shetty, 52M admitted for high fever × 4 days, severe headache and body ache. Suspected Dengue, Semi-Private Ward, Star Health cashless.',
  'IPD-105': 'Kavitha Bhat, 39F with chronic right knee locking after meniscus tear, planned arthroscopy. HDFC Ergo cashless.',
  'IPD-106': 'Prakash Kulkarni, 61M with acute RIF abdominal pain, rebound tenderness, vomiting. Emergency laparoscopic appendicectomy planned. New India Assurance.',
}

const SAMPLE_PROOFS: Record<string, string> = {
  'IPD-104': 'Baseline vitals: BP 102/70 mmHg, Pulse 98/min, Temp 101.6F, SpO2 98% RA. Positive NS1 Antigen and CBC (platelets 74,000/cumm) attached.',
  'IPD-105': 'MRI knee Grade III medial meniscus tear attached; 6 weeks conservative physiotherapy note documented; pre-op vitals BP 122/78 mmHg, HR 76/min.',
  'IPD-106': 'USG abdomen confirming acute appendicitis, WBC 15,800/cumm attached; pre-op vitals BP 126/82 mmHg, Temp 100.8F.',
}

const VOICE_LANGS = [
  ['en-IN', 'EN'],
  ['hi-IN', 'HI'],
  ['kn-IN', 'KN'],
  ['ml-IN', 'ML'],
] as const

type VoiceLang = (typeof VOICE_LANGS)[number][0]

type SpeechRec = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> & { length: number } }) => void) | null
  onend: (() => void) | null
}

function getSpeechRec(): SpeechRec | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  return Ctor ? new Ctor() : null
}

function cleanVoiceText(raw: string): string {
  return (raw || '')
    .replace(/\b(?:silence|hmm+|uh+|um+|mm+|er+|ah+)\b[\s.,!?]*/gi, ' ')
    .replace(/^(?:okay|ok|thank you|thanks)[\s.,!?]+/i, '')
    .replace(/[\s.,!?]+(?:okay|ok|thank you|thanks)[\s.,!?]*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s.,;:-]+|[\s.,;:-]+$/g, '')
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-2xl border border-teal-100 bg-white shadow-sm', className)}>{children}</div>
}

function CardHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-teal-100/80 pb-3.5">
      <div>
        <h2 className="text-base font-semibold text-teal-950">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  )
}

function MobileLiveDraftBanner({
  draft,
  className,
}: {
  draft?: Encounter['mobile_draft']
  className?: string
}) {
  if (!draft || (!draft.text && !draft.is_speaking)) return null
  return (
    <div className={cx('rounded-xl border border-emerald-300 bg-emerald-50/80 p-3.5 text-xs text-teal-950', className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-emerald-900">
          <span className="size-2 animate-pulse rounded-full bg-emerald-600" />
          Live from Doctor on Rounds ({draft.doctor_name})
        </div>
        <Pill tone="ok">{draft.is_speaking ? 'Speaking live…' : 'Typing live…'}</Pill>
      </div>
      <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-teal-950">
        {draft.text || 'Listening to doctor microphone…'}
      </p>
    </div>
  )
}

export default function Workspace() {
  const [step, setStep] = useState<0 | 1>(() => (readInitialStep() >= 1 ? 1 : 0))
  const [auth, setAuth] = useState<AuthSession | null>(null)
  const [clinics, setClinics] = useState<Clinic[]>([])
  const [activeClinicId, setActiveClinicId] = useState('coastalcare')
  const [staffRole, setStaffRole] = useState<StaffRole>('billing')
  const [encounters, setEncounters] = useState<Encounter[]>([])
  const [selectedId, setSelectedId] = useState('IPD-104')
  const [traces, setTraces] = useState<TraceEvent[]>([])
  const [totalAtRisk, setTotalAtRisk] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [navOpen, setNavOpen] = useState(false)

  // Voice & Capture State
  const [voiceLang, setVoiceLang] = useState<VoiceLang>('en-IN')
  const [liveCallState, setLiveCallState] = useState<'idle' | 'connecting' | 'live'>('idle')
  const [agentStatus, setAgentStatus] = useState<CallStatus | 'idle' | 'connecting'>('idle')
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>([])
  const [callMuted, setCallMuted] = useState(false)
  const [micActive, setMicActive] = useState(false)
  const [noteInput, setNoteInput] = useState('')
  const [uploadingProof, setUploadingProof] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)

  // TPA Audit & Doctor Sign-Off State
  const [addendum, setAddendum] = useState('')
  const [auditing, setAuditing] = useState(false)
  const [signing, setSigning] = useState(false)
  const [auditOpen, setAuditOpen] = useState(false)
  const [pingLoading, setPingLoading] = useState(false)
  const [doctorPing, setDoctorPing] = useState<DoctorPingLink | null>(null)
  const [doctorShareOpen, setDoctorShareOpen] = useState(false)

  // Modals & Standing Consent
  const [newPatientOpen, setNewPatientOpen] = useState(false)
  const [newClinicOpen, setNewClinicOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [planModalOpen, setPlanModalOpen] = useState(false)
  const [dpdpConsentOk, setDpdpConsentOk] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('clinicavoice_dpdp_standing_ok') === '1'
    } catch {
      return false
    }
  })

  const koalaRef = useRef<HeyKoalaCall | null>(null)
  const recRef = useRef<SpeechRec | null>(null)
  const liveSegmentsRef = useRef<TranscriptSegment[]>([])
  const proofInputRef = useRef<HTMLInputElement | null>(null)
  const addendumInputRef = useRef<HTMLInputElement | null>(null)
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  const transcriptBoxRef = useRef<HTMLDivElement | null>(null)
  const lastServerNoteRef = useRef<string>('')
  const lastEncounterIdRef = useRef<string>('')

  const isGoogleAuthed = Boolean(auth?.authenticated && auth.user?.clinic_id)
  const isDoctor = staffRole === 'doctor'

  const activeClinic: Clinic = clinics.find((c) => c.id === activeClinicId) || {
    id: activeClinicId,
    name: 'CoastalCare Multispecialty',
    city: 'Mangaluru',
    default_language: 'en-IN',
    attending_doctor: 'Dr. Arvind Kamath',
    billing_officer: 'Priya Nair',
    reception_desk: 'Admission Desk',
  }

  const refreshAll = useCallback(async () => {
    try {
      const authRes = await fetchAuthMe()
      setAuth(authRes)
      if (authRes.authenticated && authRes.user) {
        if (!authRes.user.clinic_id) {
          window.location.hash = '#/onboarding'
          return
        }
        if (authRes.user.clinic_id !== activeClinicId) setActiveClinicId(authRes.user.clinic_id)
        if (authRes.user.role !== staffRole) setStaffRole(authRes.user.role)
      }
      const cid = authRes.authenticated && authRes.user?.clinic_id ? authRes.user.clinic_id : activeClinicId
      const [encRes, clinicsRes] = await Promise.all([fetchEncounters(cid), fetchClinics()])
      setEncounters(encRes.encounters)
      setTraces(encRes.traces || [])
      setTotalAtRisk(encRes.summary?.at_risk_inr ?? 0)
      if (clinicsRes?.clinics) setClinics(clinicsRes.clinics)
    } catch {
      // Keep UI responsive on transient refresh errors
    }
  }, [activeClinicId, staffRole])

  const syncEncountersLive = useCallback(async () => {
    try {
      const encRes = await fetchEncounters(activeClinicId)
      setEncounters(encRes.encounters)
      setTraces(encRes.traces || [])
      setTotalAtRisk(encRes.summary?.at_risk_inr ?? 0)
    } catch {
      // Ignore transient poll errors
    }
  }, [activeClinicId])

  useEffect(() => {
    refreshAll()
  }, [refreshAll])

  const activeEnc = encounters.find((e) => e.id === selectedId) || encounters[0] || null
  const serverNote = activeEnc ? activeEnc.doctor_dictation || activeEnc.intake?.transcript || '' : ''

  useEffect(() => {
    if (!activeEnc) return
    const switchedEncounter = lastEncounterIdRef.current !== activeEnc.id
    if (switchedEncounter) {
      lastEncounterIdRef.current = activeEnc.id
      lastServerNoteRef.current = serverNote
      setNoteInput(serverNote)
      setDoctorPing(null)
      return
    }
    if (serverNote !== lastServerNoteRef.current) {
      const prevServer = lastServerNoteRef.current
      lastServerNoteRef.current = serverNote
      setNoteInput((curr) => {
        if (!curr.trim() || curr.trim() === prevServer.trim()) return serverNote
        if (serverNote.startsWith(prevServer) && prevServer.trim()) {
          const added = serverNote.slice(prevServer.length).trim()
          return added ? `${curr.trim()}\n${added}` : curr
        }
        return serverNote
      })
    }
  }, [activeEnc?.id, serverNote]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      syncEncountersLive()
    }
    const intervalMs = liveCallState === 'live' ? 1200 : 1500
    const t = setInterval(tick, intervalMs)
    const onFocus = () => tick()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [liveCallState, syncEncountersLive])

  useEffect(() => {
    return () => {
      koalaRef.current?.end()
      recRef.current?.stop()
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 4200)
    return () => clearTimeout(t)
  }, [notice])

  const acceptDpdpConsent = () => {
    try {
      window.localStorage.setItem('clinicavoice_dpdp_standing_ok', '1')
    } catch {}
    setDpdpConsentOk(true)
    setNotice('Hospital DPDP standing consent active — voice dictation runs immediately.')
  }

  const switchRole = async (nextRole: StaffRole) => {
    setStaffRole(nextRole)
    if (isGoogleAuthed) {
      try {
        const res = await switchAuthView(nextRole)
        setAuth((prev) => (prev ? { ...prev, user: res.user } : prev))
      } catch {}
    }
  }

  const startLiveVoice = async () => {
    if (!activeEnc) return
    const encId = activeEnc.id
    const mode = isDoctor ? 'doctor_scribe' : 'patient_intake'
    setLiveCallState('connecting')
    setAgentStatus('connecting')
    setCallMuted(false)
    setLiveSegments([])
    liveSegmentsRef.current = []
    try {
      const res = await startVoiceSession({
        encounter_id: encId,
        mode,
        noise_cancellation_provider: 'none',
        language: voiceLang,
        dpdp_preauthorized: true,
      })
      const call = new HeyKoalaCall()
      koalaRef.current = call

      const flushVoiceOnEnd = async () => {
        const spoken = cleanVoiceText(
          liveSegmentsRef.current
            .filter((s) => s.speaker === 'user' && s.text.trim())
            .map((s) => s.text.trim())
            .join(' '),
        )
        if (!spoken || spoken.split(/\s+/).length < 3) return
        setNoteInput((prev) => (prev ? `${prev}\n${spoken}` : spoken))
        try {
          await analyzeEncounter(
            encId,
            isDoctor
              ? { doctor_dictation: spoken, dpdp_consent_granted: true }
              : { intake_transcript: spoken, dpdp_consent_granted: true },
            activeClinicId,
            staffRole,
          )
        } catch {}
      }

      call.on('status', (s) => {
        setAgentStatus(s)
        if (s === 'listening' || s === 'thinking' || s === 'speaking') {
          setLiveCallState('live')
        } else if (s === 'ended') {
          setLiveCallState('idle')
          flushVoiceOnEnd().finally(refreshAll)
        }
      })
      call.on('muted', (m) => setCallMuted(m))
      call.on('transcript', (seg) => {
        const cleaned = seg.speaker === 'user' ? cleanVoiceText(seg.text) : seg.text.trim()
        if (seg.speaker === 'user' && !cleaned) return
        const nextSeg = { ...seg, text: cleaned }
        setLiveSegments((prev) => {
          const idx = prev.findIndex((x) => x.id === nextSeg.id)
          const next = idx === -1 ? [...prev, nextSeg] : prev.map((x, i) => (i === idx ? nextSeg : x))
          liveSegmentsRef.current = next
          return next
        })
        if (nextSeg.final && nextSeg.speaker === 'user' && nextSeg.text) {
          setNoteInput((prev) => `${prev.trim()} ${nextSeg.text}`.trim())
        }
        requestAnimationFrame(() => {
          if (transcriptBoxRef.current) {
            transcriptBoxRef.current.scrollTop = transcriptBoxRef.current.scrollHeight
          }
        })
      })
      call.on('error', (err) => {
        setLiveCallState('idle')
        setAgentStatus('idle')
        setNotice(err.message || 'Voice connection error')
      })
      call.on('ended', () => {
        setLiveCallState('idle')
        setAgentStatus('ended')
        flushVoiceOnEnd().finally(refreshAll)
      })

      await call.start({ token: res.token })
      setLiveCallState('live')
      setNotice('Voice dictation active — speak naturally')
    } catch (err) {
      setLiveCallState('idle')
      setAgentStatus('idle')
      setNotice(err instanceof Error ? err.message : 'Unable to start voice')
    }
  }

  const stopLiveVoice = () => {
    koalaRef.current?.end()
    koalaRef.current = null
    setLiveCallState('idle')
    setAgentStatus('idle')
    refreshAll()
  }

  const toggleBrowserMic = () => {
    if (micActive) {
      recRef.current?.stop()
      setMicActive(false)
      return
    }
    const rec = getSpeechRec()
    if (!rec) {
      setNotice('Browser speech mic unavailable — use Hey Koala Voice or type directly.')
      return
    }
    rec.lang = voiceLang
    rec.continuous = true
    rec.interimResults = false
    const base = noteInput ? noteInput.trimEnd() + ' ' : ''
    rec.onresult = (e) => {
      let text = ''
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript
      const clean = cleanVoiceText(text)
      if (clean) setNoteInput(base + clean)
    }
    rec.onend = () => setMicActive(false)
    recRef.current = rec
    try {
      rec.start()
      setMicActive(true)
    } catch {
      setNotice('Microphone permission blocked by browser.')
    }
  }

  const handleUploadProof = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !activeEnc) return
    setUploadingProof(true)
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const res = await uploadEncounterProof(
          activeEnc.id,
          {
            filename: file.name,
            mime_type: file.type || 'application/octet-stream',
            content_base64: String(reader.result || ''),
            proof_label: 'Clinical Slip / Lab Report',
            dpdp_consent_granted: true,
          },
          activeClinicId,
          staffRole,
        )
        setEncounters((prev) => prev.map((x) => (x.id === res.encounter.id ? res.encounter : x)))
        setNoteInput(res.encounter.doctor_dictation || noteInput)
        await refreshAll()
        setNotice(
          isDoctor
            ? `Extracted ${res.extracted.document_type} into clinical note`
            : `Extracted ${res.extracted.document_type} · Readiness ${res.encounter.tpa_audit?.claim_readiness_pct ?? 0}%`,
        )
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Document extraction failed')
      } finally {
        setUploadingProof(false)
      }
    }
    reader.onerror = () => {
      setUploadingProof(false)
      setNotice('Unable to read uploaded file')
    }
    reader.readAsDataURL(file)
  }

  const structureAndAudit = async (moveToAuditStep = false) => {
    if (!activeEnc) return
    const liveDraftText = activeEnc.mobile_draft?.text?.trim() || ''
    const baseText = noteInput.trim()
    const text =
      liveDraftText && !baseText.includes(liveDraftText)
        ? `${baseText}\nMobile Doctor Dictation (${activeEnc.mobile_draft?.doctor_name || activeClinic.attending_doctor}): ${liveDraftText}`.trim()
        : baseText
    if (!text) {
      setNotice('Speak, upload a slip/lab PDF, or enter clinical findings first.')
      return
    }
    setAnalyzing(true)
    try {
      const updated = await analyzeEncounter(
        activeEnc.id,
        {
          doctor_dictation: text,
          intake_transcript: activeEnc.intake?.transcript || text,
          dpdp_consent_granted: true,
        },
        activeClinicId,
        staffRole,
      )
      setEncounters((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
      await refreshAll()
      if (moveToAuditStep && !isDoctor) setStep(1)
      setNotice(
        isDoctor
          ? 'ABDM SOAP & ICD-10 clinical note structured — review and approve below.'
          : `TPA audit complete · ${updated.tpa_audit.claim_readiness_pct}% ready`,
      )
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Clinical analysis failed')
    } finally {
      setAnalyzing(false)
    }
  }

  const verifyAddendum = async (overrideText?: string) => {
    if (!activeEnc) return
    const text = (overrideText ?? addendum).trim()
    if (!text) return
    setAuditing(true)
    try {
      const updated = await resolveEncounterGap(activeEnc.id, text, activeClinicId, staffRole)
      setEncounters((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
      if (!overrideText) setAddendum('')
      await refreshAll()
      setNotice(`TPA checklist updated · Readiness ${updated.tpa_audit.claim_readiness_pct}%`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Update failed')
    } finally {
      setAuditing(false)
    }
  }

  const handleDoctorSignOff = async () => {
    if (!activeEnc) return
    setSigning(true)
    try {
      const updated = await signOffEncounter(
        activeEnc.id,
        `${activeClinic.attending_doctor}`,
        activeClinicId,
        staffRole,
      )
      setEncounters((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
      await refreshAll()
      setNotice(`Signed & locked ${updated.id} — released to TPA Helpdesk`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Sign-off failed')
    } finally {
      setSigning(false)
    }
  }

  const openDoctorMobileShare = async () => {
    if (!activeEnc) return
    setPingLoading(true)
    try {
      const link = await createDoctorPing(
        activeEnc.id,
        {
          doctor_name: activeClinic.attending_doctor,
          note_for_doctor: activeEnc.tpa_audit?.suggested_follow_up_question || '',
        },
        activeClinicId,
        staffRole,
      )
      setDoctorPing(link)
      setDoctorShareOpen(true)
      await refreshAll()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not create doctor mobile link')
    } finally {
      setPingLoading(false)
    }
  }

  const downloadPdf = async (inline = false) => {
    if (!activeEnc) return
    try {
      const blob = await fetchEncounterPdfBlob(activeEnc.id, activeClinicId, staffRole)
      const url = URL.createObjectURL(blob)
      if (inline) {
        window.open(url, '_blank', 'noopener,noreferrer')
        setTimeout(() => URL.revokeObjectURL(url), 60000)
      } else {
        const a = document.createElement('a')
        a.href = url
        a.download = `${activeEnc.id}-preauth-packet.pdf`
        a.click()
        URL.revokeObjectURL(url)
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'PDF download failed')
    }
  }

  const downloadFhir = () => {
    if (!activeEnc) return
    const bundle = {
      resourceType: 'Bundle',
      type: 'collection',
      timestamp: new Date().toISOString(),
      entry: [
        {
          resource: {
            resourceType: 'Patient',
            id: activeEnc.id,
            name: [{ text: activeEnc.patient_name }],
          },
        },
        {
          resource: {
            resourceType: 'Composition',
            status: activeEnc.guardrails?.doctor_signed_off ? 'final' : 'preliminary',
            title: 'IPD Admission & Cashless Pre-Auth Note',
            section: [
              { title: 'Subjective', text: { status: 'generated', div: activeEnc.soap?.subjective || '' } },
              { title: 'Objective', text: { status: 'generated', div: activeEnc.soap?.objective || '' } },
              { title: 'Assessment', text: { status: 'generated', div: activeEnc.soap?.assessment || '' } },
              { title: 'Plan', text: { status: 'generated', div: activeEnc.soap?.plan || '' } },
            ],
          },
        },
        ...(activeEnc.icd_codes || []).map((c) => ({
          resource: {
            resourceType: 'Condition',
            code: { coding: [{ system: 'http://hl7.org/fhir/sid/icd-10-cm', code: c.code, display: c.description }] },
          },
        })),
      ],
    }
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/fhir+json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${activeEnc.id}-fhir-r4.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const resetAll = async () => {
    try {
      await resetEncounter('IPD-104')
      await refreshAll()
      setSelectedId('IPD-104')
      setStep(0)
      setNotice('Demo reset to baseline (IPD-104 at 45%)')
    } catch {
      setNotice('Reset failed')
    }
  }

  const handleLogout = async () => {
    await logoutAuth()
    setAuth({ authenticated: false, google_oauth_ready: true, user: null })
    window.location.hash = '#/login'
  }

  const readiness = activeEnc?.tpa_audit?.claim_readiness_pct ?? 45
  const missingItems = activeEnc?.tpa_audit?.missing_items || []
  const checkedItems = activeEnc?.tpa_audit?.checked_items || []
  const isSigned = Boolean(activeEnc?.guardrails?.doctor_signed_off)
  const hasSoap = Boolean(activeEnc?.soap?.subjective)
  const rawRisk = activeEnc?.tpa_audit?.estimated_deduction_at_risk_inr ?? 0
  const riskAmount =
    missingItems.length > 0 || readiness < 85
      ? rawRisk > 0
        ? rawRisk
        : Math.round(((activeEnc?.estimated_bill_inr || 0) * Math.max(15, 100 - readiness)) / 100)
      : 0
  const isPacketComplete = isSigned && missingItems.length === 0 && readiness >= 85
  const prefillMissingItem = (item: string) => {
    setAddendum((prev) => {
      const hint = `${item}: `
      return prev.trim() ? `${prev.trim()}; ${hint}` : hint
    })
    setTimeout(() => addendumInputRef.current?.focus(), 20)
  }
  const initials = (activeEnc?.patient_name || 'RS')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const sidebar = (
    <div className="flex h-full flex-col overflow-y-auto bg-[#074448] p-4 text-white">
      <div className="flex items-center justify-between px-1 py-1">
        <Logo light />
        <button onClick={() => setNavOpen(false)} className="grid size-8 place-items-center rounded-lg hover:bg-white/10 md:hidden" aria-label="Close menu">
          <Icon name="x" />
        </button>
      </div>

      {/* Hospital Workspace Selector */}
      <div className="mt-5 rounded-xl bg-white/10 p-3 ring-1 ring-white/15">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">
            {isGoogleAuthed ? 'Hospital Account' : 'Demo Hospital'}
          </span>
          {!isDoctor && (
            <button
              type="button"
              onClick={() => (isGoogleAuthed ? setInviteOpen(true) : setNewClinicOpen(true))}
              className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-white/25"
            >
              {isGoogleAuthed ? '+ Invite' : '+ Hospital'}
            </button>
          )}
        </div>

        {isGoogleAuthed ? (
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-white">{activeClinic.name}</div>
              <div className="text-[11px] text-teal-200">{activeClinic.city}</div>
            </div>
            {!isDoctor && (
              <button
                type="button"
                onClick={() => setPlanModalOpen(true)}
                className="rounded bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-white/25"
              >
                {activeClinic.plan === 'starter' ? 'Starter' : 'Pro'}
              </button>
            )}
          </div>
        ) : (
          <select
            aria-label="Hospital workspace"
            value={activeClinicId}
            onChange={(e) => setActiveClinicId(e.target.value)}
            className="mt-2 h-9 w-full rounded-lg bg-[#053538] px-2.5 text-xs font-semibold text-white outline-none ring-1 ring-white/20"
          >
            {(clinics.length ? clinics : [activeClinic]).map((c) => (
              <option key={c.id} value={c.id} className="bg-[#053538] text-white">
                {c.name} ({c.city})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Patient Queue */}
      <div className="mt-6 flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-200">Admissions ({encounters.length})</span>
        {!isDoctor && (
          <button
            type="button"
            onClick={() => setNewPatientOpen(true)}
            className="rounded-md bg-teal-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-400"
          >
            + Admit
          </button>
        )}
      </div>

      <ul className="mt-2.5 space-y-1.5">
        {encounters.map((q) => {
          const active = q.id === activeEnc?.id
          const r = q.tpa_audit?.claim_readiness_pct ?? 0
          const qMissing = q.tpa_audit?.missing_items?.length ?? 0
          const badge = q.guardrails?.doctor_signed_off
            ? !isDoctor && (r < 85 || qMissing > 0)
              ? `${r}% Proof Needed`
              : 'Signed'
            : isDoctor
            ? q.soap?.subjective
              ? 'Sign-Off Needed'
              : 'Pending Dictation'
            : r >= 85
            ? 'TPA Ready'
            : `${r}% Proof Needed`

          return (
            <li key={q.id}>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(q.id)
                  setDoctorPing(null)
                  setNavOpen(false)
                }}
                className={cx(
                  'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition',
                  active ? 'bg-white text-teal-950 shadow-sm' : 'text-white hover:bg-white/10',
                )}
              >
                <span
                  className={cx(
                    'grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold',
                    active ? 'bg-teal-700 text-white' : 'bg-white/15 text-white',
                  )}
                >
                  {q.patient_name
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-sm font-semibold">{q.patient_name}</span>
                    <span className={cx('text-[10px] font-mono', active ? 'text-muted' : 'text-teal-200')}>{q.id}</span>
                  </div>
                  <div className={cx('truncate text-xs', active ? 'text-muted' : 'text-teal-100/80')}>
                    {isDoctor ? badge : `${q.insurer} · ${badge}`}
                  </div>
                </div>
              </button>
            </li>
          )
        })}
      </ul>

      <div className="mt-auto pt-6">
        {!isDoctor && totalAtRisk > 0 && (
          <div className="mb-3 rounded-xl bg-white/10 p-3.5 ring-1 ring-white/15">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">Claims at risk</div>
            <div className="mt-1 text-xl font-bold tabular-nums">{inr(totalAtRisk)}</div>
          </div>
        )}
        <div className="flex gap-2">
          {!isGoogleAuthed && (
            <button
              type="button"
              onClick={resetAll}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/10 py-2 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Icon name="refresh" className="size-3.5" /> Reset Demo
            </button>
          )}
          <a
            href="/"
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/10 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            <Icon name="home" className="size-3.5" /> Home
          </a>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#f2f7f7] text-teal-950 md:pl-[268px]">
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-[268px] md:block">{sidebar}</aside>
      {navOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-teal-950/50" onClick={() => setNavOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[268px] max-w-[85vw]">{sidebar}</aside>
        </div>
      )}

      {/* Top Header */}
      <header className="no-print sticky top-0 z-30 border-b border-teal-100 bg-white/95 backdrop-blur">
        <div className="flex flex-wrap items-center gap-3 px-5 py-3 lg:px-8">
          <button onClick={() => setNavOpen(true)} className="grid size-9 place-items-center rounded-lg border border-teal-100 hover:bg-teal-50 md:hidden" aria-label="Open menu">
            <Icon name="menu" />
          </button>

          <div className="flex items-center gap-3 min-w-0">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-700 text-sm font-bold text-white">
              {activeEnc ? initials : '+'}
            </span>
            <div className="min-w-0">
              {activeEnc ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-teal-950">
                      {activeEnc.patient_name}, {activeEnc.age_sex}
                    </span>
                    <span className="rounded-md bg-teal-50 px-2 py-0.5 font-mono text-xs font-semibold text-teal-800 ring-1 ring-teal-200">
                      {activeEnc.id}
                    </span>
                    {!isDoctor && (
                      <Pill tone="lav">
                        {activeEnc.insurer} {activeEnc.policy_no ? `· ${activeEnc.policy_no}` : ''}
                      </Pill>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {activeClinic.name} · {activeEnc.ward_category || 'Semi-Private Ward'}
                    {!isDoctor && ` · Est. ${inr(activeEnc.estimated_bill_inr || 0)}`}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-semibold text-teal-950">{activeClinic.name}</div>
                  <div className="text-xs text-muted">
                    {activeClinic.city} · {isDoctor ? 'Doctor Clinical View' : 'TPA Helpdesk'}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {activeEnc && !isDoctor && (
              <Button size="sm" variant="outline" onClick={openDoctorMobileShare} disabled={pingLoading}>
                <Icon name="phone" className="size-3.5" />
                {pingLoading ? 'Creating Link…' : 'Share Doctor Link'}
              </Button>
            )}

            {isGoogleAuthed && auth?.user ? (
              <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1 text-xs font-semibold text-teal-950">
                {auth.user.picture && <img src={auth.user.picture} alt="" className="size-5 rounded-full" />}
                <span>{auth.user.name || auth.user.staff_name}</span>
                <select
                  aria-label="Workspace role"
                  value={staffRole}
                  onChange={(e) => switchRole(e.target.value as StaffRole)}
                  className="cursor-pointer rounded bg-teal-700 px-2 py-0.5 text-[11px] font-semibold text-white outline-none"
                >
                  <option value="billing">TPA Helpdesk</option>
                  <option value="doctor">Doctor</option>
                </select>
                <button onClick={handleLogout} className="ml-1 text-muted hover:text-teal-950 underline">
                  Sign out
                </button>
              </div>
            ) : (
              <>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1.5 text-xs font-semibold text-teal-950">
                  <span className="text-muted">View:</span>
                  <select
                    aria-label="Workspace view"
                    value={staffRole}
                    onChange={(e) => switchRole(e.target.value as StaffRole)}
                    className="cursor-pointer bg-transparent font-semibold text-teal-900 outline-none"
                  >
                    <option value="billing">TPA Helpdesk ({activeClinic.billing_officer})</option>
                    <option value="doctor">Doctor ({activeClinic.attending_doctor})</option>
                  </select>
                </label>
                <a
                  href="/#/login"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Google Login
                </a>
              </>
            )}
          </div>
        </div>

        {/* Clean Context Sub-Bar */}
        {activeEnc && !isDoctor && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-teal-100/80 bg-[#f8fbfb] px-5 py-2.5 lg:px-8">
            <nav className="flex flex-wrap gap-1.5" aria-label="TPA workflow">
              {[
                { label: '1. Capture / Slip OCR', idx: 0 as const },
                { label: '2. TPA Audit & Export', idx: 1 as const },
              ].map((t) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => setStep(t.idx)}
                  className={cx(
                    'flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition',
                    step === t.idx
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'bg-white text-teal-900 ring-1 ring-teal-200/80 hover:bg-teal-50',
                  )}
                >
                  {t.idx === 0 && hasSoap && step !== 0 && <Icon name="check" className="size-3.5 text-emerald-600" strokeWidth={2.8} />}
                  {t.idx === 1 && isPacketComplete && step !== 1 && <Icon name="check" className="size-3.5 text-emerald-600" strokeWidth={2.8} />}
                  <span>{t.label}</span>
                </button>
              ))}
            </nav>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-lg bg-white px-2.5 py-1 font-medium ring-1 ring-teal-100">
                TPA Readiness: <strong className={readiness >= 85 ? 'text-emerald-700' : 'text-amber-700'}>{readiness}%</strong>
              </span>
              {(missingItems.length > 0 || readiness < 85) && (
                <span className="rounded-lg bg-white px-2.5 py-1 font-medium ring-1 ring-teal-100">
                  At Risk: <strong className="text-[#b9402f]">{inr(riskAmount)}</strong>
                </span>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1360px] px-5 py-6 lg:px-8">
        <input ref={proofInputRef} type="file" accept=".pdf,image/*,.txt,.csv" onChange={handleUploadProof} className="hidden" />

        {!activeEnc ? (
          <Card className="mx-auto mt-10 max-w-xl p-8 text-center">
            <h1 className="font-display text-3xl text-teal-950">{activeClinic.name}</h1>
            <p className="mt-2 text-sm text-muted">No admissions queued yet. Admit a patient to begin voice capture or pre-auth review.</p>
            <div className="mt-6 flex justify-center gap-3">
              {!isDoctor && <Button onClick={() => setNewPatientOpen(true)}>+ Admit First Patient</Button>}
            </div>
          </Card>
        ) : isDoctor ? (
          /* ================================================================
             DOCTOR VIEW — STRICTLY VOICE / UPLOAD -> SOAP NOTE -> SIGN OFF
             ZERO BILLING, ZERO RUPEE RISK, ZERO TPA CLUTTER
             ================================================================ */
          <div className="grid gap-6 xl:grid-cols-2">
            {/* Left: Doctor Speak or Upload */}
            <Card className="p-6">
              <CardHeader
                title="Doctor Voice &amp; Clinical Upload"
                subtitle="Speak your clinical findings or upload a photo / lab PDF — nothing else needed"
                right={liveCallState === 'live' ? <WaveBars n={6} /> : undefined}
              />

              {missingItems.length > 0 && (
                <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-teal-950">
                  <div className="font-semibold text-amber-900">
                    {isSigned ? 'Additional Clinical Details Needed for Complete Packet:' : 'Clinical Details Needed from Floor:'}
                  </div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-950">
                    {missingItems.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                  {isSigned && (
                    <div className="mt-2 text-[11px] font-medium text-amber-900">
                      Speak/type the missing findings below or upload a lab PDF, then click <strong>Structure Clinical Note</strong> to update and re-sign.
                    </div>
                  )}
                </div>
              )}

              {/* Voice Control Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-100 bg-teal-50/70 p-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => (liveCallState === 'live' ? stopLiveVoice() : startLiveVoice())}
                    disabled={liveCallState === 'connecting'}
                    className={cx(
                      'grid size-11 shrink-0 place-items-center rounded-xl text-white transition active:scale-95',
                      liveCallState === 'live' ? 'bg-alert' : 'bg-teal-700 hover:bg-teal-800',
                    )}
                    aria-label={liveCallState === 'live' ? 'End voice dictation' : 'Start voice dictation'}
                  >
                    <Icon name={liveCallState === 'live' ? 'phone' : 'mic'} className="size-5" />
                  </button>
                  <div>
                    <div className="text-sm font-semibold text-teal-950">
                      {liveCallState === 'live'
                        ? `Listening (${agentStatus}) — Tap to stop`
                        : liveCallState === 'connecting'
                        ? 'Connecting…'
                        : 'Speak Clinical Note'}
                    </div>
                    <div className="mt-1 flex gap-1">
                      {VOICE_LANGS.map(([code, lbl]) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setVoiceLang(code)}
                          disabled={liveCallState !== 'idle'}
                          className={cx(
                            'rounded px-1.5 py-0.5 text-[11px] font-semibold',
                            voiceLang === code ? 'bg-teal-700 text-white' : 'bg-white text-teal-800 ring-1 ring-teal-200',
                          )}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {liveCallState === 'live' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await koalaRef.current?.toggleMute()
                        } catch {}
                      }}
                    >
                      {callMuted ? 'Unmute' : 'Mute'}
                    </Button>
                  )}
                  <Button size="sm" variant={micActive ? 'primary' : 'outline'} onClick={toggleBrowserMic}>
                    <Icon name="mic" className="size-3.5" /> {micActive ? 'Stop Mic' : 'Quick Mic'}
                  </Button>
                </div>
              </div>

              {/* Clinical Textbox */}
              <textarea
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                rows={5}
                placeholder="Spoken dictation appears here, or type findings, baseline vitals (BP, Temp, Pulse), and plan…"
                className="mt-4 w-full resize-none rounded-xl border border-teal-200 bg-[#f9fcfc] p-3.5 text-sm leading-relaxed text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => proofInputRef.current?.click()} disabled={uploadingProof}>
                    <Icon name="upload" className="size-4" />
                    {uploadingProof ? 'Extracting…' : 'Upload Slip Photo / Lab PDF'}
                  </Button>
                  <button
                    type="button"
                    onClick={() =>
                      setNoteInput(
                        `${SAMPLE_NOTES[activeEnc.id] || `${activeEnc.patient_name}, ${activeEnc.age_sex}.`} ${SAMPLE_PROOFS[activeEnc.id] || ''}`.trim(),
                      )
                    }
                    className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                  >
                    Insert sample clinical note
                  </button>
                </div>
              </div>

              {(activeEnc.attachments?.length ?? 0) > 0 && (
                <div className="mt-4 space-y-1.5 rounded-xl bg-[#f8fbfb] p-3 text-xs ring-1 ring-teal-100">
                  <div className="font-semibold text-teal-900">Uploaded Documents ({activeEnc.attachments!.length})</div>
                  {activeEnc.attachments!.map((att) => (
                    <div key={att.id} className="rounded-lg bg-white px-3 py-2 ring-1 ring-teal-100">
                      <span className="font-semibold">{att.document_type}</span>{' '}
                      <span className="text-muted">({att.filename})</span>
                    </div>
                  ))}
                </div>
              )}

              <Button size="lg" className="mt-5 w-full" onClick={() => structureAndAudit(false)} disabled={analyzing}>
                {analyzing ? 'Structuring Clinical Note…' : 'Structure Clinical Note'}
              </Button>
            </Card>

            {/* Right: Review Clinical Note & Sign Off */}
            <Card className="flex flex-col p-6">
              <CardHeader
                title="Clinical Note &amp; Physician Sign-Off"
                subtitle={`${activeEnc.patient_name}, ${activeEnc.age_sex} · ${activeEnc.ward_category || 'Semi-Private Ward'}`}
                right={
                  <Pill tone={isSigned ? 'ok' : 'amber'}>
                    <Icon name="lock" className="size-3.5" /> {isSigned ? 'Signed & Locked' : 'Pending Sign-Off'}
                  </Pill>
                }
              />

              {!hasSoap ? (
                <div className="grid flex-1 place-items-center rounded-xl border border-dashed border-teal-200 bg-[#f9fcfc] p-10 text-center text-sm text-muted">
                  Speak on the left or upload a lab PDF / slip photo, then click <strong>Structure Clinical Note</strong>.
                </div>
              ) : (
                <>
                  <div className="space-y-2.5">
                    {(
                      [
                        ['S', 'Subjective', activeEnc.soap?.subjective, '#F2B33D'],
                        ['O', 'Objective & Vitals', activeEnc.soap?.objective, '#2BB3BA'],
                        ['A', 'Assessment', activeEnc.soap?.assessment, '#7c6fd6'],
                        ['P', 'Treatment Plan', activeEnc.soap?.plan, '#13A27D'],
                      ] as const
                    ).map(([k, label, txt, col]) => (
                      <div key={k} className="flex gap-3 rounded-xl border border-teal-100 bg-[#f9fcfc] p-3">
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold text-white" style={{ background: col }}>
                          {k}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</div>
                          <p className="mt-0.5 text-sm leading-snug text-teal-950">{txt || '—'}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {(activeEnc.icd_codes?.length ?? 0) > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {activeEnc.icd_codes.map((c, idx) => (
                        <Pill key={idx} tone="lav">
                          <span className="font-mono">{c.code}</span> {c.description}
                        </Pill>
                      ))}
                    </div>
                  )}

                  <div className={cx('mt-auto pt-5')}>
                    <div className={cx('rounded-xl p-4', isSigned ? 'bg-ok-soft' : 'border border-teal-200 bg-[#f7fbfb]')}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-teal-950">
                            {isSigned ? 'Signed & Released to Hospital Desk' : 'Ready for Attending Physician Sign-Off'}
                          </div>
                          <div className="text-xs text-muted">
                            {isSigned
                              ? `Locked by ${activeEnc.guardrails?.signed_by || activeClinic.attending_doctor}`
                              : 'Hospital TPA Helpdesk handles all insurer paperwork automatically.'}
                          </div>
                        </div>
                        <Button disabled={isSigned || signing} onClick={handleDoctorSignOff}>
                          <Icon name={isSigned ? 'lock' : 'check'} className="size-4" />
                          {signing ? 'Signing…' : isSigned ? 'Signed & Locked' : 'Approve & Sign Off'}
                        </Button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </Card>
          </div>
        ) : step === 0 ? (
          /* ================================================================
             TPA HELPDESK — STAGE 1: VOICE / PAPER SLIP / LAB PDF CAPTURE
             ================================================================ */
          <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
            <Card className="p-6">
              <CardHeader
                title="Capture Admission Voice or Paper Slip"
                subtitle="Dictate from paper at the TPA desk, upload a lab PDF, or send a mobile link to the doctor"
                right={liveCallState === 'live' ? <WaveBars n={6} /> : undefined}
              />

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-teal-100 bg-teal-50/70 p-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => (liveCallState === 'live' ? stopLiveVoice() : startLiveVoice())}
                    disabled={liveCallState === 'connecting'}
                    className={cx(
                      'grid size-12 shrink-0 place-items-center rounded-xl text-white transition active:scale-95',
                      liveCallState === 'live' ? 'bg-alert' : 'bg-teal-700 hover:bg-teal-800',
                    )}
                    aria-label={liveCallState === 'live' ? 'End voice dictation' : 'Start voice dictation'}
                  >
                    <Icon name={liveCallState === 'live' ? 'phone' : 'mic'} className="size-5" />
                  </button>
                  <div>
                    <div className="text-sm font-semibold text-teal-950">
                      {liveCallState === 'live'
                        ? `Live (${agentStatus}) — Tap to end`
                        : liveCallState === 'connecting'
                        ? 'Connecting…'
                        : 'Start 20-Sec Voice Dictation'}
                    </div>
                    <div className="mt-1 flex gap-1">
                      {VOICE_LANGS.map(([code, lbl]) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setVoiceLang(code)}
                          disabled={liveCallState !== 'idle'}
                          className={cx(
                            'rounded px-1.5 py-0.5 text-[11px] font-semibold',
                            voiceLang === code ? 'bg-teal-700 text-white' : 'bg-white text-teal-800 ring-1 ring-teal-200',
                          )}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {liveCallState === 'live' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await koalaRef.current?.toggleMute()
                        } catch {}
                      }}
                    >
                      {callMuted ? 'Unmute' : 'Mute'}
                    </Button>
                  )}
                  <Button size="sm" variant={micActive ? 'primary' : 'outline'} onClick={toggleBrowserMic}>
                    <Icon name="mic" className="size-3.5" /> {micActive ? 'Stop Mic' : 'Browser Mic'}
                  </Button>
                </div>
              </div>

              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-teal-200 bg-[#f9fcfc] px-4 py-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-teal-950">Upload Slip or Lab PDF</div>
                    <div className="text-[11px] text-muted">Extract vitals &amp; labs automatically</div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => proofInputRef.current?.click()} disabled={uploadingProof}>
                    <Icon name="upload" className="size-4" />
                    {uploadingProof ? 'Extracting…' : 'Upload'}
                  </Button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/40 px-4 py-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-teal-950">Doctor on Rounds?</div>
                    <div className="text-[11px] text-muted">Send 1-tap phone link (no laptop)</div>
                  </div>
                  <Button size="sm" variant="outline" onClick={openDoctorMobileShare} disabled={pingLoading}>
                    <Icon name="phone" className="size-4" />
                    {pingLoading ? 'Creating…' : 'Send Link'}
                  </Button>
                </div>
              </div>

              {liveCallState !== 'idle' && (
                <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs text-teal-950">
                  <div className="font-semibold">
                    TPA Case Open: {activeEnc.patient_name} ({activeEnc.age_sex}) · {activeEnc.insurer} · {inr(activeEnc.estimated_bill_inr || 0)}
                  </div>
                  <div className="mt-1 text-muted">
                    {missingItems.length > 0
                      ? `Missing (${missingItems.length}): ${missingItems.join(' · ')}`
                      : 'All mandatory proofs verified.'}
                  </div>
                </div>
              )}

              {liveSegments.length > 0 && (
                <div ref={transcriptBoxRef} className="mt-3 max-h-44 space-y-2 overflow-y-auto rounded-xl bg-[#f9fcfc] p-3 ring-1 ring-teal-100">
                  {liveSegments.map((seg) => (
                    <div key={seg.id} className={cx('flex', seg.speaker === 'user' && 'justify-end')}>
                      <div
                        className={cx(
                          'max-w-[85%] rounded-xl px-3.5 py-2 text-xs',
                          seg.speaker === 'agent' ? 'bg-teal-50 text-teal-950' : 'bg-teal-700 text-white',
                        )}
                      >
                        {seg.text}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <MobileLiveDraftBanner draft={activeEnc.mobile_draft} className="mt-3" />

              <textarea
                ref={noteTextareaRef}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                rows={4}
                placeholder="Admission summary, duration, vitals, and lab notes appear here…"
                className="mt-3 w-full resize-none rounded-xl border border-teal-200 bg-[#f9fcfc] p-3.5 text-sm leading-relaxed text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setNoteInput(SAMPLE_NOTES[activeEnc.id] || `${activeEnc.patient_name}, ${activeEnc.age_sex} admitted under ${activeEnc.insurer}.`)}
                  className="text-xs font-semibold text-teal-800 hover:underline"
                >
                  Insert sample admission note
                </button>
                <Button onClick={() => structureAndAudit(true)} disabled={analyzing}>
                  {analyzing ? 'Auditing TPA Case…' : 'Generate SOAP & Audit TPA'} <Icon name="arrow" className="size-4" />
                </Button>
              </div>
            </Card>

            {/* Right: Case Snapshot */}
            <div className="space-y-5">
              <Card className="p-6">
                <CardHeader
                  title="Admission &amp; Policy Snapshot"
                  right={<Pill tone={activeEnc.dpdp_consent?.granted ? 'ok' : 'amber'}>{activeEnc.dpdp_consent?.granted ? 'DPDP OK' : 'Pending'}</Pill>}
                />
                <dl className="space-y-2.5 text-sm">
                  {[
                    ['Patient', `${activeEnc.patient_name} (${activeEnc.age_sex})`],
                    ['Insurer / Policy', `${activeEnc.insurer} · ${activeEnc.policy_no || '—'}`],
                    ['Ward & Cap', `${activeEnc.ward_category || 'Semi-Private Ward'} (${inr(activeEnc.room_rent_per_day ?? 4000)}/d vs ${inr(activeEnc.policy_room_cap_per_day ?? 5000)}/d)`],
                    ['Chief Complaint', activeEnc.intake?.chief_complaint || 'Pending dictation'],
                    ['Est. Claim Value', inr(activeEnc.estimated_bill_inr || 0)],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-start justify-between gap-4 rounded-xl bg-[#f8fbfb] px-3.5 py-2.5 ring-1 ring-teal-100">
                      <dt className="text-xs font-medium text-muted">{k}</dt>
                      <dd className="text-right font-semibold text-teal-950">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Card>

              <Button size="lg" className="w-full" variant="outline" onClick={() => setStep(1)}>
                Skip to TPA Pre-Auth Desk <Icon name="arrow" className="size-4" />
              </Button>
            </div>
          </div>
        ) : (
          /* ================================================================
             TPA HELPDESK — STAGE 2: INSURER AUDIT, DOCTOR PING & EXPORT
             ================================================================ */
          <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
            {/* Left Column: Score, Room Cap & Clinical Summary */}
            <div className="space-y-5">
              <Card className="flex flex-col items-center p-6">
                <ReadinessRing value={readiness} size={170} label={readiness >= 85 ? 'Ready for TPA' : 'Claim readiness'} />
                <div className="mt-2 text-xs font-medium text-muted">Denial risk: {100 - readiness}%</div>
                <div className={cx('mt-4 w-full rounded-xl p-4 text-center', missingItems.length > 0 || readiness < 85 ? 'bg-alert-soft' : 'bg-ok-soft')}>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {missingItems.length > 0 || readiness < 85 ? 'Est. claim value at risk' : 'Claim value protected'}
                  </div>
                  <div className={cx('mt-1 text-2xl font-bold', missingItems.length > 0 || readiness < 85 ? 'text-[#b9402f]' : 'text-[#0c7a5d]')}>
                    {inr(missingItems.length > 0 || readiness < 85 ? riskAmount : activeEnc.estimated_bill_inr)}
                  </div>
                </div>
                {(() => {
                  const rent = activeEnc.room_rent_per_day ?? 4000
                  const cap = activeEnc.policy_room_cap_per_day ?? 5000
                  const exceeds = rent > cap
                  return (
                    <div className={cx('mt-3 w-full rounded-xl p-3 text-xs ring-1', exceeds ? 'bg-amber-50 text-amber-950 ring-amber-200' : 'bg-teal-50/70 text-teal-950 ring-teal-100')}>
                      <div className="flex items-center justify-between font-semibold">
                        <span>Room-Rent Cap Check</span>
                        <Pill tone={exceeds ? 'amber' : 'ok'}>{exceeds ? 'Exceeds Cap' : 'Within Cap'}</Pill>
                      </div>
                      <div className="mt-1 text-[11px] text-muted">
                        {activeEnc.ward_category || 'Semi-Private Ward'} ({inr(rent)}/d vs {inr(cap)}/d cap)
                      </div>
                    </div>
                  )
                })()}
              </Card>

              {hasSoap && (
                <Card className="p-5">
                  <CardHeader title="Structured Clinical Note" right={<Pill tone="lav">{activeEnc.icd_codes?.[0]?.code || 'ICD-10'}</Pill>} />
                  <div className="space-y-2 text-xs">
                    <div><strong className="text-teal-900">S:</strong> {activeEnc.soap?.subjective}</div>
                    <div><strong className="text-teal-900">O:</strong> {activeEnc.soap?.objective}</div>
                    <div><strong className="text-teal-900">A:</strong> {activeEnc.soap?.assessment}</div>
                    <div><strong className="text-teal-900">P:</strong> {activeEnc.soap?.plan}</div>
                  </div>
                  {(activeEnc.attachments?.length ?? 0) > 0 && (
                    <div className="mt-3 border-t border-teal-100 pt-2.5 text-[11px] text-teal-800">
                      <strong>Attachments ({activeEnc.attachments!.length}):</strong>{' '}
                      {activeEnc.attachments!.map((a) => a.filename).join(', ')}
                    </div>
                  )}
                </Card>
              )}
            </div>

            {/* Right Column: Pre-Auth Checklist, Gap Resolution, Doctor Mobile Ping & Export */}
            <div className="space-y-5">
              <Card className="p-6">
                <CardHeader
                  title={`${activeEnc.insurer} Pre-Auth Checklist`}
                  subtitle={activeEnc.tpa_audit?.rule_reference || 'IRDAI Cashless Pre-Auth Audit'}
                  right={auditing ? <Pill>Checking…</Pill> : missingItems.length ? <Pill tone="alert">{missingItems.length} missing</Pill> : <Pill tone="ok">Complete</Pill>}
                />
                <ul className="space-y-2">
                  {checkedItems.map((item, idx) => (
                    <li key={`ok-${idx}`} className="flex items-center gap-3 rounded-xl bg-teal-50/70 px-4 py-2.5 text-sm">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
                        <Icon name="check" className="size-3.5" strokeWidth={3} />
                      </span>
                      <span className="font-medium text-teal-950">{item}</span>
                    </li>
                  ))}
                  {missingItems.map((item, idx) => (
                    <li key={`miss-${idx}`}>
                      <button
                        type="button"
                        onClick={() => prefillMissingItem(item)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl bg-alert-soft px-4 py-2.5 text-left text-sm transition hover:ring-1 hover:ring-amber-400"
                      >
                        <div className="flex items-center gap-3">
                          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-alert text-white">
                            <Icon name="x" className="size-3.5" strokeWidth={3} />
                          </span>
                          <span className="font-medium text-teal-950">{item}</span>
                        </div>
                        <span className="shrink-0 rounded-md bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-teal-900 ring-1 ring-amber-200">
                          + Fill
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>

              {(!isSigned || missingItems.length > 0 || readiness < 85) && (
                <Card className="p-6">
                  <CardHeader
                    title={isSigned ? 'Fill Missing Audit Proofs (Unlocks for Quick Re-Sign)' : 'Resolve Missing Proofs & Get Physician Sign-Off'}
                    subtitle={
                      isSigned
                        ? 'Adding vitals, diagnosis, plan, or a lab PDF automatically updates the note and prompts a 1-tap physician re-sign.'
                        : 'Click any red missing item above to pre-fill, upload a lab PDF / slip photo, or ping the doctor on rounds.'
                    }
                  />
                  <MobileLiveDraftBanner draft={activeEnc.mobile_draft} className="mb-4" />
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <input
                      ref={addendumInputRef}
                      value={addendum}
                      onChange={(e) => setAddendum(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && verifyAddendum()}
                      placeholder="Type missing vitals, working diagnosis, admission plan, or CBC/NS1 result…"
                      className="h-11 flex-1 rounded-xl border border-teal-200 bg-[#f9fcfc] px-4 text-sm text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
                    />
                    <Button variant="outline" onClick={() => verifyAddendum()} disabled={!addendum.trim() || auditing}>
                      {auditing ? 'Re-Auditing…' : 'Verify addendum'}
                    </Button>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs text-teal-950">
                    <div className="flex items-center gap-2 font-semibold">
                      <Icon name="phone" className="size-4 text-teal-700" />
                      <span>
                        {isSigned
                          ? 'Need the doctor to dictate missing vitals/diagnosis or re-sign after updates? Send a 1-tap mobile link.'
                          : 'Physician sign-off required before final packet export (send to doctor’s phone in 1 tap).'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchRole('doctor')}
                      className="rounded-lg bg-white px-3 py-1.5 font-semibold text-teal-900 ring-1 ring-teal-200 hover:bg-teal-50"
                    >
                      Switch to Doctor View
                    </button>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-3 border-t border-teal-100 pt-4">
                    <Button variant="outline" onClick={() => proofInputRef.current?.click()} disabled={uploadingProof || auditing}>
                      <Icon name="upload" className="size-4" />
                      {uploadingProof ? 'Extracting PDF/Photo…' : 'Upload Lab PDF / Slip Photo'}
                    </Button>
                    <Button onClick={openDoctorMobileShare} disabled={pingLoading}>
                      <Icon name="phone" className="size-4" />
                      {pingLoading ? 'Creating Mobile Link…' : 'Ping Doctor on Mobile'}
                    </Button>
                    {missingItems.length > 0 && (
                      <Button
                        variant="outline"
                        disabled={auditing}
                        onClick={() =>
                          verifyAddendum(
                            SAMPLE_PROOFS[activeEnc.id] ||
                              'Baseline vitals recorded (BP 118/76, HR 88, Temp 99.8F), working diagnosis & inpatient admission plan documented, and formal diagnostic lab report attached.',
                          )
                        }
                      >
                        <Icon name="spark" className="size-4" /> Auto-fill sample vitals &amp; lab
                      </Button>
                    )}
                  </div>
                </Card>
              )}

              {isSigned && (
                <Card className={cx('p-6', isPacketComplete ? 'border-emerald-200 bg-emerald-50/40' : 'border-amber-200 bg-amber-50/40')}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <Pill tone={isPacketComplete ? 'ok' : 'amber'}>
                        <Icon name="lock" className="size-3.5" /> {isPacketComplete ? 'Signed & Locked' : `Signed Early · Incomplete (${readiness}%)`}
                      </Pill>
                      <h3 className="mt-2.5 text-xl font-bold text-teal-950">
                        {isPacketComplete ? 'Cashless Pre-Auth Packet Ready' : 'Draft Signed — Fill Missing Proofs Above Before Submission'}
                      </h3>
                      <p className="mt-1 text-xs text-muted">
                        Approved by {activeEnc.guardrails?.signed_by || activeClinic.attending_doctor}
                        {!isPacketComplete ? ` · ${missingItems.length} insurer item${missingItems.length === 1 ? '' : 's'} still pending` : ''}
                      </p>
                    </div>
                    <div className="no-print flex flex-wrap gap-2">
                      <Button size="sm" variant={isPacketComplete ? 'primary' : 'outline'} onClick={() => downloadPdf(false)}>
                        <Icon name="doc" className="size-4" /> {isPacketComplete ? 'Download A4 PDF' : 'Download Draft PDF'}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => downloadPdf(true)}>
                        <Icon name="printer" className="size-4" /> View / Print PDF
                      </Button>
                      <Button variant="outline" size="sm" onClick={downloadFhir}>
                        <Icon name="doc" className="size-4" /> Export FHIR R4
                      </Button>
                    </div>
                  </div>
                </Card>
              )}

              <div className="no-print">
                <button
                  type="button"
                  onClick={() => setAuditOpen((o) => !o)}
                  className="text-xs font-semibold text-muted hover:text-teal-900 underline"
                >
                  {auditOpen ? `Hide Zespan audit log (${traces.length})` : `View Zespan audit log (${traces.length})`}
                </button>
                {auditOpen && (
                  <Card className="mt-3 p-5">
                    <div className="max-h-52 space-y-2 overflow-y-auto">
                      {traces.slice(0, 8).map((t) => (
                        <div key={t.id} className="flex items-start justify-between gap-3 rounded-xl bg-[#f8fbfb] px-3.5 py-2.5 text-xs ring-1 ring-teal-100">
                          <div>
                            <div className="font-semibold text-teal-950">
                              <span className="mr-2 rounded bg-teal-800 px-1.5 py-0.5 font-mono text-[10px] text-white">{t.category}</span>
                              {t.title}
                            </div>
                            <div className="mt-0.5 text-muted">{t.detail}</div>
                          </div>
                          <Pill tone={t.status === 'PASS' ? 'ok' : t.status === 'ERROR' ? 'alert' : 'amber'}>{t.status}</Pill>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {notice && (
        <div
          className="no-print fixed bottom-6 left-1/2 z-50 w-[min(92vw,500px)] -translate-x-1/2 rounded-xl bg-teal-950 px-4 py-3 text-sm font-medium text-white shadow-lg md:left-[calc(50%+134px)]"
          role="status"
        >
          {notice}
        </div>
      )}

      {!dpdpConsentOk && (
        <div
          role="dialog"
          aria-label="Hospital DPDP Standing Consent"
          className="no-print fixed bottom-4 right-4 z-50 w-[min(420px,calc(100vw-2rem))] rounded-2xl bg-white p-4 shadow-soft ring-1 ring-teal-200"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700">
              <Icon name="shield" className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-teal-950">DPDP Act 2023 · Hospital Standing Consent</div>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Accept once for this hospital desk: voice dictation is masked for phone/Aadhaar PII and used only for ABDM SOAP notes &amp; cashless TPA pre-auths.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={acceptDpdpConsent}>
                  Accept &amp; Enable Instant Voice
                </Button>
                <a href="/privacy" className="text-xs font-semibold text-teal-800 hover:underline">
                  Privacy notice
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {doctorShareOpen && doctorPing && activeEnc && (
        <div className="no-print fixed inset-0 z-50 grid place-items-center bg-teal-950/50 p-4 backdrop-blur-sm" onClick={() => setDoctorShareOpen(false)}>
          <div role="dialog" aria-modal="true" className="w-full max-w-md overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-teal-100 bg-teal-800 px-6 py-4 text-white">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">Zero Laptop Needed on Rounds</div>
              <h2 className="mt-0.5 text-lg font-semibold">Share Mobile Link to {doctorPing.doctor_name}</h2>
            </div>
            <div className="space-y-4 p-6 text-xs">
              <p className="leading-relaxed text-muted">
                Send this 1-tap link to the doctor’s phone for <strong>{activeEnc.patient_name} ({activeEnc.id})</strong>. They can speak missing vitals and tap <strong>Approve &amp; Sign Off</strong> without seeing any billing screens.
              </p>
              <div className="rounded-xl border border-teal-200 bg-[#f8fbfb] p-3 font-mono text-[11px] break-all text-teal-950">
                {doctorPing.mobile_url}
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(doctorPing.whatsapp_text)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Send via WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(doctorPing.mobile_url)
                    setNotice('Mobile doctor link copied')
                  }}
                  className="inline-flex h-9 items-center rounded-full border border-teal-200 bg-white px-4 text-xs font-semibold text-teal-900 hover:bg-teal-50"
                >
                  Copy Link
                </button>
                <a
                  href={`/#/doctor-signoff?token=${encodeURIComponent(doctorPing.token)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center rounded-full border border-teal-200 bg-teal-50 px-4 text-xs font-semibold text-teal-900 hover:bg-teal-100"
                >
                  Open Mobile View
                </a>
              </div>
              <div className="flex justify-end border-t border-teal-100 pt-3">
                <Button variant="ghost" size="sm" onClick={() => setDoctorShareOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {newPatientOpen && (
        <NewPatientModal
          clinicId={activeClinicId}
          staffRole={staffRole}
          defaultCity={activeClinic.city}
          dpdpStandingConsent={dpdpConsentOk}
          onClose={() => setNewPatientOpen(false)}
          onCreated={async (created) => {
            setNewPatientOpen(false)
            await refreshAll()
            setSelectedId(created.id)
            setStep(0)
            setNotice(`Admitted ${created.patient_name} (${created.id})`)
          }}
        />
      )}

      {newClinicOpen && (
        <NewClinicModal
          onClose={() => setNewClinicOpen(false)}
          onCreated={async (clinic) => {
            setNewClinicOpen(false)
            await refreshAll()
            setActiveClinicId(clinic.id)
            setNotice(`Created ${clinic.name}`)
          }}
        />
      )}

      {planModalOpen && (
        <PlanModal
          clinic={activeClinic}
          staffRole={staffRole}
          onClose={() => setPlanModalOpen(false)}
          onUpdated={async (updated) => {
            setPlanModalOpen(false)
            await refreshAll()
            setNotice(`Updated plan to ${updated.plan === 'pro' ? 'Hospital TPA Pro' : 'Nursing Home Starter'}`)
          }}
        />
      )}

      {inviteOpen && (
        <InviteMemberModal
          clinicId={activeClinic.id}
          clinicName={activeClinic.name}
          onClose={() => setInviteOpen(false)}
          onInvited={() => {
            setInviteOpen(false)
            refreshAll()
            setNotice(`Staff invite added to ${activeClinic.name}`)
          }}
        />
      )}
    </div>
  )
}

function NewPatientModal({
  clinicId,
  staffRole,
  defaultCity,
  dpdpStandingConsent,
  onClose,
  onCreated,
}: {
  clinicId: string
  staffRole: StaffRole
  defaultCity: string
  dpdpStandingConsent: boolean
  onClose: () => void
  onCreated: (enc: Encounter) => void
}) {
  const [name, setName] = useState('')
  const [ageSex, setAgeSex] = useState('48M')
  const [city, setCity] = useState(defaultCity || 'Mangaluru')
  const [insurer, setInsurer] = useState('Star Health')
  const [ward, setWard] = useState('Semi-Private Ward')
  const [bill, setBill] = useState(26500)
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
          dpdp_standing_consent: dpdpStandingConsent,
        },
        clinicId,
        staffRole,
      )
      onCreated(created)
    } finally {
      setSaving(false)
    }
  }

  const field = 'mt-1.5 h-10 w-full rounded-xl border border-teal-200 bg-[#f9fcfc] px-3.5 text-sm text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500'
  return (
    <div className="no-print fixed inset-0 z-50 grid place-items-center bg-teal-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="w-full max-w-md overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-teal-100 bg-teal-800 px-6 py-4 text-white">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">IPD Cashless Desk</div>
          <h2 className="mt-0.5 text-lg font-semibold">New patient admission</h2>
        </div>
        <div className="space-y-3 p-6">
          <label className="block text-xs font-semibold text-teal-950">
            Patient name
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
                <option value="Star Health">Star Health (TPA)</option>
                <option value="HDFC Ergo">HDFC Ergo (TPA)</option>
                <option value="New India Assurance">New India Assurance</option>
                <option value="ICICI Lombard">ICICI Lombard</option>
                <option value="Niva Bupa">Niva Bupa</option>
                <option value="Care Health">Care Health</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-teal-950">
              Est. Claim (INR)
              <input type="number" value={bill} onChange={(e) => setBill(Number(e.target.value) || 0)} className={field} />
            </label>
          </div>
          <label className="block text-xs font-semibold text-teal-950">
            Ward / Room Category (Policy Cap: ₹5,000/day)
            <select value={ward} onChange={(e) => setWard(e.target.value)} className={field}>
              <option value="General Ward">General Ward (₹2,500/day)</option>
              <option value="Semi-Private Ward">Semi-Private Ward (₹4,000/day)</option>
              <option value="Private AC Room">Private AC Room (₹7,500/day · Exceeds cap)</option>
            </select>
          </label>
          <div className="mt-4 flex justify-end gap-2 border-t border-teal-100 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" disabled={!name.trim() || saving} onClick={submit}>
              {saving ? 'Admitting…' : 'Admit patient'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function NewClinicModal({ onClose, onCreated }: { onClose: () => void; onCreated: (clinic: Clinic) => void }) {
  const [name, setName] = useState('')
  const [city, setCity] = useState('Bengaluru')
  const [plan, setPlan] = useState<ClinicPlan>('pro')
  const [doctor, setDoctor] = useState('Dr. Kavya Hegde')
  const [billing, setBilling] = useState('Rohan Kulkarni (TPA Desk)')
  const [lang, setLang] = useState('en-IN')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!name.trim()) return
    setSaving(true)
    try {
      const created = await createClinic({
        name: name.trim(),
        city,
        attending_doctor: doctor,
        billing_officer: billing,
        default_language: lang,
        plan,
      })
      onCreated(created)
    } finally {
      setSaving(false)
    }
  }

  const field = 'mt-1.5 h-10 w-full rounded-xl border border-teal-200 bg-[#f9fcfc] px-3.5 text-sm text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500'
  return (
    <div className="no-print fixed inset-0 z-50 grid place-items-center bg-teal-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="w-full max-w-md overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-teal-100 bg-teal-800 px-6 py-4 text-white">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">Hospital Onboarding</div>
          <h2 className="mt-0.5 text-lg font-semibold">New Hospital Workspace</h2>
        </div>
        <div className="space-y-3 p-6">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPlan('starter')}
              className={cx(
                'rounded-xl border px-3 py-2 text-left text-xs transition',
                plan === 'starter' ? 'border-teal-700 bg-teal-50 font-semibold text-teal-950' : 'border-teal-100 text-muted',
              )}
            >
              Nursing Home (₹1,999)
            </button>
            <button
              type="button"
              onClick={() => setPlan('pro')}
              className={cx(
                'rounded-xl border px-3 py-2 text-left text-xs transition',
                plan === 'pro' ? 'border-teal-700 bg-teal-50 font-semibold text-teal-950' : 'border-teal-100 text-muted',
              )}
            >
              Hospital Pro (₹4,999)
            </button>
          </div>
          <label className="block text-xs font-semibold text-teal-950">
            Hospital / Nursing home name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Father Muller Hospital" className={field} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-teal-950">
              City
              <input value={city} onChange={(e) => setCity(e.target.value)} className={field} />
            </label>
            <label className="block text-xs font-semibold text-teal-950">
              Language
              <select value={lang} onChange={(e) => setLang(e.target.value)} className={field}>
                <option value="en-IN">English</option>
                <option value="kn-IN">Kannada</option>
                <option value="hi-IN">Hindi</option>
                <option value="ml-IN">Malayalam</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-teal-950">
              TPA Helpdesk Lead
              <input value={billing} onChange={(e) => setBilling(e.target.value)} className={field} />
            </label>
            <label className="block text-xs font-semibold text-teal-950">
              Attending Doctor
              <input value={doctor} onChange={(e) => setDoctor(e.target.value)} className={field} />
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2 border-t border-teal-100 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" disabled={!name.trim() || saving} onClick={submit}>
              {saving ? 'Creating…' : 'Create workspace'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function PlanModal({
  clinic,
  staffRole,
  onClose,
  onUpdated,
}: {
  clinic: Clinic
  staffRole: StaffRole
  onClose: () => void
  onUpdated: (clinic: Clinic) => void
}) {
  const [selected, setSelected] = useState<ClinicPlan>(clinic.plan === 'starter' ? 'starter' : 'pro')
  const [saving, setSaving] = useState(false)

  const savePlan = async () => {
    setSaving(true)
    try {
      const updated = await updateClinicPlan(selected, clinic.id, staffRole)
      onUpdated(updated)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="no-print fixed inset-0 z-50 grid place-items-center bg-teal-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="w-full max-w-md overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-teal-100 bg-teal-800 px-6 py-4 text-white">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">{clinic.name}</div>
          <h2 className="mt-0.5 text-lg font-semibold">Hospital Subscription Plan</h2>
        </div>
        <div className="space-y-3 p-6">
          <button
            type="button"
            onClick={() => setSelected('starter')}
            className={cx(
              'w-full rounded-xl border p-4 text-left transition',
              selected === 'starter' ? 'border-teal-700 bg-teal-50 ring-2 ring-teal-600/25' : 'border-teal-100',
            )}
          >
            <div className="flex items-center justify-between text-sm font-bold text-teal-950">
              <span>Nursing Home Starter</span>
              <span>₹1,999 / hospital / mo</span>
            </div>
            <p className="mt-1 text-xs text-muted">Up to 30 beds · 20-sec voice, PDF/slip OCR, Star/HDFC/New India rules</p>
          </button>

          <button
            type="button"
            onClick={() => setSelected('pro')}
            className={cx(
              'w-full rounded-xl border p-4 text-left transition',
              selected === 'pro' ? 'border-teal-700 bg-teal-50 ring-2 ring-teal-600/25' : 'border-teal-100',
            )}
          >
            <div className="flex items-center justify-between text-sm font-bold text-teal-950">
              <span>Hospital TPA Pro</span>
              <span>₹4,999 / hospital / mo</span>
            </div>
            <p className="mt-1 text-xs text-muted">30–200 beds · Unlimited staff, room-rent cap alerts &amp; NHCX FHIR R4</p>
          </button>

          <div className="mt-4 flex justify-end gap-2 border-t border-teal-100 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" disabled={saving} onClick={savePlan}>
              {saving ? 'Updating…' : `Activate ${selected === 'pro' ? 'Hospital Pro' : 'Nursing Home'}`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function InviteMemberModal({
  clinicId,
  clinicName,
  onClose,
  onInvited,
}: {
  clinicId: string
  clinicName: string
  onClose: () => void
  onInvited: () => void
}) {
  const [email, setEmail] = useState('')
  const [staffName, setStaffName] = useState('')
  const [role, setRole] = useState<StaffRole>('billing')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!email.trim()) return
    setSaving(true)
    try {
      await inviteClinicMember({ email: email.trim(), role, staff_name: staffName.trim(), clinic_id: clinicId })
      onInvited()
    } finally {
      setSaving(false)
    }
  }

  const field = 'mt-1.5 h-10 w-full rounded-xl border border-teal-200 bg-[#f9fcfc] px-3.5 text-sm text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500'
  return (
    <div className="no-print fixed inset-0 z-50 grid place-items-center bg-teal-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="w-full max-w-md overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-teal-100 bg-teal-800 px-6 py-4 text-white">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">{clinicName}</div>
          <h2 className="mt-0.5 text-lg font-semibold">Invite Hospital Staff</h2>
        </div>
        <div className="space-y-3 p-6">
          <label className="block text-xs font-semibold text-teal-950">
            Staff Google Email
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="e.g. billing@coastalcare.in" className={field} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-teal-950">
              Staff Name
              <input value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="Priya Nair" className={field} />
            </label>
            <label className="block text-xs font-semibold text-teal-950">
              Assigned Role
              <select value={role} onChange={(e) => setRole(e.target.value as StaffRole)} className={field}>
                <option value="billing">TPA Helpdesk</option>
                <option value="doctor">Attending Doctor</option>
                <option value="reception">Admission Desk</option>
              </select>
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2 border-t border-teal-100 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" disabled={!email.trim() || saving} onClick={submit}>
              {saving ? 'Inviting…' : 'Send workspace invite'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
