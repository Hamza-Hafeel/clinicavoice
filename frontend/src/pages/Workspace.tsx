import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { HeyKoalaCall, type CallStatus, type TranscriptSegment } from '@heykoalaai/client'
import { Button, Icon, Kicker, Logo, Pill, PlusMark, ReadinessRing, Rings, Seal, Swoosh, WaveBars, cx } from '../components/ui'
import { ClaimScene, KioskScene, ScribeScene } from '../components/scenes'
import { initialResolved, inr, intakeFields, intakeScript, proofs, type ProofId } from '../data/demo'
import { readInitialStep } from '../lib/hooks'
import {
  analyzeEncounter,
  createClinic,
  createEncounter,
  fetchClinics,
  fetchEncounters,
  fetchHealth,
  resetEncounter,
  resolveEncounterGap,
  signOffEncounter,
  startVoiceSession,
  type Clinic,
  type Encounter,
  type HealthState,
  type StaffRole,
  type TraceEvent,
} from '../lib/api'

type Step = 0 | 1 | 2

const steps = [
  { label: 'Patient intake', who: 'Waiting room kiosk', icon: 'mic' },
  { label: 'Doctor scribe', who: 'Consultation room', icon: 'stetho' },
  { label: 'TPA desk', who: 'Billing & cashless desk', icon: 'shield' },
]

const headlines = ['1. Patient speaks symptoms', '2. Doctor dictates 20s note', '3. Clear claim before billing']
const descs = [
  'Tap the mic and talk naturally. Consent, symptoms, and allergies fill the doctor’s triage card automatically.',
  'Review the patient summary, dictate clinical findings, and generate a structured ABDM SOAP note in seconds.',
  'Catch missing proofs before submitting to the insurer. Confirm vitals or labs, then sign and export the claim packet.',
]
const scenes = [KioskScene, ScribeScene, ClaimScene]

const SAMPLE_DICTATIONS: Record<string, string> = {
  'OPD-104':
    '54-year-old male Ramesh Shetty presenting with 4 days high fever, myalgia and persistent vomiting. Outside card shows platelets 74,000. Plan to admit under Star Health cashless for IV Ringer Lactate, antipyretics, and 12-hourly platelet monitoring.',
  'OPD-105':
    '62F Lakshmi Alva with 3 months right knee pain and mechanical locking. MRI done yesterday shows Grade 3 medial meniscus tear. Schedule arthroscopic partial meniscectomy under HDFC Ergo cashless.',
  'OPD-106':
    '34F Kavita Nair, acute RIF tenderness with positive rebound. BP 118/76, HR 98, Temp 100.8F. WBC 14,200 and USG Abdomen confirms acute non-compressible appendix 9mm. Emergency lap appendicectomy planned under New India Assurance cashless.',
}

const QUICK_MACROS: Record<string, string> = {
  'OPD-104':
    'Baseline vitals recorded: BP 102/70 mmHg, Pulse 98/min, Temp 101.6F, SpO2 98% RA. Both Positive NS1 Antigen report and formal CBC lab report (platelets 74,000/cumm) from treating hospital lab attached.',
  'OPD-105':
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

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-[26px] bg-white shadow-card ring-1 ring-teal-100', className)}>{children}</div>
}

function PanelTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="-mx-6 -mt-6 mb-5 flex flex-wrap items-center justify-between gap-3 rounded-t-[26px] bg-gradient-to-r from-teal-800 via-teal-700 to-teal-500 px-6 py-4 text-white">
      <h2 className="flex items-center gap-2.5 font-display text-[22px] leading-none">
        <PlusMark className="size-6" />
        {children}
      </h2>
      {aside}
    </div>
  )
}

