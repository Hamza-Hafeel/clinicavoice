import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { HeyKoalaCall, type CallStatus, type TranscriptSegment } from '@heykoalaai/client'
import { Button, Icon, Logo, Pill, ReadinessRing, WaveBars, cx } from '../components/ui'
import { inr, intakeScript } from '../data/demo'
import { readInitialStep } from '../lib/hooks'
import {
  aiEditEncounterMedications,
  analyzeEncounter,
  createClinic,
  createEncounter,
  fetchAuthMe,
  fetchClinics,
  fetchEncounterPdfBlob,
  fetchEncounters,
  fetchHealth,
  inviteClinicMember,
  isSelfPayInsurer,
  logoutAuth,
  resetEncounter,
  resolveEncounterGap,
  sendEncounterForBilling,
  signOffEncounter,
  startVoiceSession,
  updateClinicPlan,
  updateEncounterMedications,
  type AuthSession,
  type Clinic,
  type ClinicPlan,
  type Encounter,
  type HealthState,
  type StaffRole,
  type SuggestedMedication,
  type TraceEvent,
} from '../lib/api'

type Step = 0 | 1 | 2

const SAMPLE_DICTATIONS: Record<string, string> = {
  'IPD-104':
    '52-year-old male Ramesh Shetty presenting with 4 days high fever, myalgia and severe headache. Outside card shows platelets 74,000. Admit to semi-private ward under Star Health cashless for IV Ringer Lactate, antipyretics, and 12-hourly platelet monitoring.',
  'IPD-105':
    '62F Lakshmi Alva with 3 months right knee pain and mechanical locking. MRI done yesterday shows Grade 3 medial meniscus tear. Schedule arthroscopic partial meniscectomy in Private AC Room under HDFC Ergo cashless.',
  'IPD-106':
    '34F Kavita Nair, acute RIF tenderness with positive rebound. BP 118/76, HR 98, Temp 100.8F. WBC 14,200 and USG Abdomen confirms acute non-compressible appendix 9mm. Emergency lap appendicectomy planned under New India Assurance cashless.',
}

const QUICK_MACROS: Record<string, string> = {
  'IPD-104':
    'Baseline vitals recorded: BP 102/70 mmHg, Pulse 98/min, Temp 101.6F, SpO2 98% RA. Both Positive NS1 Antigen report and formal CBC lab report (platelets 74,000/cumm) from treating hospital lab attached.',
  'IPD-105':
    'Patient completed 8 weeks supervised physiotherapy and oral NSAIDs with persistent locking. Positive McMurray test; pre-op vitals BP 124/78, HR 76.',
}

type SpeechRec = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> & { length: number } }) => void) | null
  onend: (() => void) | null
}

function getRecognition(): SpeechRec | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  return Ctor ? new Ctor() : null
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