export default function Workspace() {
  const [step, setStep] = useState<Step>(readInitialStep)
  const [clinics, setClinics] = useState<Clinic[]>([])
  const [activeClinicId, setActiveClinicId] = useState('coastalcare')
  const [staffRole, setStaffRole] = useState<StaffRole>('doctor')
  const [encounters, setEncounters] = useState<Encounter[]>([])
  const [selectedId, setSelectedId] = useState('OPD-104')
  const [traces, setTraces] = useState<TraceEvent[]>([])
  const [health, setHealth] = useState<HealthState | null>(null)
  const [totalAtRisk, setTotalAtRisk] = useState(111500)

  const [lines, setLines] = useState(0)
  const [listening, setListening] = useState(false)
  const [liveCallState, setLiveCallState] = useState<'idle' | 'connecting' | 'live'>('idle')
  const [agentStatus, setAgentStatus] = useState<CallStatus>('idle')
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>([])
  const [activeRoom, setActiveRoom] = useState('')
  const [dictation, setDictation] = useState('')
  const [dictating, setDictating] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [soapState, setSoapState] = useState<'idle' | 'loading' | 'done'>('idle')
  const [addendum, setAddendum] = useState('')
  const [addenda, setAddenda] = useState<string[]>([])
  const [auditing, setAuditing] = useState(false)
  const [signing, setSigning] = useState(false)
  const [newPatientOpen, setNewPatientOpen] = useState(false)
  const [newClinicOpen, setNewClinicOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)

  const recRef = useRef<SpeechRec | null>(null)
  const koalaRef = useRef<HeyKoalaCall | null>(null)

  const activeClinic: Clinic = clinics.find((c) => c.id === activeClinicId) || {
    id: activeClinicId,
    name: 'CoastalCare Multispecialty',
    city: 'Mangaluru',
    default_language: 'Kannada',
    attending_doctor: 'Dr. Arvind Kamath',
    billing_officer: 'Meera Rao (TPA Desk)',
    reception_desk: 'Front Desk',
  }

  const refreshAll = useCallback(async () => {
    try {
      const [encRes, healthRes, clinicsRes] = await Promise.all([
        fetchEncounters(activeClinicId),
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
  }, [activeClinicId])

  useEffect(() => {
    refreshAll()
  }, [refreshAll])

  const activeEnc = encounters.find((e) => e.id === selectedId) || encounters[0] || null

  useEffect(() => {
    if (!activeEnc) return
    setDictation(activeEnc.doctor_dictation || '')
    setSoapState(activeEnc.soap?.subjective ? 'done' : 'idle')
    if (activeEnc.intake?.transcript && lines === 0) {
      setLines(intakeScript.length)
    }
  }, [activeEnc?.id]) // eslint-disable-line react-hooks/exhaustive-deps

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

  // Replay script ticker when running the guided kiosk intake simulation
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
    setLiveSegments([])
    try {
      const res = await startVoiceSession({
        encounter_id: activeEnc.id,
        mode,
        noise_cancellation_provider: 'krisp_viva',
        language: 'unknown',
      })
      setActiveRoom(res.room_name)
      await refreshAll()

      const call = new HeyKoalaCall()
      koalaRef.current = call

      call.on('status', (s) => {
        setAgentStatus(s)
        if (s === 'listening' || s === 'thinking' || s === 'speaking') {
          setLiveCallState('live')
        } else if (s === 'ended') {
          setLiveCallState('idle')
          refreshAll()
        }
      })

      call.on('transcript', (seg) => {
        setLiveSegments((prev) => {
          const idx = prev.findIndex((x) => x.id === seg.id)
          if (idx === -1) return [...prev, seg]
          const next = [...prev]
          next[idx] = seg
          return next
        })
        if (mode === 'doctor_scribe' && seg.final && seg.speaker === 'user' && seg.text.trim()) {
          setDictation((prev) => `${prev.trim()} ${seg.text.trim()}`.trim())
        }
      })

      call.on('error', (err) => {
        setLiveCallState('idle')
        setAgentStatus('idle')
        setNotice(err.message || 'Hey Koala audio connection error')
      })

      call.on('ended', () => {
        setLiveCallState('idle')
        setAgentStatus('ended')
        refreshAll()
      })

      await call.start({ token: res.token })
      setLiveCallState('live')
      setNotice(`Connected live to Hey Koala (${res.room_name})`)
    } catch (err) {
      setLiveCallState('idle')
      setAgentStatus('idle')
      setNotice(err instanceof Error ? err.message : 'Failed to start voice call')
    }
  }

  const stopLiveHeyKoalaCall = async () => {
    if (koalaRef.current) {
      await koalaRef.current.end()
      koalaRef.current = null
    }
    setLiveCallState('idle')
    setAgentStatus('ended')
    refreshAll()
  }

  const toggleDictate = () => {
    if (dictating) return recRef.current?.stop()
    const rec = getRecognition()
    if (!rec) return setNotice('Browser speech recognition unavailable here. Type notes or use sample dictation.')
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
    const text = dictation.trim() || SAMPLE_DICTATIONS[activeEnc.id] || SAMPLE_DICTATIONS['OPD-104']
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
      setNotice(`Bedrock SOAP & TPA audit complete · ${updated.tpa_audit.claim_readiness_pct}% ready`)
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

  const resetAll = async () => {
    if (activeEnc && ['OPD-104', 'OPD-105', 'OPD-106'].includes(activeEnc.id)) {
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
            author: [{ display: activeEnc.guardrails?.signed_by || 'Dr. Arvind Kamath' }],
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

  const readiness = activeEnc?.tpa_audit?.claim_readiness_pct ?? 45
  const missingItems = activeEnc?.tpa_audit?.missing_items || []
  const checkedItems = activeEnc?.tpa_audit?.checked_items || []
  const isSigned = Boolean(activeEnc?.guardrails?.doctor_signed_off)
  const intakeDone = lines >= intakeScript.length || Boolean(activeEnc?.intake?.transcript)
  const initials = (activeEnc?.patient_name || 'RS')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const sidebar = (
    <div className="relative flex h-full flex-col overflow-x-hidden overflow-y-auto bg-gradient-to-b from-teal-950 via-teal-900 to-teal-800 p-5 text-white">
      <Rings className="pointer-events-none absolute -bottom-40 -left-40 size-[520px]" />
      <div className="relative flex items-center justify-between">
        <Logo light />
        <button onClick={() => setNavOpen(false)} className="grid size-9 place-items-center rounded-full hover:bg-white/10 md:hidden" aria-label="Close menu">
          <Icon name="x" />
        </button>
      </div>

      <div className="relative mt-6">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-100">Clinic workspace</span>
          <button onClick={() => setNewClinicOpen(true)} className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold hover:bg-white/25">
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
          className="mt-2 h-10 w-full rounded-xl bg-white/15 px-3 text-sm font-semibold text-white outline-none ring-1 ring-white/25 focus:bg-teal-900"
        >
          {(clinics.length ? clinics : [activeClinic]).map((c) => (
            <option key={c.id} value={c.id} className="bg-teal-950 text-white">
              {c.name} ({c.city})
            </option>
          ))}
        </select>
      </div>

      <div className="relative mt-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-100">Encounter flow</div>
      <nav className="relative mt-3 space-y-1.5" aria-label="Workflow steps">
        {steps.map((s, i) => {
          const active = step === i
          const done =
            (i === 0 && Boolean(activeEnc?.dpdp_consent?.granted)) ||
            (i === 1 && soapState === 'done') ||
            (i === 2 && isSigned)
          return (
            <button key={s.label} onClick={() => goto(i as Step)} className={cx('flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition', active ? 'bg-white text-teal-900 shadow-soft' : 'hover:bg-white/10')}>
              <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl', active ? 'bg-teal-700 text-white' : 'bg-white/15')}>
                {done ? <Icon name="check" className="size-5" strokeWidth={2.6} /> : <Icon name={s.icon} className="size-5" />}
              </span>
              <span>
                <span className="block font-semibold leading-tight">{s.label}</span>
                <span className={cx('block text-xs', active ? 'text-muted' : 'text-teal-100')}>
                  Step {i + 1} · {s.who}
                </span>
              </span>
            </button>
          )
        })}
      </nav>

      <div className="relative mt-8 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-100">Today&apos;s OPD · {encounters.length}</span>
        <button onClick={() => setNewPatientOpen(true)} className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/25">
          + New
        </button>
      </div>
      <ul className="relative mt-3 space-y-1">
        {encounters.map((q) => {
          const active = q.id === activeEnc?.id
          const r = q.tpa_audit?.claim_readiness_pct ?? 0
          const qStatus = q.guardrails?.doctor_signed_off ? 'Signed' : r >= 85 ? 'Ready' : `${r}% Needs proof`
          return (
            <li key={q.id}>
              <button
                type="button"
                onClick={() => selectPatient(q.id)}
                className={cx('flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition', active ? 'glass' : 'hover:bg-white/10')}
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/15 text-xs font-semibold">
                  {q.patient_name
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{q.patient_name}</div>
                  <div className="truncate text-xs text-teal-100">
                    {q.insurer} · {qStatus}
                  </div>
                </div>
              </button>
            </li>
          )
        })}
      </ul>

      <div className="relative mt-auto pt-8">
        <div className="rounded-2xl bg-white/12 p-4 ring-1 ring-white/25">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-100">Cashless value at risk</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{inr(totalAtRisk)}</div>
        </div>
        <div className="mt-3 flex gap-2">
          <button onClick={resetAll} className="flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-sm font-semibold text-teal-50 hover:bg-white/10">
            <Icon name="refresh" className="size-4" /> Reset
          </button>
          <a href="/" className="flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-sm font-semibold text-teal-50 hover:bg-white/10">
            <Icon name="home" className="size-4" /> Website
          </a>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-teal-50 md:pl-[272px]">
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-[272px] md:block">{sidebar}</aside>
      {navOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-teal-950/50" onClick={() => setNavOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[272px] max-w-[85vw]">{sidebar}</aside>
        </div>
      )}

      {/* Teal hero band */}
      <div className="relative overflow-hidden bg-teal-banner text-white">
        <Rings className="pointer-events-none absolute -right-40 -top-64 size-[760px] animate-spin-slow" />
        <header className="no-print relative z-30 flex h-[72px] items-center gap-3 border-b border-white/15 px-5 lg:px-8">
          <button onClick={() => setNavOpen(true)} className="grid size-10 place-items-center rounded-full hover:bg-white/10 md:hidden" aria-label="Open menu">
            <Icon name="menu" />
          </button>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-sm font-semibold text-teal-800">{initials}</span>
          <div className="min-w-0">
            <div className="truncate font-semibold">
              {activeEnc?.patient_name || 'Ramesh Shetty'}, {activeEnc?.age_sex || '54M'}{' '}
              <span className="font-normal text-teal-100">· {activeEnc?.id || 'OPD-104'}</span>
            </div>
            <div className="truncate text-sm text-teal-100">
              {activeEnc?.insurer || 'Star Health'} · Policy {activeEnc?.policy_no || 'SH-KA-994821'}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Pill tone={health?.voice_ready && health?.ai_ready ? 'white' : 'amber'} className="hidden sm:inline-flex">
              {liveCallState === 'live' ? `Voice: ${agentStatus}` : 'Voice & AI Ready'}
            </Pill>
            <Pill tone="white" className="hidden lg:inline-flex">
              {activeClinic.name} · {activeClinic.city}
            </Pill>
            <label className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-teal-950 shadow-soft">
              <span className="text-muted">Role:</span>
              <select
                aria-label="Staff role"
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                className="bg-transparent font-semibold text-teal-900 outline-none cursor-pointer"
              >
                <option value="doctor">{activeClinic.attending_doctor} (Doctor)</option>
                <option value="billing">{activeClinic.billing_officer} (Billing)</option>
                <option value="reception">{activeClinic.reception_desk} (Reception)</option>
              </select>
            </label>
          </div>
        </header>

        <div className="no-print relative flex gap-2 overflow-x-auto px-5 pt-4 md:hidden">
          {steps.map((s, i) => (
            <button key={s.label} onClick={() => goto(i as Step)} className={cx('whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold', step === i ? 'bg-white text-teal-900' : 'glass text-white')}>
              {i + 1}. {s.label}
            </button>
          ))}
        </div>

        <section key={step} className="relative grid items-center gap-6 px-5 pb-24 pt-5 lg:grid-cols-[1.2fr_0.8fr] lg:px-8 lg:pt-6">
          <div className="animate-rise">
            <Kicker light>
              Step {step + 1} of 3 · {steps[step].who}
            </Kicker>
            <h1 className="mt-2.5 font-display text-[38px] leading-[0.98] tracking-tight sm:text-[52px]">{headlines[step]}</h1>
            <p className="mt-2.5 max-w-xl text-base leading-relaxed text-teal-50/90">{descs[step]}</p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Seal value={`${readiness}%`} label="TPA ready" className="size-[76px]" />
              <Seal
                value={missingItems.length ? inr(activeEnc?.tpa_audit?.estimated_deduction_at_risk_inr || 26500) : '₹0'}
                label="at risk"
                tone="white"
                className="size-[76px]"
              />
              <Seal value={`${step + 1}/3`} label="step" tone="white" className="size-[76px]" />
            </div>
          </div>
          <div className="relative hidden h-[240px] animate-rise lg:block" style={{ animationDelay: '.15s' }}>
            {(() => {
              const Scene = scenes[step]
              return <Scene />
            })()}
          </div>
        </section>
        <Swoosh fill="#EFF9F9" />
      </div>

      <main className="relative z-10 -mt-16 px-5 pb-12 lg:px-8">
        {step === 0 && (
          <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
            <Panel className="p-6">
              <PanelTitle aside={listening || liveCallState === 'live' ? <WaveBars n={8} /> : <Pill tone="white">EN · HI · KN · ML</Pill>}>
                Patient voice check-in
              </PanelTitle>
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-teal-50 p-4">
                <div className="flex items-center gap-4">
                  <button
                    onClick={() => (liveCallState === 'live' ? stopLiveHeyKoalaCall() : startLiveHeyKoalaCall('patient_intake'))}
                    disabled={liveCallState === 'connecting'}
                    className={cx('relative grid size-16 shrink-0 place-items-center rounded-full text-white shadow-glow transition active:scale-95', liveCallState === 'live' ? 'bg-alert' : 'bg-teal-700')}
                    aria-label={liveCallState === 'live' ? 'End voice call' : 'Start live voice call'}
                  >
                    {liveCallState === 'live' && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-alert" />}
                    <Icon name={liveCallState === 'live' ? 'phone' : 'mic'} className="relative size-7" />
                  </button>
                  <div className="min-w-0">
                    <div className="font-display text-2xl text-teal-950">
                      {liveCallState === 'live'
                        ? `Agent ${agentStatus}… (Tap to end)`
                        : liveCallState === 'connecting'
                        ? 'Connecting voice room…'
                        : 'Tap mic to start voice check-in'}
                    </div>
                    <div className="text-sm text-muted">
                      {liveCallState === 'live'
                        ? 'Speak naturally — consent & symptoms fill automatically'
                        : 'Real-time voice AI · Background crowd noise filtered'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (intakeDone && !listening) setLines(0)
                    setListening((l) => !l || intakeDone)
                  }}
                  className="text-xs font-semibold text-teal-800 underline hover:text-teal-950"
                >
                  {listening ? 'Pause sample' : 'Preview sample script'}
                </button>
              </div>
              <div className="mt-5 max-h-80 space-y-3 overflow-y-auto" aria-live="polite">
                {liveSegments.length > 0 ? (
                  liveSegments.map((seg) => (
                    <div key={seg.id} className={cx('flex animate-rise', seg.speaker === 'user' && 'justify-end')}>
                      <div className={cx('max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-snug', seg.speaker === 'agent' ? 'rounded-tl-md bg-teal-50 text-teal-950' : 'rounded-tr-md bg-teal-700 text-white')}>
                        <div className={cx('mb-0.5 text-[11px] font-semibold uppercase tracking-wider', seg.speaker === 'agent' ? 'text-teal-700' : 'text-teal-100')}>
                          {seg.speaker === 'agent' ? 'Hey Koala Agent' : activeEnc?.patient_name || 'Patient'}
                        </div>
                        {seg.text}
                      </div>
                    </div>
                  ))
                ) : (
                  <>
                    {lines === 0 && !activeEnc?.intake?.transcript && (
                      <p className="rounded-2xl bg-teal-50 p-6 text-center text-muted">The live transcript and verbal consent will appear here.</p>
                    )}
                    {intakeScript.slice(0, lines).map((l, i) => (
                      <div key={i} className={cx('flex animate-rise', l.who === 'patient' && 'justify-end')}>
                        <div className={cx('max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-snug', l.who === 'agent' ? 'rounded-tl-md bg-teal-50 text-teal-950' : 'rounded-tr-md bg-teal-700 text-white')}>
                          <div className={cx('mb-0.5 text-[11px] font-semibold uppercase tracking-wider', l.who === 'agent' ? 'text-teal-700' : 'text-teal-100')}>
                            {l.who === 'agent' ? 'Voice agent' : activeEnc?.patient_name || 'Patient'}
                          </div>
                          {l.text}
                        </div>
                      </div>
                    ))}
                    {activeEnc?.intake?.transcript && lines === 0 && (
                      <div className="rounded-2xl bg-teal-50 p-4 text-sm text-teal-950">{activeEnc.intake.transcript}</div>
                    )}
                  </>
                )}
              </div>
            </Panel>

            <div className="space-y-6">
              <Panel className="p-6">
                <PanelTitle aside={<Pill tone={activeEnc?.dpdp_consent?.granted ? 'ok' : 'teal'}>{activeEnc?.dpdp_consent?.granted ? 'On doctor screen' : 'Updating live'}</Pill>}>
                  Live triage card
                </PanelTitle>
                <dl className="space-y-2.5">
                  {[
                    { label: 'DPDP consent', value: activeEnc?.dpdp_consent?.granted ? activeEnc.dpdp_consent.mode : 'Pending', filled: Boolean(activeEnc?.dpdp_consent?.granted) || lines >= 2 },
                    { label: 'Chief complaint', value: activeEnc?.intake?.chief_complaint || intakeFields[1].value, filled: Boolean(activeEnc?.intake?.chief_complaint) || lines >= 4 },
                    { label: 'Duration', value: activeEnc?.intake?.duration || '4 days', filled: Boolean(activeEnc?.intake?.duration) || lines >= 4 },
                    { label: 'Allergies', value: activeEnc?.intake?.allergies || 'None reported', filled: Boolean(activeEnc?.intake?.allergies) || lines >= 6 },
                  ].map((f) => (
                    <div key={f.label} className={cx('flex items-center gap-3 rounded-2xl px-4 py-3 transition-all duration-500', f.filled ? 'bg-teal-50' : 'bg-white ring-1 ring-teal-100')}>
                      <span className={cx('grid size-7 shrink-0 place-items-center rounded-full transition-colors', f.filled ? 'bg-ok text-white' : 'bg-teal-50 text-teal-200')}>
                        <Icon name="check" className="size-3.5" strokeWidth={3} />
                      </span>
                      <dt className="w-32 shrink-0 text-sm font-medium text-muted">{f.label}</dt>
                      <dd className={cx('transition-colors duration-500', f.filled ? 'font-semibold text-teal-950' : 'animate-pulse text-sm italic text-muted/70')}>
                        {f.filled ? f.value : 'Waiting for patient…'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Panel>
              <div className="flex items-start gap-3 rounded-[22px] bg-pearl p-5 ring-1 ring-lavender">
                <Icon name="eye" className="mt-0.5 size-5 text-[#4f43a3]" />
                <p className="text-[15px] leading-relaxed text-teal-950">
                  Phone and Aadhaar-like numbers spoken by the patient are stored as <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[13px]">[PHONE_REDACTED]</span> before any clinical inference.
                </p>
              </div>
              <Button size="lg" className="w-full" onClick={() => goto(1)}>
                Send patient to doctor room <Icon name="arrow" className="size-4" />
              </Button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-6 xl:grid-cols-2">
            <div className="space-y-6">
              <Panel className="p-6">
                <PanelTitle aside={<Pill tone="white">From kiosk</Pill>}>Pre-visit intake</PanelTitle>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-sm text-muted">DPDP consent</div>
                    <div className="font-semibold text-teal-950">{activeEnc?.dpdp_consent?.granted ? 'Verified' : 'Pending'}</div>
                  </div>
                  <div>
                    <div className="text-sm text-muted">Chief complaint</div>
                    <div className="font-semibold text-teal-950">{activeEnc?.intake?.chief_complaint || '—'}</div>
                  </div>
                  <div>
                    <div className="text-sm text-muted">Duration</div>
                    <div className="font-semibold text-teal-950">{activeEnc?.intake?.duration || '—'}</div>
                  </div>
                  <div>
                    <div className="text-sm text-muted">Allergies</div>
                    <div className="font-semibold text-teal-950">{activeEnc?.intake?.allergies || 'None reported'}</div>
                  </div>
                </div>
              </Panel>
              <Panel className="p-6">
                <PanelTitle
                  aside={
                    (dictating || liveCallState === 'live') && (
                      <span className="flex items-center gap-2 text-sm font-semibold text-white">
                        <WaveBars n={6} /> Recording
                      </span>
                    )
                  }
                >
                  Clinician dictation
                </PanelTitle>
                <textarea
                  value={dictation}
                  onChange={(e) => setDictation(e.target.value)}
                  rows={7}
                  placeholder="Dictate clinical findings, vitals, investigations and the cashless care plan…"
                  className="w-full resize-none rounded-2xl bg-teal-50 p-4 leading-relaxed text-teal-950 outline-none ring-1 ring-teal-100 placeholder:text-muted/70 focus:bg-white focus:ring-2 focus:ring-teal-500"
                />
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    variant={liveCallState === 'live' ? 'primary' : 'outline'}
                    size="sm"
                    disabled={liveCallState === 'connecting'}
                    onClick={() => (liveCallState === 'live' ? stopLiveHeyKoalaCall() : startLiveHeyKoalaCall('doctor_scribe'))}
                  >
                    <Icon name="phone" className="size-4" />
                    {liveCallState === 'live' ? 'End voice call' : liveCallState === 'connecting' ? 'Connecting…' : 'Start voice call'}
                  </Button>
                  <Button variant={dictating ? 'primary' : 'outline'} size="sm" onClick={toggleDictate}>
                    <Icon name="mic" className="size-4" /> {dictating ? 'Stop dictation' : 'Mic dictate'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDictation(SAMPLE_DICTATIONS[activeEnc?.id || 'OPD-104'] || SAMPLE_DICTATIONS['OPD-104'])}
                  >
                    Use sample dictation
                  </Button>
                </div>
                <Button size="lg" className="mt-5 w-full" onClick={generateSoap} disabled={soapState === 'loading'}>
                  {soapState === 'loading' ? 'Running AWS Bedrock audit…' : 'Generate SOAP & run pre-auth audit'}
                </Button>
              </Panel>
            </div>

            <Panel className="flex flex-col p-6">
              <PanelTitle
                aside={
                  <Pill tone="amber">
                    <Icon name="lock" className="size-3.5" /> {isSigned ? 'Signed & locked' : 'Rx locked until sign-off'}
                  </Pill>
                }
              >
                ABDM SOAP note
              </PanelTitle>
              {soapState === 'idle' && (
                <div className="grid flex-1 place-items-center rounded-2xl bg-teal-50 p-10 text-center text-muted">
                  <div>
                    <PlusMark className="mx-auto size-14 animate-float" />
                    <p className="mt-4">Waiting for clinical dictation…</p>
                  </div>
                </div>
              )}
              {soapState === 'loading' && (
                <div className="space-y-3">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="animate-pulse rounded-2xl bg-teal-50 p-4">
                      <div className="h-3 w-24 rounded-full bg-teal-100" />
                      <div className="mt-3 h-2.5 w-full rounded-full bg-teal-100/70" />
                      <div className="mt-2 h-2.5 w-2/3 rounded-full bg-teal-100/70" />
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
                        ['A', 'Assessment · assistive', activeEnc.soap?.assessment, '#9C8FE3'],
                        ['P', 'Plan', activeEnc.soap?.plan, '#13A27D'],
                      ] as const
                    ).map(([k, label, text, c], i) => (
                      <div key={k} className="flex animate-rise gap-3 rounded-2xl bg-teal-50/70 p-4" style={{ animationDelay: `${i * 0.08}s` }}>
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl font-bold text-white" style={{ background: c }}>
                          {k}
                        </span>
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</div>
                          <p className="mt-0.5 leading-relaxed text-teal-950">{text || '—'}</p>
                          {k === 'O' && missingItems.length > 0 && (
                            <Pill tone="alert" className="mt-2">
                              Unstated proofs flagged, never inferred
                            </Pill>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(activeEnc.icd_codes || []).map((c, idx) => (
                      <Pill key={idx} tone="lav">
                        <span className="font-mono">{c.code}</span> {c.description}
                      </Pill>
                    ))}
                  </div>
                  <div className={cx('mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4', missingItems.length ? 'bg-alert-soft' : 'bg-ok-soft')}>
                    <div>
                      <div className="text-lg font-semibold text-teal-950">{readiness}% ready for TPA</div>
                      <div className="text-sm text-muted">
                        {missingItems.length} proof{missingItems.length === 1 ? '' : 's'} missing · {inr(activeEnc.tpa_audit?.estimated_deduction_at_risk_inr || 0)} at risk
                      </div>
                    </div>
                    <Button size="sm" onClick={() => goto(2)}>
                      Fix on TPA desk <Icon name="arrow" className="size-4" />
                    </Button>
                  </div>
                </>
              )}
            </Panel>
          </div>
        )}

        {step === 2 && activeEnc && (
          <div className="space-y-6">
            <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
              <div className="space-y-6">
                <Panel className="flex flex-col items-center p-7">
                  <ReadinessRing value={readiness} size={200} label={readiness >= 85 ? 'Ready for TPA' : 'Claim readiness'} />
                  <div className="mt-2 text-sm text-muted">Denial risk {100 - readiness}%</div>
                  <div className={cx('mt-5 w-full rounded-2xl p-4 text-center transition-colors duration-500', missingItems.length ? 'bg-alert-soft' : 'bg-ok-soft')}>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {missingItems.length ? 'Est. claim value at risk' : 'Claim value protected'}
                    </div>
                    <div className={cx('mt-1 text-3xl font-bold', missingItems.length ? 'text-[#b9402f]' : 'text-[#0c7a5d]')}>
                      {inr(missingItems.length ? activeEnc.tpa_audit?.estimated_deduction_at_risk_inr : activeEnc.estimated_bill_inr)}
                    </div>
                  </div>
                </Panel>
                <Panel className="flex items-center gap-3 p-5">
                  <span className="grid size-11 place-items-center rounded-full bg-teal-50 text-teal-700">
                    <Icon name="user" />
                  </span>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Attending physician</div>
                    <div className="font-semibold text-teal-950">{activeEnc.guardrails?.signed_by || activeClinic.attending_doctor}</div>
                    <div className="text-sm text-muted">
                      {activeClinic.name} · {activeClinic.city}
                    </div>
                  </div>
                </Panel>
              </div>

              <div className="space-y-6">
                <Panel className="p-6">
                  <PanelTitle aside={auditing ? <Pill>Re-auditing on Bedrock…</Pill> : missingItems.length ? <Pill tone="alert">{missingItems.length} missing</Pill> : <Pill tone="ok">All proofs on file</Pill>}>
                    {activeEnc.insurer} pre-auth checklist
                  </PanelTitle>
                  <ul className="space-y-2">
                    {checkedItems.map((item, idx) => (
                      <li key={`ok-${idx}`} className="flex items-center gap-3 rounded-2xl bg-teal-50/70 px-4 py-3">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ok text-white">
                          <Icon name="check" className="size-4" strokeWidth={3} />
                        </span>
                        <div className="min-w-0 flex-1 text-sm font-semibold text-teal-950">{item}</div>
                      </li>
                    ))}
                    {missingItems.map((item, idx) => (
                      <li key={`miss-${idx}`} className="flex items-center gap-3 rounded-2xl bg-alert-soft px-4 py-3">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-alert text-white">
                          <Icon name="x" className="size-4" strokeWidth={3} />
                        </span>
                        <div className="min-w-0 flex-1 text-sm font-semibold text-teal-950">{item}</div>
                      </li>
                    ))}
                  </ul>
                </Panel>

                {!isSigned ? (
                  <Panel className="p-6">
                    <PanelTitle>Clinical proof addendum</PanelTitle>
                    <p className="text-sm text-muted">Type or speak the missing proof. AWS Bedrock re-audits automatically and logs a Zespan trace.</p>
                    <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                      <input
                        value={addendum}
                        onChange={(e) => setAddendum(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && verifyAddendum()}
                        placeholder="e.g. BP 102/70, HR 98, Temp 101.6F, NS1 positive & formal CBC attached"
                        className="h-12 flex-1 rounded-full bg-teal-50 px-5 text-teal-950 outline-none ring-1 ring-teal-100 focus:bg-white focus:ring-2 focus:ring-teal-500"
                      />
                      <Button variant="outline" onClick={verifyAddendum} disabled={!addendum.trim() || auditing}>
                        {auditing ? 'Auditing…' : 'Verify addendum'}
                      </Button>
                    </div>
                    {addenda.length > 0 && (
                      <ul className="mt-4 space-y-1.5 text-sm">
                        {addenda.map((a, i) => (
                          <li key={i} className="flex items-center gap-2 text-muted">
                            <Icon name="doc" className="size-4 text-teal-700" /> {a}
                          </li>
                        ))}
                      </ul>
                    )}
                    {staffRole !== 'doctor' && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-alert-soft px-4 py-3 text-sm text-teal-950">
                        <div className="flex items-center gap-2 font-semibold">
                          <Icon name="lock" className="size-4 text-alert" />
                          <span>Doctor sign-off required — currently signed in as {staffRole}.</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setStaffRole('doctor')}
                          className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-teal-900 ring-1 ring-teal-200 hover:bg-teal-50"
                        >
                          Switch to Attending Doctor
                        </button>
                      </div>
                    )}
                    <div className="mt-5 flex flex-wrap gap-3 border-t border-teal-100 pt-5">
                      {missingItems.length > 0 && (
                        <Button onClick={applyMacro} disabled={auditing}>
                          <Icon name="spark" className="size-4" /> Auto-fill missing vitals &amp; lab report
                        </Button>
                      )}
                      <Button
                        variant={missingItems.length ? 'outline' : 'primary'}
                        disabled={missingItems.length > 0 || auditing || signing || staffRole !== 'doctor'}
                        onClick={handleSignOff}
                      >
                        <Icon name="check" className="size-4" /> {signing ? 'Signing…' : 'Sign & clear claim'}
                      </Button>
                    </div>
                  </Panel>
                ) : (
                  <div className="relative animate-rise overflow-hidden rounded-[26px] bg-teal-banner p-7 text-white shadow-soft">
                    <Rings className="absolute -right-20 -top-24 size-[360px]" />
                    <div className="relative">
                      <Pill tone="white">
                        <Icon name="lock" className="size-3.5" /> Signed &amp; locked
                      </Pill>
                      <h2 className="mt-4 font-display text-[34px] leading-none">Pre-auth packet ready</h2>
                      <p className="mt-2 text-teal-50/90">
                        Cashless pre-auth &amp; DPDP audit packet · signed by {activeEnc.guardrails?.signed_by || 'Attending Physician'} ·{' '}
                        {new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      </p>
                      <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
                        {['DPDP consent trail', 'SOAP note + ICD-10', 'Verified clinical proofs'].map((t) => (
                          <div key={t} className="glass flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold">
                            <Icon name="check" className="size-4" strokeWidth={3} /> {t}
                          </div>
                        ))}
                      </div>
                      <div className="no-print mt-6 flex flex-wrap gap-3">
                        <Button variant="white" onClick={() => window.print()}>
                          <Icon name="printer" className="size-4" /> Print packet
                        </Button>
                        <Button variant="glass" onClick={downloadFhir}>
                          <Icon name="doc" className="size-4" /> Download FHIR R4 bundle
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Compact Live Zespan & DPDP Telemetry Feed */}
                <Panel className="p-6 no-print">
                  <PanelTitle aside={<Pill tone="white">{traces.length} events</Pill>}>
                    Safety, Privacy &amp; Audit Log
                  </PanelTitle>
                  <div className="max-h-56 space-y-2 overflow-y-auto">
                    {traces.slice(0, 8).map((t) => (
                      <div key={t.id} className="flex items-start justify-between gap-3 rounded-2xl bg-teal-50/70 px-4 py-2.5 text-xs">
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
                </Panel>
              </div>
            </div>
          </div>
        )}
      </main>

      {notice && (
        <div className="no-print fixed bottom-6 left-1/2 z-50 w-[min(92vw,520px)] -translate-x-1/2 animate-rise rounded-2xl bg-teal-950 px-5 py-4 text-sm text-white shadow-soft md:left-[calc(50%+136px)]" role="status">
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
  const [bill, setBill] = useState(45000)
  const [saving, setSaving] = useState(false)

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
          estimated_bill_inr: bill,
        },
        clinicId,
        staffRole,
      )
      onCreated(created)
    } finally {
      setSaving(false)
    }
  }

  const field = 'mt-1.5 h-11 w-full rounded-2xl bg-teal-50 px-4 text-sm text-teal-950 outline-none ring-1 ring-teal-100 focus:bg-white focus:ring-2 focus:ring-teal-500'
  return (
    <div className="no-print fixed inset-0 z-50 grid place-items-center bg-teal-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="w-full max-w-md animate-rise overflow-hidden rounded-[28px] bg-white shadow-soft" onClick={(e) => e.stopPropagation()}>
        <div className="bg-teal-banner px-7 py-5 text-white">
          <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-100">OPD check-in</div>
          <h2 className="mt-1 font-display text-3xl">New patient visit</h2>
        </div>
        <div className="space-y-3 p-7">
          <label className="block text-sm font-semibold text-teal-950">
            Patient name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Suresh Bhat" className={field} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-semibold text-teal-950">
              Age / Sex
              <input value={ageSex} onChange={(e) => setAgeSex(e.target.value)} className={field} />
            </label>
            <label className="block text-sm font-semibold text-teal-950">
              City
              <input value={city} onChange={(e) => setCity(e.target.value)} className={field} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-semibold text-teal-950">
              Insurer / TPA
              <select value={insurer} onChange={(e) => setInsurer(e.target.value)} className={field}>
                <option>Star Health</option>
                <option>HDFC Ergo</option>
                <option>New India Assurance</option>
                <option>ICICI Lombard</option>
              </select>
            </label>
            <label className="block text-sm font-semibold text-teal-950">
              Est. Bill (INR)
              <input type="number" value={bill} onChange={(e) => setBill(Number(e.target.value) || 35000)} className={field} />
            </label>
          </div>
          <div className="mt-5 flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!name.trim() || saving} onClick={submit}>
              {saving ? 'Adding…' : 'Check in patient'}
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
        billing_officer: billing,
        default_language: lang,
      })
      onCreated(created)
    } finally {
      setSaving(false)
    }
  }

  const field = 'mt-1.5 h-11 w-full rounded-2xl bg-teal-50 px-4 text-sm text-teal-950 outline-none ring-1 ring-teal-100 focus:bg-white focus:ring-2 focus:ring-teal-500'
  return (
    <div className="no-print fixed inset-0 z-50 grid place-items-center bg-teal-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="w-full max-w-md animate-rise overflow-hidden rounded-[28px] bg-white shadow-soft" onClick={(e) => e.stopPropagation()}>
        <div className="bg-teal-banner px-7 py-5 text-white">
          <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-100">Multi-tenant onboarding</div>
          <h2 className="mt-1 font-display text-3xl">New clinic workspace</h2>
        </div>
        <div className="space-y-3 p-7">
          <label className="block text-sm font-semibold text-teal-950">
            Hospital / Clinic name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Father Muller OPD" className={field} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-semibold text-teal-950">
              City
              <input value={city} onChange={(e) => setCity(e.target.value)} className={field} />
            </label>
            <label className="block text-sm font-semibold text-teal-950">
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
          <label className="block text-sm font-semibold text-teal-950">
            Attending doctor
            <input value={doctor} onChange={(e) => setDoctor(e.target.value)} className={field} />
          </label>
          <label className="block text-sm font-semibold text-teal-950">
            Billing / TPA officer
            <input value={billing} onChange={(e) => setBilling(e.target.value)} className={field} />
          </label>
          <div className="mt-5 flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!name.trim() || saving} onClick={submit}>
              {saving ? 'Creating…' : 'Create clinic workspace'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