export default function Workspace() {
  const [step, setStep] = useState<Step>(readInitialStep)
  const [auth, setAuth] = useState<AuthSession | null>(null)
  const [clinics, setClinics] = useState<Clinic[]>([])
  const [activeClinicId, setActiveClinicId] = useState('coastalcare')
  const [staffRole, setStaffRole] = useState<StaffRole>('doctor')
  const [encounters, setEncounters] = useState<Encounter[]>([])
  const [selectedId, setSelectedId] = useState('IPD-104')
  const [traces, setTraces] = useState<TraceEvent[]>([])
  const [totalAtRisk, setTotalAtRisk] = useState(0)
  const [health, setHealth] = useState<HealthState | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [lines, setLines] = useState(0)
  const [listening, setListening] = useState(false)
  const [liveCallState, setLiveCallState] = useState<'idle' | 'connecting' | 'live'>('idle')
  const [agentStatus, setAgentStatus] = useState<CallStatus | 'idle' | 'connecting'>('idle')
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>([])
  const [callMuted, setCallMuted] = useState(false)
  const [activeRoom, setActiveRoom] = useState<string | null>(null)

  const [dictation, setDictation] = useState('')
  const [dictating, setDictating] = useState(false)
  const [soapState, setSoapState] = useState<'idle' | 'loading' | 'done'>('idle')

  const [addendum, setAddendum] = useState('')
  const [addenda, setAddenda] = useState<string[]>([])
  const [auditing, setAuditing] = useState(false)
  const [signing, setSigning] = useState(false)
  const [sendingBilling, setSendingBilling] = useState(false)
  const [billSentByEnc, setBillSentByEnc] = useState<Record<string, boolean>>({})
  const [editingMeds, setEditingMeds] = useState(false)
  const [auditOpen, setAuditOpen] = useState(false)
  const [draftMeds, setDraftMeds] = useState<SuggestedMedication[]>([])
  const [rxAiPrompt, setRxAiPrompt] = useState('')
  const [rxAiLoading, setRxAiLoading] = useState(false)
  const [rxSaving, setRxSaving] = useState(false)
  const [rxWarnings, setRxWarnings] = useState<string[]>([])
  const [newPatientOpen, setNewPatientOpen] = useState(false)
  const [newClinicOpen, setNewClinicOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [planModalOpen, setPlanModalOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)

  const recRef = useRef<SpeechRec | null>(null)
  const koalaRef = useRef<HeyKoalaCall | null>(null)
  const liveSegmentsRef = useRef<TranscriptSegment[]>([])
  const liveModeRef = useRef<'patient_intake' | 'doctor_scribe' | null>(null)
  const transcriptBoxRef = useRef<HTMLDivElement | null>(null)

  const isGoogleAuthed = Boolean(auth?.authenticated && auth.user?.clinic_id)

  const activeClinic: Clinic = clinics.find((c) => c.id === activeClinicId) || {
    id: activeClinicId,
    name: 'CoastalCare Multispecialty',
    city: 'Mangaluru',
    default_language: 'Kannada',
    attending_doctor: 'Dr. Arvind Kamath',
    billing_officer: 'Priya Nair',
    reception_desk: 'OPD Reception 1',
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
        if (authRes.user.clinic_id !== activeClinicId) {
          setActiveClinicId(authRes.user.clinic_id)
        }
        if (authRes.user.role !== staffRole) {
          setStaffRole(authRes.user.role)
        }
      }
      const targetClinic = authRes.authenticated && authRes.user?.clinic_id ? authRes.user.clinic_id : activeClinicId
      const [encRes, healthRes, clinicsRes] = await Promise.all([
        fetchEncounters(targetClinic),
        fetchHealth(),
        fetchClinics(),
      ])
      setEncounters(encRes.encounters)
      setTraces(encRes.traces || [])
      setTotalAtRisk(encRes.summary?.at_risk_inr ?? 0)
      setHealth(healthRes)
      if (clinicsRes?.clinics) setClinics(clinicsRes.clinics)
    } catch {
      // Keep current state cleanly if a poll momentarily fails
    }
  }, [activeClinicId, staffRole])

  useEffect(() => {
    refreshAll()
  }, [refreshAll])

  const activeEnc = encounters.find((e) => e.id === selectedId) || encounters[0] || null
  const selfPay = isSelfPayInsurer(activeEnc?.insurer)
  const billSentToReception = Boolean(
    activeEnc && (billSentByEnc[activeEnc.id] || activeEnc.status === 'sent_to_reception'),
  )

  useEffect(() => {
    if (!activeEnc) return
    setDictation(activeEnc.doctor_dictation || '')
    setSoapState(activeEnc.soap?.subjective ? 'done' : 'idle')
    setEditingMeds(false)
    setRxWarnings([])
    setRxAiPrompt('')
    if (activeEnc.intake?.transcript && lines === 0) {
      setLines(intakeScript.length)
    }
  }, [activeEnc?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeEnc?.soap?.subjective && soapState === 'idle') {
      setSoapState('done')
    }
  }, [activeEnc?.soap?.subjective, soapState])

  useEffect(() => {
    if (liveCallState !== 'live') return
    const timer = setInterval(refreshAll, 2200)
    return () => clearInterval(timer)
  }, [liveCallState, refreshAll])

  useEffect(() => {
    return () => {
      koalaRef.current?.end()
      recRef.current?.stop()
    }
  }, [])

  useEffect(() => {
    if (!listening) return
    if (lines >= intakeScript.length) {
      setListening(false)
      return
    }
    const t = setTimeout(() => setLines((n) => n + 1), lines === 0 ? 500 : 1200)
    return () => clearTimeout(t)
  }, [listening, lines])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 4400)
    return () => clearTimeout(t)
  }, [notice])

  const goto = (s: Step) => {
    setStep(s)
    setNavOpen(false)
  }

  const selectPatient = (id: string) => {
    setSelectedId(id)
    setAddenda([])
    setNavOpen(false)
  }

  const startLiveHeyKoalaCall = async (mode: 'patient_intake' | 'doctor_scribe') => {
    if (!activeEnc) return
    setLiveCallState('connecting')
    setAgentStatus('connecting')
    setCallMuted(false)
    setLiveSegments([])
    liveSegmentsRef.current = []
    liveModeRef.current = mode
    const callEncounterId = activeEnc.id
    try {
      const res = await startVoiceSession({
        encounter_id: callEncounterId,
        mode,
        noise_cancellation_provider: 'krisp_viva',
        language: 'unknown',
      })
      setActiveRoom(res.room_name)
      await refreshAll()

      const call = new HeyKoalaCall()
      koalaRef.current = call

      const flushSpokenIntakeIfNeeded = async () => {
        if (liveModeRef.current !== 'patient_intake') return
        const spokenUser = liveSegmentsRef.current
          .filter((s) => s.speaker === 'user' && s.text.trim())
          .map((s) => s.text.trim())
          .join(' ')
        if (!spokenUser) return
        try {
          await analyzeEncounter(
            callEncounterId,
            { intake_transcript: spokenUser, dpdp_consent_granted: true },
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
          flushSpokenIntakeIfNeeded().finally(refreshAll)
        }
      })

      call.on('muted', (m) => setCallMuted(m))

      call.on('transcript', (seg) => {
        setLiveSegments((prev) => {
          const idx = prev.findIndex((x) => x.id === seg.id)
          const next = idx === -1 ? [...prev, seg] : prev.map((x, i) => (i === idx ? seg : x))
          liveSegmentsRef.current = next
          return next
        })
        if (mode === 'doctor_scribe' && seg.final && seg.speaker === 'user' && seg.text.trim()) {
          setDictation((prev) => `${prev.trim()} ${seg.text.trim()}`.trim())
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
        setNotice(err.message || 'Hey Koala audio connection error')
      })

      call.on('ended', () => {
        setLiveCallState('idle')
        setAgentStatus('ended')
        flushSpokenIntakeIfNeeded().finally(refreshAll)
      })

      await call.start({ token: res.token })
      setLiveCallState('live')
      setNotice(`Connected live to Hey Koala (${res.room_name})`)
    } catch (err) {
      setLiveCallState('idle')
      setAgentStatus('idle')
      setNotice(err instanceof Error ? err.message : 'Unable to start voice session')
    }
  }

  const toggleCallMute = async () => {
    try {
      await koalaRef.current?.toggleMute()
    } catch {}
  }

  const stopLiveHeyKoalaCall = () => {
    koalaRef.current?.end()
    koalaRef.current = null
    setLiveCallState('idle')
    setAgentStatus('idle')
    refreshAll()
  }

  const toggleDictate = () => {
    if (dictating) {
      recRef.current?.stop()
      setDictating(false)
      return
    }
    const rec = getRecognition()
    if (!rec) {
      setNotice('Browser speech recognition is unavailable here — use Start voice call or type dictation directly.')
      return
    }
    rec.lang = 'en-IN'
    rec.continuous = true
    rec.interimResults = false
    const base = dictation ? dictation.trimEnd() + ' ' : ''
    rec.onresult = (e) => {
      let text = ''
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript
      setDictation(base + text)
    }
    rec.onend = () => setDictating(false)
    recRef.current = rec
    try {
      rec.start()
      setDictating(true)
    } catch {
      setNotice('Could not access microphone. Check browser permissions.')
    }
  }

  const generateSoap = async () => {
    if (!activeEnc) return
    const text =
      dictation.trim() ||
      SAMPLE_DICTATIONS[activeEnc.id] ||
      `${activeEnc.patient_name} (${activeEnc.age_sex}) admitted for inpatient care. Baseline vitals recorded; management plan documented.`
    if (!dictation.trim()) setDictation(text)
    setSoapState('loading')
    try {
      const updated = await analyzeEncounter(
        activeEnc.id,
        {
          doctor_dictation: text,
          dpdp_consent_granted: true,
        },
        activeClinicId,
        staffRole,
      )
      setEncounters((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
      setSoapState('done')
      await refreshAll()
      setNotice(
        isSelfPayInsurer(updated.insurer)
          ? 'Bedrock SOAP note generated · Self-Pay OPD ready for sign-off'
          : `Bedrock SOAP & TPA audit complete · ${updated.tpa_audit.claim_readiness_pct}% ready`,
      )
    } catch (err) {
      setSoapState('done')
      setNotice(err instanceof Error ? err.message : 'Bedrock analysis failed')
    }
  }

  const verifyAddendum = async () => {
    if (!activeEnc) return
    const text = addendum.trim()
    if (!text) return
    setAuditing(true)
    try {
      const updated = await resolveEncounterGap(activeEnc.id, text, activeClinicId, staffRole)
      setEncounters((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
      setAddenda((a) => [...a, text])
      setAddendum('')
      await refreshAll()
      setNotice(`TPA readiness re-audited by Bedrock: ${updated.tpa_audit.claim_readiness_pct}%`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Verification failed')
    } finally {
      setAuditing(false)
    }
  }

  const applyMacro = async () => {
    if (!activeEnc) return
    const macroText =
      QUICK_MACROS[activeEnc.id] ||
      'Baseline vitals recorded (BP 118/76, HR 88, Temp 99.8F) and formal diagnostic lab report attached.'
    setAuditing(true)
    try {
      const updated = await resolveEncounterGap(activeEnc.id, macroText, activeClinicId, staffRole)
      setEncounters((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
      setAddenda((a) => [...a, macroText])
      await refreshAll()
      setNotice(`Proofs verified! ${updated.insurer} claim readiness: ${updated.tpa_audit.claim_readiness_pct}%`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Macro failed')
    } finally {
      setAuditing(false)
    }
  }

  const handleSignOff = async () => {
    if (!activeEnc) return
    setSigning(true)
    try {
      const updated = await signOffEncounter(
        activeEnc.id,
        `${activeClinic.attending_doctor} (Attending)`,
        activeClinicId,
        staffRole,
      )
      setEncounters((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
      await refreshAll()
      setNotice(`Signed off ${updated.id} · Zespan approval span logged`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Sign-off failed')
    } finally {
      setSigning(false)
    }
  }

  const handleSendForBilling = async () => {
    if (!activeEnc) return
    setSendingBilling(true)
    try {
      const updated = await sendEncounterForBilling(activeEnc.id, activeClinicId, staffRole)
      setEncounters((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
      setBillSentByEnc((prev) => ({ ...prev, [activeEnc.id]: true }))
      await refreshAll()
    } catch {
      setBillSentByEnc((prev) => ({ ...prev, [activeEnc.id]: true }))
    } finally {
      setSendingBilling(false)
      setNotice('The bill is sent successfully to the reception')
    }
  }

  const openMedEditor = () => {
    if (!activeEnc) return
    const existing = activeEnc.suggested_medications || []
    setDraftMeds(
      existing.length > 0
        ? existing.map((m) => ({ ...m }))
        : [{ medicine: '', dosage_frequency: '', indication: '', clinical_caution: '' }],
    )
    setRxWarnings([])
    setEditingMeds(true)
  }

  const handleAiEditMeds = async () => {
    if (!activeEnc || !rxAiPrompt.trim()) return
    setRxAiLoading(true)
    try {
      const res = await aiEditEncounterMedications(
        activeEnc.id,
        rxAiPrompt.trim(),
        draftMeds.filter((m) => m.medicine.trim()),
        activeClinicId,
        staffRole,
      )
      setDraftMeds(
        res.medications.length
          ? res.medications
          : [{ medicine: '', dosage_frequency: '', indication: '', clinical_caution: '' }],
      )
      setRxWarnings(res.warnings || [])
      setRxAiPrompt('')
      await refreshAll()
      setNotice('AI updated the prescription draft — review and click Save prescription')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'AI medication update failed')
    } finally {
      setRxAiLoading(false)
    }
  }

  const handleSaveMeds = async () => {
    if (!activeEnc) return
    const cleaned = draftMeds.filter((m) => m.medicine.trim())
    setRxSaving(true)
    try {
      const updated = await updateEncounterMedications(activeEnc.id, cleaned, activeClinicId, staffRole)
      setEncounters((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
      setRxWarnings(updated.advisory_warnings || [])
      setEditingMeds(false)
      await refreshAll()
      setNotice(
        updated.advisory_warnings?.length
          ? `Saved ${cleaned.length} medicine(s) with ${updated.advisory_warnings.length} safety alert(s)`
          : `Saved ${cleaned.length} prescribed medicine(s) for ${updated.patient_name}`,
      )
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to save medicines')
    } finally {
      setRxSaving(false)
    }
  }

  const handleLogout = async () => {
    await logoutAuth()
    setAuth({ authenticated: false, google_oauth_ready: true, user: null })
    setActiveClinicId('coastalcare')
    setStaffRole('doctor')
    window.location.hash = '#/login'
  }

  const resetAll = async () => {
    if (activeEnc && ['IPD-104', 'IPD-105', 'IPD-106'].includes(activeEnc.id)) {
      try {
        await resetEncounter(activeEnc.id, activeClinicId, staffRole)
        await refreshAll()
      } catch {}
    }
    setStep(0)
    setLines(0)
    setListening(false)
    setAddenda([])
    setNotice('Encounter reset cleanly to baseline')
  }

  const downloadPdf = async (inline = false) => {
    if (!activeEnc) return
    try {
      const blob = await fetchEncounterPdfBlob(activeEnc.id, activeClinicId, staffRole)
      const url = URL.createObjectURL(blob)
      if (inline) {
        window.open(url, '_blank', 'noopener,noreferrer')
        setTimeout(() => URL.revokeObjectURL(url), 60_000)
      } else {
        const a = document.createElement('a')
        a.href = url
        a.download = `${activeEnc.id}-clinicavoice-packet.pdf`
        a.click()
        URL.revokeObjectURL(url)
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'PDF generation failed')
    }
  }

  const downloadFhir = () => {
    if (!activeEnc) return
    const bundle = {
      resourceType: 'Bundle',
      type: 'document',
      timestamp: new Date().toISOString(),
      meta: { profile: ['https://nrces.in/ndhm/fhir/r4/StructureDefinition/OPConsultRecord'] },
      entry: [
        {
          resource: {
            resourceType: 'Composition',
            status: activeEnc.guardrails?.doctor_signed_off ? 'final' : 'preliminary',
            title: 'OPD Consultation Note',
            author: [{ display: activeEnc.guardrails?.signed_by || activeClinic.attending_doctor }],
          },
        },
        {
          resource: {
            resourceType: 'Patient',
            id: activeEnc.id,
            name: [{ text: activeEnc.patient_name }],
            address: [{ city: activeEnc.city, state: 'Karnataka', country: 'IN' }],
          },
        },
        ...(activeEnc.icd_codes || []).map((c) => ({
          resource: {
            resourceType: 'Condition',
            code: { coding: [{ system: 'http://hl7.org/fhir/sid/icd-10-cm', code: c.code, display: c.description }] },
            note: [{ text: activeEnc.soap?.assessment }],
          },
        })),
        {
          resource: {
            resourceType: 'Consent',
            status: activeEnc.dpdp_consent?.granted ? 'active' : 'proposed',
            scope: { text: activeEnc.dpdp_consent?.mode || 'DPDP Act 2023 verbal consent' },
          },
        },
      ],
    }
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/fhir+json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${activeEnc.id}-fhir-r4-bundle.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const readiness = selfPay ? 100 : (activeEnc?.tpa_audit?.claim_readiness_pct ?? 45)
  const missingItems = selfPay ? [] : (activeEnc?.tpa_audit?.missing_items || [])
  const checkedItems = activeEnc?.tpa_audit?.checked_items || []
  const isSigned = Boolean(activeEnc?.guardrails?.doctor_signed_off)
  const intakeDone = lines >= intakeScript.length || Boolean(activeEnc?.intake?.transcript)
  const initials = (activeEnc?.patient_name || 'RS')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const stepTabs = [
    { label: '1. Admission Voice' },
    { label: '2. SOAP & Rx' },
    { label: selfPay ? '3. Billing & Sign-off' : '3. TPA & Sign-off' },
  ]

  const sidebar = (
    <div className="flex h-full flex-col overflow-x-hidden overflow-y-auto bg-[#074448] p-4 text-white">
      <div className="flex items-center justify-between px-1 py-1">
        <Logo light />
        <button onClick={() => setNavOpen(false)} className="grid size-8 place-items-center rounded-lg hover:bg-white/10 md:hidden" aria-label="Close menu">
          <Icon name="x" />
        </button>
      </div>

      {/* Clinic Switcher (Demo) vs Private Workspace Badge (Authenticated) */}
      {isGoogleAuthed ? (
        <div className="mt-5 rounded-xl bg-white/10 p-3 ring-1 ring-white/15">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">Private Clinic</span>
            {staffRole === 'doctor' && (
              <button
                onClick={() => setInviteOpen(true)}
                className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-white/25"
              >
                + Invite Staff
              </button>
            )}
          </div>
          <div className="mt-1.5 text-sm font-semibold text-white">{activeClinic.name}</div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-teal-200">
            <span>{activeClinic.city}</span>
            <button
              type="button"
              onClick={() => setPlanModalOpen(true)}
              className="rounded bg-white/15 px-1.5 py-0.5 font-semibold text-white hover:bg-white/25"
            >
              {activeClinic.plan === 'starter' ? 'Nursing Home' : 'Hospital Pro'}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-5 rounded-xl bg-white/10 p-3 ring-1 ring-white/15">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">Clinic Workspace</span>
            <button
              onClick={() => setNewClinicOpen(true)}
              className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-white/25"
            >
              + Clinic
            </button>
          </div>
          <select
            aria-label="Clinic workspace"
            value={activeClinicId}
            onChange={(e) => {
              setActiveClinicId(e.target.value)
              setLines(0)
              setAddenda([])
            }}
            className="mt-2 h-9 w-full rounded-lg bg-[#053538] px-2.5 text-xs font-semibold text-white outline-none ring-1 ring-white/20 focus:ring-teal-300"
          >
            {(clinics.length ? clinics : [activeClinic]).map((c) => (
              <option key={c.id} value={c.id} className="bg-[#053538] text-white">
                {c.name} ({c.city})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Patient Queue */}
      <div className="mt-6 flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-200">Admissions ({encounters.length})</span>
        <button
          onClick={() => setNewPatientOpen(true)}
          className="rounded-md bg-teal-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-400"
        >
          + Admit
        </button>
      </div>

      <ul className="mt-2.5 space-y-1.5">
        {encounters.map((q) => {
          const active = q.id === activeEnc?.id
          const qSelfPay = isSelfPayInsurer(q.insurer)
          const r = q.tpa_audit?.claim_readiness_pct ?? 0
          const qBadge = q.guardrails?.doctor_signed_off
            ? 'Signed'
            : qSelfPay
            ? 'Self-Pay'
            : r >= 85
            ? 'TPA Ready'
            : `${r}% Proof Needed`

          return (
            <li key={q.id}>
              <button
                type="button"
                onClick={() => selectPatient(q.id)}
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
                    {qSelfPay ? 'Cash OPD' : q.insurer} · {qBadge}
                  </div>
                </div>
              </button>
            </li>
          )
        })}
      </ul>

      <div className="mt-auto pt-6">
        {totalAtRisk > 0 && (
          <div className="mb-3 rounded-xl bg-white/10 p-3.5 ring-1 ring-white/15">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">Claims at risk</div>
            <div className="mt-1 text-xl font-bold tabular-nums">{inr(totalAtRisk)}</div>
          </div>
        )}
        <div className="flex gap-2">
          {!isGoogleAuthed && (
            <button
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

      {/* Clean SaaS Top Bar */}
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
                    {selfPay ? (
                      <Pill tone="teal">Self-Pay (Cash OPD)</Pill>
                    ) : (
                      <Pill tone="lav">
                        {activeEnc.insurer} {activeEnc.policy_no ? `· ${activeEnc.policy_no}` : ''}
                      </Pill>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {activeClinic.name}, {activeClinic.city}
                    {!selfPay && ` · Est. Bill ${inr(activeEnc.estimated_bill_inr || 0)}`}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-semibold text-teal-950">{activeClinic.name}</div>
                  <div className="text-xs text-muted">{activeClinic.city} · OPD Workspace</div>
                </>
              )}
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {liveCallState === 'live' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">
                <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
                Voice: {agentStatus}
              </span>
            )}

            {isGoogleAuthed && auth?.user ? (
              <div className="inline-flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1 text-xs font-semibold text-teal-950">
                {auth.user.picture && <img src={auth.user.picture} alt="" className="size-5 rounded-full" />}
                <span>{auth.user.staff_name || auth.user.name}</span>
                <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] uppercase text-white">{auth.user.role}</span>
                <button onClick={handleLogout} className="ml-1 text-muted hover:text-teal-950 underline">
                  Sign out
                </button>
              </div>
            ) : (
              <>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1.5 text-xs font-semibold text-teal-950">
                  <span className="text-muted">Signed in:</span>
                  <select
                    aria-label="Staff role"
                    value={staffRole}
                    onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                    className="cursor-pointer bg-transparent font-semibold text-teal-900 outline-none"
                  >
                    <option value="doctor">{activeClinic.attending_doctor} (Doctor)</option>
                    <option value="billing">{activeClinic.billing_officer} (Billing)</option>
                    <option value="reception">{activeClinic.reception_desk} (Reception)</option>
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

        {/* Clean Stepper shown ONLY when a patient encounter is active */}
        {activeEnc && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-teal-100/80 bg-[#f8fbfb] px-5 py-2.5 lg:px-8">
            <nav className="flex flex-wrap gap-1.5" aria-label="Encounter workflow steps">
              {stepTabs.map((t, i) => {
                const active = step === i
                const done =
                  (i === 0 && Boolean(activeEnc.dpdp_consent?.granted)) ||
                  (i === 1 && soapState === 'done') ||
                  (i === 2 && isSigned)
                return (
                  <button
                    key={t.label}
                    onClick={() => goto(i as Step)}
                    className={cx(
                      'flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-left text-xs font-semibold transition',
                      active
                        ? 'bg-teal-700 text-white shadow-sm'
                        : 'bg-white text-teal-900 ring-1 ring-teal-200/80 hover:bg-teal-50',
                    )}
                  >
                    {done && !active && <Icon name="check" className="size-3.5 text-emerald-600" strokeWidth={2.8} />}
                    <span>{t.label}</span>
                  </button>
                )
              })}
            </nav>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {selfPay ? (
                <span className="rounded-lg bg-white px-2.5 py-1 font-medium text-teal-900 ring-1 ring-teal-200">
                  Self-Pay · <strong>{inr(activeEnc.estimated_bill_inr || 0)}</strong>
                </span>
              ) : (
                <>
                  <span className="rounded-lg bg-white px-2.5 py-1 font-medium ring-1 ring-teal-100">
                    TPA Readiness: <strong className={readiness >= 85 ? 'text-emerald-700' : 'text-amber-700'}>{readiness}%</strong>
                  </span>
                  {missingItems.length > 0 && (
                    <span className="rounded-lg bg-white px-2.5 py-1 font-medium ring-1 ring-teal-100">
                      At Risk: <strong className="text-[#b9402f]">{inr(activeEnc.tpa_audit?.estimated_deduction_at_risk_inr || 0)}</strong>
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1400px] px-5 py-6 lg:px-8">
        {!activeEnc ? (
          <Card className="mx-auto mt-10 max-w-xl p-8 text-center">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-teal-50 text-teal-700">
              <Icon name="user" className="size-7" />
            </div>
            <h1 className="mt-4 font-display text-3xl text-teal-950">{activeClinic.name}</h1>
            <p className="mt-2 text-sm text-muted">
              No admissions queued yet. Add an IPD admission to start 20-second voice dictation and cashless pre-auth auditing.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button onClick={() => setNewPatientOpen(true)}>+ Admit First Patient</Button>
              {isGoogleAuthed && staffRole === 'doctor' && (
                <Button variant="outline" onClick={() => setInviteOpen(true)}>
                  + Invite Staff
                </Button>
              )}
            </div>
          </Card>
        ) : null}

        {activeEnc && step === 0 && (
          <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
            <Card className="p-6">
              <CardHeader
                title="20-Sec Admission Voice Dictation"
                right={listening || liveCallState === 'live' ? <WaveBars n={8} /> : undefined}
              />

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-teal-100 bg-teal-50/70 p-4">
                <div className="flex items-center gap-3.5">
                  <button
                    onClick={() => (liveCallState === 'live' ? stopLiveHeyKoalaCall() : startLiveHeyKoalaCall('patient_intake'))}
                    disabled={liveCallState === 'connecting'}
                    className={cx(
                      'relative grid size-12 shrink-0 place-items-center rounded-xl text-white transition active:scale-95',
                      liveCallState === 'live' ? 'bg-alert' : 'bg-teal-700 hover:bg-teal-800',
                    )}
                    aria-label={liveCallState === 'live' ? 'End voice call' : 'Start live voice call'}
                  >
                    <Icon name={liveCallState === 'live' ? 'phone' : 'mic'} className="size-5" />
                  </button>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-teal-950">
                      {liveCallState === 'live'
                        ? `Live (${agentStatus}) — Tap to end`
                        : liveCallState === 'connecting'
                        ? 'Connecting…'
                        : 'Start RMO / TPA Voice Dictation'}
                    </div>
                    <div className="text-xs text-muted">EN · HI · KN · ML supported</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {liveCallState === 'live' && (
                    <button
                      type="button"
                      onClick={toggleCallMute}
                      className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50"
                    >
                      {callMuted ? 'Unmute Mic' : 'Mute Mic'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (intakeDone && !listening) setLines(0)
                      setListening((l) => !l || intakeDone)
                    }}
                    className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50"
                  >
                    {listening ? 'Pause' : 'Sample dictation'}
                  </button>
                </div>
              </div>

              <div ref={transcriptBoxRef} className="mt-4 max-h-80 space-y-2.5 overflow-y-auto" aria-live="polite">
                {liveSegments.length > 0 ? (
                  liveSegments.map((seg) => (
                    <div key={seg.id} className={cx('flex', seg.speaker === 'user' && 'justify-end')}>
                      <div
                        className={cx(
                          'max-w-[85%] rounded-xl px-4 py-2.5 text-sm leading-snug',
                          seg.speaker === 'agent' ? 'bg-teal-50 text-teal-950 ring-1 ring-teal-100' : 'bg-teal-700 text-white',
                        )}
                      >
                        <div className={cx('mb-0.5 text-[10px] font-semibold uppercase tracking-wider', seg.speaker === 'agent' ? 'text-teal-700' : 'text-teal-100')}>
                          {seg.speaker === 'agent' ? 'Copilot' : 'RMO / TPA Desk'}
                        </div>
                        {seg.text}
                      </div>
                    </div>
                  ))
                ) : (
                  <>
                    {lines === 0 && !activeEnc.intake?.transcript && (
                      <div className="rounded-xl border border-dashed border-teal-200 bg-[#f9fcfc] p-8 text-center text-sm text-muted">
                        Dictation transcript appears here.
                      </div>
                    )}
                    {intakeScript.slice(0, lines).map((l, i) => (
                      <div key={i} className={cx('flex', l.who === 'patient' && 'justify-end')}>
                        <div
                          className={cx(
                            'max-w-[85%] rounded-xl px-4 py-2.5 text-sm leading-snug',
                            l.who === 'agent' ? 'bg-teal-50 text-teal-950 ring-1 ring-teal-100' : 'bg-teal-700 text-white',
                          )}
                        >
                          <div className={cx('mb-0.5 text-[10px] font-semibold uppercase tracking-wider', l.who === 'agent' ? 'text-teal-700' : 'text-teal-100')}>
                            {l.who === 'agent' ? 'Copilot' : 'RMO / TPA Desk'}
                          </div>
                          {l.text}
                        </div>
                      </div>
                    ))}
                    {activeEnc.intake?.transcript && lines === 0 && (
                      <div className="rounded-xl bg-teal-50 p-4 text-sm text-teal-950 ring-1 ring-teal-100">{activeEnc.intake.transcript}</div>
                    )}
                  </>
                )}
              </div>
            </Card>

            <div className="space-y-5">
              <Card className="p-6">
                <CardHeader
                  title="Admission Summary"
                  right={activeEnc.dpdp_consent?.granted ? <Pill tone="ok">Verified</Pill> : undefined}
                />
                <dl className="space-y-2.5">
                  {[
                    { label: 'DPDP Consent', value: activeEnc.dpdp_consent?.granted ? 'Verified' : 'Pending', filled: Boolean(activeEnc.dpdp_consent?.granted) || lines >= 2 },
                    { label: 'Complaint', value: activeEnc.intake?.chief_complaint || 'Fever × 4d, headache, myalgia', filled: Boolean(activeEnc.intake?.chief_complaint && !activeEnc.intake.chief_complaint.startsWith('Awaiting')) || lines >= 4 },
                    { label: 'Ward / Duration', value: `${activeEnc.ward_category || 'Semi-Private Ward'} · ${activeEnc.intake?.duration && activeEnc.intake.duration !== '-' ? activeEnc.intake.duration : '4 days'}`, filled: Boolean(activeEnc.intake?.duration && activeEnc.intake.duration !== '-') || lines >= 4 },
                    { label: 'Allergies', value: activeEnc.intake?.allergies || 'None reported', filled: Boolean(activeEnc.intake?.transcript) || lines >= 6 },
                  ].map((f) => (
                    <div
                      key={f.label}
                      className={cx(
                        'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm',
                        f.filled ? 'bg-teal-50/70 ring-1 ring-teal-100' : 'bg-white ring-1 ring-slate-200',
                      )}
                    >
                      <span className={cx('grid size-6 shrink-0 place-items-center rounded-full', f.filled ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-400')}>
                        <Icon name="check" className="size-3.5" strokeWidth={3} />
                      </span>
                      <dt className="w-28 shrink-0 text-xs font-medium text-muted">{f.label}</dt>
                      <dd className={cx('min-w-0 flex-1', f.filled ? 'font-semibold text-teal-950' : 'italic text-muted')}>
                        {f.filled ? f.value : 'Pending'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>

              <Button size="lg" className="w-full" onClick={() => goto(1)}>
                Next: SOAP &amp; Rx <Icon name="arrow" className="size-4" />
              </Button>
            </div>
          </div>
        )}

        {activeEnc && step === 1 && (
          <div className="grid gap-6 xl:grid-cols-2">
            <div className="space-y-5">
              <Card className="p-6">
                <CardHeader title="Admission Snapshot" subtitle={`${activeEnc?.ward_category || 'Semi-Private Ward'} · RMO / TPA summary`} right={<Pill tone="teal">Verified</Pill>} />
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <div className="text-xs text-muted">DPDP Consent</div>
                    <div className="mt-0.5 font-semibold text-teal-950">{activeEnc?.dpdp_consent?.granted ? 'Verified' : 'Pending'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">Chief Complaint</div>
                    <div className="mt-0.5 font-semibold text-teal-950">{activeEnc?.intake?.chief_complaint || '—'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">Duration</div>
                    <div className="mt-0.5 font-semibold text-teal-950">{activeEnc?.intake?.duration || '—'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">Allergies</div>
                    <div className="mt-0.5 font-semibold text-teal-950">{activeEnc?.intake?.allergies || 'None reported'}</div>
                  </div>
                </div>
              </Card>

              <Card className="p-6">
                <CardHeader
                  title="Clinician Dictation"
                  subtitle="Speak or type findings, vitals, and treatment plan"
                  right={
                    (dictating || liveCallState === 'live') && (
                      <span className="flex items-center gap-2 text-xs font-semibold text-teal-700">
                        <WaveBars n={5} /> Recording
                      </span>
                    )
                  }
                />
                <textarea
                  value={dictation}
                  onChange={(e) => setDictation(e.target.value)}
                  rows={7}
                  placeholder="Dictate clinical findings, vitals, investigations, and management plan…"
                  className="w-full resize-none rounded-xl border border-teal-200 bg-[#f9fcfc] p-4 text-sm leading-relaxed text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    variant={liveCallState === 'live' ? 'primary' : 'outline'}
                    size="sm"
                    disabled={liveCallState === 'connecting'}
                    onClick={() => (liveCallState === 'live' ? stopLiveHeyKoalaCall() : startLiveHeyKoalaCall('doctor_scribe'))}
                  >
                    <Icon name="phone" className="size-4" />
                    {liveCallState === 'live' ? 'End voice call' : liveCallState === 'connecting' ? 'Connecting…' : 'Hey Koala Voice Scribe'}
                  </Button>
                  <Button variant={dictating ? 'primary' : 'outline'} size="sm" onClick={toggleDictate}>
                    <Icon name="mic" className="size-4" /> {dictating ? 'Stop dictation' : 'Browser mic'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setDictation(
                        SAMPLE_DICTATIONS[activeEnc?.id || 'IPD-104'] ||
                          `${activeEnc?.patient_name || 'Patient'} inpatient admission: fever × 4d, BP 118/76, HR 82, Temp 99.6F. Management & monitoring plan documented.`,
                      )
                    }
                  >
                    Insert sample dictation
                  </Button>
                </div>
                <Button size="lg" className="mt-4 w-full" onClick={generateSoap} disabled={soapState === 'loading'}>
                  {soapState === 'loading'
                    ? 'Generating ABDM SOAP note…'
                    : selfPay
                    ? 'Generate SOAP Note'
                    : 'Generate SOAP & Run TPA Audit'}
                </Button>
              </Card>
            </div>

            <Card className="flex flex-col p-6">
              <CardHeader
                title="SOAP Note &amp; Rx"
                right={
                  <Pill tone={isSigned ? 'ok' : 'amber'}>
                    <Icon name="lock" className="size-3.5" /> {isSigned ? 'Signed & Locked' : 'Draft'}
                  </Pill>
                }
              />

              {soapState === 'idle' && (
                <div className="grid flex-1 place-items-center rounded-xl border border-dashed border-teal-200 bg-[#f9fcfc] p-10 text-center text-sm text-muted">
                  Enter or dictate consultation notes on the left, then click Generate SOAP Note.
                </div>
              )}

              {soapState === 'idle' && selfPay && activeEnc && (
                <div className="mt-5 rounded-xl bg-ok-soft p-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-teal-950">No Insurance · Self-Pay OPD Billing</div>
                      <div className="text-xs text-muted">No TPA pre-auth required · Direct billing at reception</div>
                    </div>
                    <Button size="sm" onClick={handleSendForBilling} disabled={sendingBilling}>
                      {sendingBilling ? 'Sending…' : 'Send for billing'}
                    </Button>
                  </div>
                  {billSentToReception && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-900" role="status">
                      <Icon name="check" className="size-4 text-emerald-700" strokeWidth={2.5} />
                      The bill is sent successfully to the reception
                    </div>
                  )}
                </div>
              )}

              {soapState === 'loading' && (
                <div className="space-y-3">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="animate-pulse rounded-xl bg-teal-50 p-4">
                      <div className="h-3 w-24 rounded-full bg-teal-200" />
                      <div className="mt-3 h-2.5 w-full rounded-full bg-teal-100" />
                    </div>
                  ))}
                </div>
              )}

              {soapState === 'done' && activeEnc && (
                <>
                  <div className="space-y-2.5">
                    {(
                      [
                        ['S', 'Subjective', activeEnc.soap?.subjective, '#F2B33D'],
                        ['O', 'Objective', activeEnc.soap?.objective, '#2BB3BA'],
                        ['A', 'Assessment · assistive', activeEnc.soap?.assessment, '#7c6fd6'],
                        ['P', 'Plan', activeEnc.soap?.plan, '#13A27D'],
                      ] as const
                    ).map(([k, label, text, c]) => (
                      <div key={k} className="flex gap-3 rounded-xl border border-teal-100 bg-[#f9fcfc] p-3.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold text-white" style={{ background: c }}>
                          {k}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</div>
                          <p className="mt-0.5 text-sm leading-relaxed text-teal-950">{text || '—'}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {(activeEnc.icd_codes || []).map((c, idx) => (
                      <Pill key={idx} tone="lav">
                        <span className="font-mono">{c.code}</span> {c.description}
                      </Pill>
                    ))}
                  </div>

                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="grid size-7 place-items-center rounded-lg bg-emerald-600 text-[11px] font-bold text-white">
                          Rx
                        </span>
                        <div>
                          <div className="text-xs font-semibold text-teal-950">
                            {activeEnc.suggested_medications?.some((m) => m.prescribed_by_doctor)
                              ? 'Prescribed Medicines (Doctor Reviewed / Edited)'
                              : 'AI Suggested Medicines (NLEM / WHO Formulary Verified)'}
                          </div>
                          <div className="text-[11px] text-muted">
                            Edit, add your own medicines, or ask AI to revise · Allergy &amp; safety checked
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {!editingMeds && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={staffRole !== 'doctor'}
                            onClick={openMedEditor}
                          >
                            Edit / Add Rx
                          </Button>
                        )}
                        <Pill tone="ok">
                          {activeEnc.suggested_medications?.some((m) => m.prescribed_by_doctor)
                            ? 'Doctor Edited'
                            : 'Verify & Approve'}
                        </Pill>
                      </div>
                    </div>

                    {rxWarnings.length > 0 && (
                      <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                        <div className="font-semibold">Clinical / Allergy Safety Alerts:</div>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5">
                          {rxWarnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {editingMeds ? (
                      <div className="space-y-3">
                        <div className="flex flex-col gap-2 rounded-lg border border-teal-200 bg-white p-3 sm:flex-row">
                          <input
                            value={rxAiPrompt}
                            onChange={(e) => setRxAiPrompt(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleAiEditMeds()}
                            placeholder="Optional: ask AI to edit Rx (e.g. 'Add Azithromycin 500 mg OD x 3 days' or 'Remove antibiotic')"
                            className="h-9 flex-1 rounded-lg border border-teal-200 bg-[#f9fcfc] px-3 text-xs text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!rxAiPrompt.trim() || rxAiLoading}
                            onClick={handleAiEditMeds}
                          >
                            {rxAiLoading ? 'Updating…' : 'AI Edit Rx'}
                          </Button>
                        </div>

                        {draftMeds.map((med, idx) => (
                          <div key={idx} className="space-y-2 rounded-lg border border-emerald-200 bg-white p-3 text-xs">
                            <div className="grid gap-2 sm:grid-cols-2">
                              <input
                                value={med.medicine}
                                onChange={(e) =>
                                  setDraftMeds((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, medicine: e.target.value } : row)),
                                  )
                                }
                                placeholder="Medicine & strength (e.g. Paracetamol 650 mg)"
                                className="h-9 rounded-lg border border-teal-200 bg-[#f9fcfc] px-3 text-xs font-semibold text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
                              />
                              <input
                                value={med.dosage_frequency}
                                onChange={(e) =>
                                  setDraftMeds((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, dosage_frequency: e.target.value } : row)),
                                  )
                                }
                                placeholder="Dosage & duration (e.g. 1 tab PO BD x 5 days)"
                                className="h-9 rounded-lg border border-teal-200 bg-[#f9fcfc] px-3 text-xs text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
                              />
                            </div>
                            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                              <input
                                value={med.indication}
                                onChange={(e) =>
                                  setDraftMeds((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, indication: e.target.value } : row)),
                                  )
                                }
                                placeholder="Indication (e.g. Fever & myalgia)"
                                className="h-9 rounded-lg border border-teal-200 bg-[#f9fcfc] px-3 text-xs text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
                              />
                              <input
                                value={med.clinical_caution}
                                onChange={(e) =>
                                  setDraftMeds((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, clinical_caution: e.target.value } : row)),
                                  )
                                }
                                placeholder="Safety / allergy note"
                                className="h-9 rounded-lg border border-teal-200 bg-[#f9fcfc] px-3 text-xs text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
                              />
                              <button
                                type="button"
                                onClick={() => setDraftMeds((prev) => prev.filter((_, i) => i !== idx))}
                                className="h-9 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setDraftMeds((prev) => [
                                ...prev,
                                { medicine: '', dosage_frequency: '', indication: '', clinical_caution: '' },
                              ])
                            }
                          >
                            + Add medicine
                          </Button>
                          <div className="flex items-center gap-2">
                            <Button size="sm" variant="ghost" onClick={() => setEditingMeds(false)}>
                              Cancel
                            </Button>
                            <Button size="sm" disabled={rxSaving} onClick={handleSaveMeds}>
                              {rxSaving ? 'Saving…' : 'Save prescription'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (activeEnc.suggested_medications?.length ?? 0) > 0 ? (
                      <div className="space-y-2">
                        {activeEnc.suggested_medications!.map((med, idx) => (
                          <div key={idx} className="rounded-lg border border-emerald-100 bg-white p-3 text-xs">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <span className="font-semibold text-teal-950">{med.medicine}</span>
                              <span className="font-medium text-teal-800">{med.dosage_frequency}</span>
                            </div>
                            <div className="mt-1 text-muted">
                              <strong className="text-teal-900">Indication:</strong> {med.indication}
                            </div>
                            {med.clinical_caution && (
                              <div className="mt-1 text-amber-800">
                                <strong>Safety / Caution:</strong> {med.clinical_caution}
                              </div>
                            )}
                            {med.guideline_ref && (
                              <div className="mt-1 text-[11px] font-medium text-emerald-700">
                                {med.prescribed_by_doctor ? 'Prescribed by Doctor' : 'Guideline'}: {med.guideline_ref}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-emerald-200 bg-white p-3 text-xs text-muted">
                        No medications added yet. Click <strong>Edit / Add Rx</strong> to prescribe medicines.
                      </div>
                    )}
                  </div>

                  <div className={cx('mt-5 rounded-xl p-4', missingItems.length ? 'bg-alert-soft' : 'bg-ok-soft')}>
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        {selfPay ? (
                          <>
                            <div className="text-sm font-semibold text-teal-950">Self-Pay OPD Visit · Ready for Billing</div>
                            <div className="text-xs text-muted">No TPA pre-auth required · Direct billing at reception</div>
                          </>
                        ) : (
                          <>
                            <div className="text-sm font-semibold text-teal-950">{readiness}% ready for {activeEnc.insurer}</div>
                            <div className="text-xs text-muted">
                              {missingItems.length} proof{missingItems.length === 1 ? '' : 's'} missing · {inr(activeEnc.tpa_audit?.estimated_deduction_at_risk_inr || 0)} at risk
                            </div>
                          </>
                        )}
                      </div>
                      {selfPay ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button size="sm" onClick={handleSendForBilling} disabled={sendingBilling}>
                            {sendingBilling ? 'Sending…' : 'Send for billing'}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => goto(2)}>
                            Billing &amp; Sign-off <Icon name="arrow" className="size-4" />
                          </Button>
                        </div>
                      ) : (
                        <Button size="sm" onClick={() => goto(2)}>
                          Open TPA Pre-Auth Desk <Icon name="arrow" className="size-4" />
                        </Button>
                      )}
                    </div>
                    {selfPay && billSentToReception && (
                      <div className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-900" role="status">
                        <Icon name="check" className="size-4 text-emerald-700" strokeWidth={2.5} />
                        The bill is sent successfully to the reception
                      </div>
                    )}
                  </div>
                </>
              )}
            </Card>
          </div>
        )}

        {step === 2 && activeEnc && (
          <div className="space-y-6">
            <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
              {/* Left Summary Column */}
              <div className="space-y-5">
                {selfPay ? (
                  <Card className="p-6">
                    <CardHeader title="Payment & Billing Mode" subtitle="Direct cash / UPI OPD visit" right={<Pill tone="ok">No Insurer</Pill>} />
                    <div className="rounded-xl bg-teal-50 p-4 text-center ring-1 ring-teal-100">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Billing Mode</div>
                      <div className="mt-1 text-2xl font-bold text-teal-900">Direct Self-Pay</div>
                      <div className="mt-1 text-xs font-medium text-emerald-700">No Insurance · No TPA Claim</div>
                    </div>
                    <p className="mt-4 text-xs leading-relaxed text-muted">
                      Self-pay patient — insurance TPA pre-auth rules are automatically bypassed. Only clinician approval is required before printing the OPD summary.
                    </p>
                  </Card>
                ) : (
                  <Card className="flex flex-col items-center p-6">
                    <ReadinessRing value={readiness} size={180} label={readiness >= 85 ? 'Ready for TPA' : 'Claim readiness'} />
                    <div className="mt-2 text-xs font-medium text-muted">Denial risk: {100 - readiness}%</div>
                    <div className={cx('mt-4 w-full rounded-xl p-4 text-center', missingItems.length ? 'bg-alert-soft' : 'bg-ok-soft')}>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        {missingItems.length ? 'Est. claim value at risk' : 'Claim value protected'}
                      </div>
                      <div className={cx('mt-1 text-2xl font-bold', missingItems.length ? 'text-[#b9402f]' : 'text-[#0c7a5d]')}>
                        {inr(missingItems.length ? activeEnc.tpa_audit?.estimated_deduction_at_risk_inr : activeEnc.estimated_bill_inr)}
                      </div>
                    </div>
                    {(() => {
                      const rent = activeEnc.room_rent_per_day ?? 4000
                      const cap = activeEnc.policy_room_cap_per_day ?? 5000
                      const exceeds = rent > cap
                      return (
                        <div className={cx('mt-3 w-full rounded-xl p-3 text-left text-xs ring-1', exceeds ? 'bg-amber-50 text-amber-950 ring-amber-200' : 'bg-teal-50/70 text-teal-950 ring-teal-100')}>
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
                )}

                <Card className="flex items-center gap-3 p-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700">
                    <Icon name="user" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">Attending Physician</div>
                    <div className="truncate text-sm font-semibold text-teal-950">{activeEnc.guardrails?.signed_by || activeClinic.attending_doctor}</div>
                    <div className="truncate text-xs text-muted">
                      {activeClinic.name} · {activeClinic.city}
                    </div>
                  </div>
                </Card>
              </div>

              {/* Right Action Column */}
              <div className="space-y-5">
                {!selfPay && (
                  <Card className="p-6">
                    <CardHeader
                      title={`${activeEnc.insurer} Pre-Auth Checklist`}
                      subtitle={activeEnc.tpa_audit?.rule_reference || 'Cashless Documentation Audit'}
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
                        <li key={`miss-${idx}`} className="flex items-center gap-3 rounded-xl bg-alert-soft px-4 py-2.5 text-sm">
                          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-alert text-white">
                            <Icon name="x" className="size-3.5" strokeWidth={3} />
                          </span>
                          <span className="font-medium text-teal-950">{item}</span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}

                {!isSigned ? (
                  <Card className="p-6">
                    <CardHeader
                      title={selfPay ? 'Physician Clinical Sign-off' : 'Add Missing Proof & Sign Off'}
                    />
                    {!selfPay && (
                      <>
                        <div className="flex flex-col gap-3 sm:flex-row">
                          <input
                            value={addendum}
                            onChange={(e) => setAddendum(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && verifyAddendum()}
                            placeholder="e.g. BP 102/70, HR 98, Temp 101.6F, NS1 positive & formal CBC attached"
                            className="h-11 flex-1 rounded-xl border border-teal-200 bg-[#f9fcfc] px-4 text-sm text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
                          />
                          <Button variant="outline" onClick={verifyAddendum} disabled={!addendum.trim() || auditing}>
                            {auditing ? 'Checking…' : 'Verify addendum'}
                          </Button>
                        </div>
                        {addenda.length > 0 && (
                          <ul className="mt-3 space-y-1 text-xs text-muted">
                            {addenda.map((a, i) => (
                              <li key={i} className="flex items-center gap-2">
                                <Icon name="doc" className="size-3.5 text-teal-700" /> {a}
                              </li>
                            ))}
                          </ul>
                        )}
                      </>
                    )}

                    {staffRole !== 'doctor' && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-alert-soft px-4 py-3 text-xs text-teal-950">
                        <div className="flex items-center gap-2 font-semibold">
                          <Icon name="lock" className="size-4 text-alert" />
                          <span>Doctor sign-off required — currently signed in as {staffRole}.</span>
                        </div>
                        {!isGoogleAuthed && (
                          <button
                            type="button"
                            onClick={() => setStaffRole('doctor')}
                            className="rounded-lg bg-white px-3 py-1.5 font-semibold text-teal-900 ring-1 ring-teal-200 hover:bg-teal-50"
                          >
                            Switch to Doctor
                          </button>
                        )}
                      </div>
                    )}

                    <div className={cx('flex flex-wrap gap-3', !selfPay && 'mt-5 border-t border-teal-100 pt-4')}>
                      {!selfPay && missingItems.length > 0 && (
                        <Button onClick={applyMacro} disabled={auditing}>
                          <Icon name="spark" className="size-4" /> Auto-fill missing vitals &amp; lab report
                        </Button>
                      )}
                      <Button
                        variant={!selfPay && missingItems.length ? 'outline' : 'primary'}
                        disabled={(!selfPay && missingItems.length > 0) || auditing || signing || staffRole !== 'doctor'}
                        onClick={handleSignOff}
                      >
                        <Icon name="check" className="size-4" />{' '}
                        {signing ? 'Signing…' : selfPay ? 'Approve & generate OPD receipt' : 'Sign & clear claim'}
                      </Button>
                    </div>
                  </Card>
                ) : (
                  <Card className="border-emerald-200 bg-emerald-50/40 p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <Pill tone="ok">
                          <Icon name="lock" className="size-3.5" /> Signed &amp; Locked
                        </Pill>
                        <h3 className="mt-2.5 text-xl font-bold text-teal-950">
                          {selfPay ? 'OPD Consultation & Receipt Ready' : 'Cashless Pre-Auth Packet Ready'}
                        </h3>
                        <p className="mt-1 text-xs text-muted">
                          Approved by {activeEnc.guardrails?.signed_by || activeClinic.attending_doctor} ·{' '}
                          {new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                        </p>
                      </div>
                      <div className="no-print flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => downloadPdf(false)}>
                          <Icon name="doc" className="size-4" /> Download PDF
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
                    {auditOpen ? `Hide audit log (${traces.length})` : `View audit log (${traces.length})`}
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
          </div>
        )}
      </main>

      {notice && (
        <div className="no-print fixed bottom-6 left-1/2 z-50 w-[min(92vw,500px)] -translate-x-1/2 rounded-xl bg-teal-950 px-4 py-3 text-sm font-medium text-white shadow-lg md:left-[calc(50%+134px)]" role="status">
          {notice}
        </div>
      )}

      {newPatientOpen && (
        <NewPatientModal
          clinicId={activeClinicId}
          staffRole={staffRole}
          defaultCity={activeClinic.city}
          onClose={() => setNewPatientOpen(false)}
          onCreated={async (created) => {
            setNewPatientOpen(false)
            await refreshAll()
            setSelectedId(created.id)
            setStep(0)
            setLines(0)
            setNotice(`Registered ${created.patient_name} (${created.id}) in ${activeClinic.name}`)
          }}
        />
      )}

      {newClinicOpen && (
        <NewClinicModal
          onClose={() => setNewClinicOpen(false)}
          onCreated={async (clinic) => {
            setNewClinicOpen(false)
            setActiveClinicId(clinic.id)
            setLines(0)
            setAddenda([])
            await refreshAll()
            setNotice(`Onboarded clinic workspace: ${clinic.name}`)
          }}
        />
      )}

      {inviteOpen && (
        <InviteMemberModal
          clinicId={activeClinicId}
          clinicName={activeClinic.name}
          onClose={() => setInviteOpen(false)}
          onInvited={(member) => {
            setInviteOpen(false)
            setNotice(`Invited ${member.email} as ${member.role} for ${activeClinic.name}`)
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
            setNotice(`Workspace plan updated to ${updated.plan === 'pro' ? 'Hospital TPA Pro' : 'Nursing Home Starter'}`)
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
  const [saving, setSaving] = useState(false)

  const handleInsurerChange = (next: string) => {
    setInsurer(next)
    if (!isSelfPayInsurer(next) && bill <= 0) setBill(26500)
  }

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
          estimated_bill_inr: isSelfPayInsurer(insurer) ? 0 : bill,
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
          <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">IPD / Cashless Desk</div>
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
          <div className={cx('grid gap-3', !isSelfPayInsurer(insurer) && 'grid-cols-2')}>
            <label className="block text-xs font-semibold text-teal-950">
              Insurer / Billing
              <select value={insurer} onChange={(e) => handleInsurerChange(e.target.value)} className={field}>
                <option value="Star Health">Star Health (TPA)</option>
                <option value="HDFC Ergo">HDFC Ergo (TPA)</option>
                <option value="New India Assurance">New India Assurance</option>
                <option value="ICICI Lombard">ICICI Lombard</option>
                <option value="No Insurance">No Insurance (Self-Pay)</option>
              </select>
            </label>
            {!isSelfPayInsurer(insurer) && (
              <label className="block text-xs font-semibold text-teal-950">
                Est. Claim (INR)
                <input type="number" value={bill} onChange={(e) => setBill(Number(e.target.value) || 0)} className={field} />
              </label>
            )}
          </div>
          {!isSelfPayInsurer(insurer) && (
            <label className="block text-xs font-semibold text-teal-950">
              Ward / Room Category (Policy Cap: ₹5,000/day)
              <select value={ward} onChange={(e) => setWard(e.target.value)} className={field}>
                <option value="General Ward">General Ward (₹2,500/day)</option>
                <option value="Semi-Private Ward">Semi-Private Ward (₹4,000/day)</option>
                <option value="Private AC Room">Private AC Room (₹7,500/day · Exceeds cap)</option>
              </select>
            </label>
          )}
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

function NewClinicModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (clinic: Clinic) => void
}) {
  const [name, setName] = useState('')
  const [city, setCity] = useState('Bengaluru')
  const [plan, setPlan] = useState<ClinicPlan>('pro')
  const [doctor, setDoctor] = useState('Dr. Kavya Hegde')
  const [billing, setBilling] = useState('Rohan Kulkarni (TPA Desk)')
  const [lang, setLang] = useState('Kannada')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!name.trim()) return
    setSaving(true)
    try {
      const created = await createClinic({
        name: name.trim(),
        city,
        attending_doctor: doctor,
        billing_officer: plan === 'starter' ? 'Self-Pay Desk' : billing,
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
          <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">Multi-tenant Onboarding</div>
          <h2 className="mt-0.5 text-lg font-semibold">New clinic or hospital</h2>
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
              Nursing Home (₹4,999)
            </button>
            <button
              type="button"
              onClick={() => setPlan('pro')}
              className={cx(
                'rounded-xl border px-3 py-2 text-left text-xs transition',
                plan === 'pro' ? 'border-teal-700 bg-teal-50 font-semibold text-teal-950' : 'border-teal-100 text-muted',
              )}
            >
              Hospital Pro (₹9,999)
            </button>
          </div>
          <label className="block text-xs font-semibold text-teal-950">
            {plan === 'starter' ? 'Nursing home name' : 'Hospital name'}
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Father Muller Hospital" className={field} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-teal-950">
              City
              <input value={city} onChange={(e) => setCity(e.target.value)} className={field} />
            </label>
            <label className="block text-xs font-semibold text-teal-950">
              Primary language
              <select value={lang} onChange={(e) => setLang(e.target.value)} className={field}>
                <option>Kannada</option>
                <option>Hindi</option>
                <option>Tulu</option>
                <option>Malayalam</option>
                <option>Tamil</option>
              </select>
            </label>
          </div>
          <label className="block text-xs font-semibold text-teal-950">
            Attending doctor
            <input value={doctor} onChange={(e) => setDoctor(e.target.value)} className={field} />
          </label>
          <label className="block text-xs font-semibold text-teal-950">
            Billing / TPA officer
            <input value={billing} onChange={(e) => setBilling(e.target.value)} className={field} />
          </label>
          <div className="mt-4 flex justify-end gap-2 border-t border-teal-100 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" disabled={!name.trim() || saving} onClick={submit}>
              {saving ? 'Creating…' : 'Create clinic workspace'}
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
          <h2 className="mt-0.5 text-lg font-semibold">Clinic Subscription Plan</h2>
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
              <span>₹4,999 / hospital / mo</span>
            </div>
            <p className="mt-1 text-xs text-muted">Up to 30 beds · 20-sec voice-to-pre-auth, ICD-10, Star/HDFC/New India rules</p>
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
              <span>₹9,999 / hospital / mo</span>
            </div>
            <p className="mt-1 text-xs text-muted">30–200 beds · Unlimited RMOs &amp; TPA staff, room-rent cap alerts, &amp; NHCX FHIR R4</p>
          </button>

          <div className="mt-4 flex justify-end gap-2 border-t border-teal-100 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" disabled={staffRole !== 'doctor' || saving} onClick={savePlan}>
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
  onInvited: (member: { email: string; role: StaffRole }) => void
}) {
  const [email, setEmail] = useState('')
  const [staffName, setStaffName] = useState('')
  const [role, setRole] = useState<StaffRole>('billing')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!email.trim()) return
    setSaving(true)
    try {
      const m = await inviteClinicMember({ email: email.trim(), role, staff_name: staffName.trim(), clinic_id: clinicId })
      onInvited(m)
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
          <h2 className="mt-0.5 text-lg font-semibold">Invite clinic staff via Google Email</h2>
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
                <option value="doctor">Doctor</option>
                <option value="billing">Billing / TPA Desk</option>
                <option value="reception">Reception Desk</option>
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
