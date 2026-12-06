import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { HeyKoalaCall } from '@heykoalaai/client'
import { Button, Icon, cx } from '../components/ui'
import { Sidebar } from '../components/workspace/Sidebar'
import { CapturePanel, type VoiceLang } from '../components/workspace/CapturePanel'
import { AuditPanel } from '../components/workspace/AuditPanel'
import { DoctorView } from '../components/workspace/DoctorView'
import { AdmitPatientModal, DoctorShareModal, PacketPreviewModal } from '../components/workspace/Modals'
import { inr } from '../data/demo'
import {
  analyzeEncounter,
  createDoctorPing,
  fetchClinics,
  fetchEncounterPdfBlob,
  fetchEncounters,
  resetEncounter,
  resolveEncounterGap,
  signOffEncounter,
  startVoiceSession,
  updateEncounterConsent,
  uploadEncounterProof,
  type Clinic,
  type DoctorPingLink,
  type Encounter,
  type StaffRole,
} from '../lib/api'
import { SAMPLE_DICTATIONS, buildFhirClaimBundle, cleanVoiceText } from '../lib/clinicalEngine'

type SpeechRec = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> & { length: number } }) => void) | null
  onerror: ((e: { error?: string }) => void) | null
  onend: (() => void) | null
}

function getSpeechRec(): SpeechRec | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  return Ctor ? new Ctor() : null
}

export default function Workspace() {
  const [clinics, setClinics] = useState<Clinic[]>([])
  const [activeClinicId, setActiveClinicId] = useState('coastalcare')
  const [staffRole, setStaffRole] = useState<StaffRole>('billing')
  const [encounters, setEncounters] = useState<Encounter[]>([])
  const [selectedId, setSelectedId] = useState('IPD-104')
  const [totalAtRisk, setTotalAtRisk] = useState(0)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)
  const [navOpen, setNavOpen] = useState(false)

  // Capture & Voice
  const [voiceLang, setVoiceLang] = useState<VoiceLang>('en-IN')
  const [recording, setRecording] = useState(false)
  const [noteInput, setNoteInput] = useState('')
  const [uploadingProof, setUploadingProof] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)

  // Audit, Sign-Off & Modals
  const [auditing, setAuditing] = useState(false)
  const [signing, setSigning] = useState(false)
  const [pingLoading, setPingLoading] = useState(false)
  const [doctorPing, setDoctorPing] = useState<DoctorPingLink | null>(null)
  const [doctorShareOpen, setDoctorShareOpen] = useState(false)
  const [admitOpen, setAdmitOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)

  const koalaRef = useRef<HeyKoalaCall | null>(null)
  const recRef = useRef<SpeechRec | null>(null)
  const proofInputRef = useRef<HTMLInputElement | null>(null)

  const isDoctor = staffRole === 'doctor'

  const activeClinic: Clinic = clinics.find((c) => c.id === activeClinicId) || {
    id: activeClinicId,
    name: 'CoastalCare Multispecialty',
    city: 'Mangaluru',
    default_language: 'en-IN',
    attending_doctor: 'Dr. Arvind Kamath',
    billing_officer: 'Priya Nair',
    reception_desk: 'TPA Desk 1',
  }

  const refreshAll = useCallback(
    async (clinicOverride?: string) => {
      const cid = clinicOverride || activeClinicId
      try {
        const [encRes, clinicsRes] = await Promise.all([fetchEncounters(cid), fetchClinics()])
        setEncounters(encRes.encounters)
        setTotalAtRisk(encRes.summary?.at_risk_inr ?? 0)
        if (clinicsRes?.clinics) setClinics(clinicsRes.clinics)
        setSelectedId((prev) => {
          if (encRes.encounters.some((e) => e.id === prev)) return prev
          return encRes.encounters[0]?.id || ''
        })
      } catch {
        setNotice('Unable to reach ClinicaVoice API — retrying…')
      } finally {
        setLoading(false)
      }
    },
    [activeClinicId],
  )

  useEffect(() => {
    refreshAll()
  }, [refreshAll])

  const activeEnc = encounters.find((e) => e.id === selectedId) || encounters[0] || null

  useEffect(() => {
    if (!activeEnc) return
    setNoteInput(activeEnc.doctor_dictation || activeEnc.intake?.transcript || '')
    setDoctorPing(null)
  }, [activeEnc?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      koalaRef.current?.end()
      recRef.current?.stop()
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(t)
  }, [notice])

  const handleSelectClinic = (nextClinicId: string) => {
    setActiveClinicId(nextClinicId)
    setLoading(true)
    refreshAll(nextClinicId)
  }

  const handleToggleVoice = async () => {
    if (!activeEnc) return
    if (recording) {
      koalaRef.current?.end()
      koalaRef.current = null
      recRef.current?.stop()
      recRef.current = null
      setRecording(false)
      setNotice('Dictation captured — click Extract SOAP & Run Payer Audit to update.')
      return
    }

    // 1. Primary path: Live Hey Koala WebRTC voice agent
    try {
      const voiceSession = await startVoiceSession({
        encounter_id: activeEnc.id,
        mode: isDoctor ? 'doctor_scribe' : 'patient_intake',
        language: voiceLang,
        noise_cancellation_provider: 'none',
        dpdp_preauthorized: true,
      })

      if (voiceSession.mode === 'heykoala' && voiceSession.token) {
        const call = new HeyKoalaCall()
        koalaRef.current = call
        let hadUserSpeech = false

        call.on('status', (s) => {
          if (s === 'listening' || s === 'thinking' || s === 'speaking') {
            setRecording(true)
          } else if (s === 'ended') {
            koalaRef.current = null
            setRecording(false)
          }
        })

        call.on('transcript', (seg) => {
          if (seg.speaker !== 'user') return
          const cleaned = cleanVoiceText(seg.text)
          if (!cleaned || !seg.final) return
          hadUserSpeech = true
          setNoteInput((prev) => `${prev.trim()} ${cleaned}`.trim())
        })

        call.on('error', (err) => {
          koalaRef.current = null
          setRecording(false)
          const msg = err?.message || 'Voice connection failed'
          if (/permission|notallowed|denied/i.test(msg)) {
            setNotice('Microphone permission blocked — click the lock icon in your browser bar to allow mic.')
          } else {
            setNotice(`Hey Koala voice error: ${msg}`)
          }
        })

        call.on('ended', () => {
          koalaRef.current = null
          setRecording(false)
          if (hadUserSpeech) {
            setNotice('Hey Koala dictation captured — click Extract SOAP & Run Payer Audit to update.')
          }
        })

        await call.start({ token: voiceSession.token })
        setRecording(true)
        setNotice(`Hey Koala live (${voiceLang}) — speak naturally for 20s, then tap Stop.`)
        return
      }
    } catch (err) {
      koalaRef.current = null
      setRecording(false)
      const msg = err instanceof Error ? err.message : ''
      if (/permission|notallowed|denied/i.test(msg)) {
        setNotice('Microphone permission blocked — allow microphone access in browser settings.')
        return
      }
      // Fall through cleanly to browser SpeechRecognition if Hey Koala is unreachable
    }

    // 2. Fallback path: Browser Web Speech API (when Hey Koala key/token isn't active)
    const rec = getSpeechRec()
    if (!rec) {
      const sample =
        SAMPLE_DICTATIONS[activeEnc.id] ||
        `Admitting ${activeEnc.patient_name}, ${activeEnc.age_sex}, high fever for 4 days, ${activeEnc.ward_category || 'Semi-Private Ward'}, ${activeEnc.insurer} cashless.`
      setNoteInput(sample)
      setNotice('Browser mic unavailable — loaded sample 20s dictation so you can test the audit live.')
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
    rec.onerror = (e) => {
      setRecording(false)
      const code = e?.error || 'unknown'
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setNotice('Microphone permission blocked — allow mic access in the browser address bar.')
      } else if (code === 'audio-capture') {
        setNotice('No microphone detected — connect a mic or type / insert sample dictation.')
      } else if (code === 'network') {
        setNotice('Browser speech recognition service unavailable — type or insert sample dictation.')
      } else if (code === 'no-speech') {
        setNotice('No speech detected — tap Dictate and speak closer to your mic.')
      } else {
        setNotice(`Voice input stopped (${code}) — you can type or insert sample dictation.`)
      }
    }
    rec.onend = () => setRecording(false)
    recRef.current = rec
    try {
      rec.start()
      setRecording(true)
      setNotice('Listening via browser mic — speak naturally for 20 seconds, then tap Stop.')
    } catch {
      setRecording(false)
      setNotice('Microphone unavailable — allow mic permission or type/insert sample dictation.')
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
        setNotice(`Extracted ${res.extracted.document_type} · Readiness ${res.encounter.tpa_audit.claim_readiness_pct}%`)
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

  const handleAnalyze = async () => {
    if (!activeEnc) return
    const text = noteInput.trim()
    if (!text) return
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
      setNoteInput(updated.doctor_dictation)
      await refreshAll()
      setNotice(
        isDoctor
          ? 'SOAP note & ICD-10-CM codes updated — review and approve on the right.'
          : `Payer audit updated · Readiness ${updated.tpa_audit.claim_readiness_pct}%`,
      )
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Clinical audit failed')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleResolveGap = async (text: string) => {
    if (!activeEnc || !text.trim()) return
    setAuditing(true)
    try {
      const updated = await resolveEncounterGap(activeEnc.id, text.trim(), activeClinicId, staffRole)
      setEncounters((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
      setNoteInput(updated.doctor_dictation)
      await refreshAll()
      setNotice(`Proof verified · Readiness jumped to ${updated.tpa_audit.claim_readiness_pct}%`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gap verification failed')
    } finally {
      setAuditing(false)
    }
  }

  const handleToggleConsent = async () => {
    if (!activeEnc) return
    try {
      const updated = await updateEncounterConsent(activeEnc.id, !activeEnc.dpdp_consent.granted, activeClinicId, staffRole)
      setEncounters((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
      setNotice(updated.dpdp_consent.granted ? 'DPDP Act 2023 verbal consent logged with timestamp.' : 'DPDP consent marked pending.')
    } catch {
      setNotice('Unable to update consent status')
    }
  }

  const handleDoctorSignOff = async () => {
    if (!activeEnc) return
    setSigning(true)
    try {
      const updated = await signOffEncounter(activeEnc.id, activeClinic.attending_doctor, activeClinicId, 'doctor')
      setEncounters((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
      await refreshAll()
      setNotice(`Signed & locked ${updated.id} — packet unlocked for TPA export.`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Sign-off failed')
    } finally {
      setSigning(false)
    }
  }

  const handleShareDoctorLink = async () => {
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
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not create doctor mobile link')
    } finally {
      setPingLoading(false)
    }
  }

  const handleDownloadPdf = async () => {
    if (!activeEnc) return
    try {
      const blob = await fetchEncounterPdfBlob(activeEnc.id, activeClinicId, staffRole)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${activeEnc.id}-preauth-packet.pdf`
      a.click()
      URL.revokeObjectURL(url)
      setNotice(`Downloaded ${activeEnc.id}-preauth-packet.pdf`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'PDF download failed')
    }
  }

  const handleExportFhir = () => {
    if (!activeEnc) return
    const bundle = buildFhirClaimBundle(activeEnc, activeClinic.name)
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/fhir+json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${activeEnc.id}-nhcx-fhir-r4.json`
    a.click()
    URL.revokeObjectURL(url)
    setNotice(`Exported NHCX FHIR R4 ClaimBundle (${activeEnc.id})`)
  }

  const handleResetDemo = async () => {
    try {
      await resetEncounter('IPD-104')
      setActiveClinicId('coastalcare')
      setStaffRole('billing')
      await refreshAll('coastalcare')
      setSelectedId('IPD-104')
      setNotice('Demo reset — Ramesh Shetty (IPD-104) restored to 45% baseline.')
    } catch {
      setNotice('Reset failed')
    }
  }

  const hasSoap = Boolean(activeEnc?.soap?.subjective)
  const missingCount = activeEnc?.tpa_audit?.missing_items?.length ?? 0
  const isSigned = Boolean(activeEnc?.guardrails?.doctor_signed_off)
  const initials = (activeEnc?.patient_name || 'CV')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className="min-h-screen bg-[#f2f7f7] text-teal-950 md:pl-[260px]">
      {/* Desktop Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-[260px] md:block">
        <Sidebar
          clinics={clinics}
          activeClinic={activeClinic}
          activeClinicId={activeClinicId}
          onSelectClinic={handleSelectClinic}
          encounters={encounters}
          activeEncId={activeEnc?.id || null}
          onSelectEncounter={(id) => setSelectedId(id)}
          isDoctor={isDoctor}
          totalAtRisk={totalAtRisk}
          onOpenAdmit={() => setAdmitOpen(true)}
          onResetDemo={handleResetDemo}
        />
      </aside>

      {/* Mobile Drawer Sidebar */}
      {navOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-teal-950/50" onClick={() => setNavOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[260px] max-w-[85vw]">
            <Sidebar
              clinics={clinics}
              activeClinic={activeClinic}
              activeClinicId={activeClinicId}
              onSelectClinic={handleSelectClinic}
              encounters={encounters}
              activeEncId={activeEnc?.id || null}
              onSelectEncounter={(id) => setSelectedId(id)}
              isDoctor={isDoctor}
              totalAtRisk={totalAtRisk}
              onOpenAdmit={() => setAdmitOpen(true)}
              onResetDemo={handleResetDemo}
              onCloseMobile={() => setNavOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Single-Row Clean Top Header */}
      <header className="no-print sticky top-0 z-30 border-b border-teal-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-5 py-3.5 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setNavOpen(true)}
              className="grid size-9 shrink-0 place-items-center rounded-lg border border-teal-100 hover:bg-teal-50 md:hidden"
              aria-label="Open admissions menu"
            >
              <Icon name="menu" className="size-4" />
            </button>

            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-700 text-sm font-bold text-white">
              {initials}
            </span>

            <div className="min-w-0">
              {activeEnc ? (
                <>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <h1 className="truncate text-base font-semibold text-teal-950">
                      {activeEnc.patient_name}, {activeEnc.age_sex}
                    </h1>
                    <span className="font-mono text-xs font-semibold text-teal-800">{activeEnc.id}</span>
                  </div>
                  <div className="truncate text-xs text-muted tabular-nums">
                    {activeEnc.insurer}
                    {activeEnc.policy_no ? ` · ${activeEnc.policy_no}` : ''}
                    {` · ${activeEnc.ward_category || 'Semi-Private Ward'}`}
                    {!isDoctor && ` · Est. ${inr(activeEnc.estimated_bill_inr || 0)}`}
                  </div>
                </>
              ) : (
                <div className="text-sm font-semibold text-teal-950">{activeClinic.name}</div>
              )}
            </div>
          </div>

          {/* 1-Click Role Switcher (TPA Desk vs Doctor Sign-Off) */}
          <div className="flex items-center gap-1 rounded-xl bg-[#eff7f7] p-1 ring-1 ring-teal-100 shrink-0" role="tablist" aria-label="Workspace view">
            <button
              type="button"
              role="tab"
              aria-selected={!isDoctor}
              onClick={() => setStaffRole('billing')}
              className={cx(
                'rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0',
                !isDoctor ? 'bg-white text-teal-950 shadow-sm' : 'text-muted hover:text-teal-950',
              )}
            >
              TPA Desk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isDoctor}
              onClick={() => setStaffRole('doctor')}
              className={cx(
                'rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0',
                isDoctor ? 'bg-teal-700 text-white shadow-sm' : 'text-muted hover:text-teal-950',
              )}
            >
              Doctor Sign-Off
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1320px] px-5 py-6 lg:px-8">
        <input ref={proofInputRef} type="file" accept=".pdf,image/*,.txt,.csv" onChange={handleUploadProof} className="hidden" />

        {loading && !activeEnc ? (
          <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
            <div className="h-72 animate-pulse rounded-2xl border border-teal-100 bg-white" />
            <div className="h-72 animate-pulse rounded-2xl border border-teal-100 bg-white" />
          </div>
        ) : !activeEnc ? (
          <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-teal-100 bg-white p-8 text-center">
            <h2 className="font-display text-3xl text-teal-950">{activeClinic.name}</h2>
            <p className="mt-2 text-sm text-muted">No IPD admissions queued yet. Admit a patient to begin voice dictation and pre-auth audit.</p>
            <Button className="mt-6" onClick={() => setAdmitOpen(true)}>
              + Admit First Patient
            </Button>
          </div>
        ) : (
          <>
            {/* Compact 3-Step Workflow Status Strip */}
            <ol className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted">
              {[
                { num: '1', label: 'Dictate / Upload', done: hasSoap },
                { num: '2', label: 'Close Insurer Gaps', done: hasSoap && missingCount === 0 },
                { num: '3', label: 'Doctor Lock & Export', done: isSigned },
              ].map((s, idx) => (
                <li key={s.num} className="flex items-center gap-2">
                  <span
                    className={cx(
                      'grid size-5 place-items-center rounded-full text-[11px] font-bold',
                      s.done ? 'bg-[#13a27d] text-white' : 'bg-teal-100 text-teal-900',
                    )}
                  >
                    {s.done ? <Icon name="check" className="size-3" strokeWidth={3} /> : s.num}
                  </span>
                  <span className={cx('font-semibold', s.done ? 'text-teal-950' : 'text-muted')}>{s.label}</span>
                  {idx < 2 && <span className="ml-2 text-teal-200" aria-hidden="true">/</span>}
                </li>
              ))}
            </ol>

            {isDoctor ? (
              <DoctorView
                encounter={activeEnc}
                clinic={activeClinic}
                noteInput={noteInput}
                onNoteChange={setNoteInput}
                voiceLang={voiceLang}
                onVoiceLangChange={setVoiceLang}
                recording={recording}
                onToggleVoice={handleToggleVoice}
                uploadingProof={uploadingProof}
                onTriggerUpload={() => proofInputRef.current?.click()}
                analyzing={analyzing}
                onAnalyze={handleAnalyze}
                onResolveGap={handleResolveGap}
                signing={signing}
                onSignOff={handleDoctorSignOff}
                onReturnToTpa={() => setStaffRole('billing')}
              />
            ) : (
              <div className="grid items-start gap-6 xl:grid-cols-[1.12fr_0.88fr]">
                <CapturePanel
                  encounter={activeEnc}
                  noteInput={noteInput}
                  onNoteChange={setNoteInput}
                  voiceLang={voiceLang}
                  onVoiceLangChange={setVoiceLang}
                  recording={recording}
                  onToggleVoice={handleToggleVoice}
                  uploadingProof={uploadingProof}
                  onTriggerUpload={() => proofInputRef.current?.click()}
                  analyzing={analyzing}
                  onAnalyze={handleAnalyze}
                  onToggleConsent={handleToggleConsent}
                />
                <AuditPanel
                  encounter={activeEnc}
                  clinic={activeClinic}
                  auditing={auditing}
                  onResolveGap={handleResolveGap}
                  onSwitchToDoctor={() => setStaffRole('doctor')}
                  onShareDoctorLink={handleShareDoctorLink}
                  pingLoading={pingLoading}
                  onDownloadPdf={handleDownloadPdf}
                  onOpenPreview={() => setPreviewOpen(true)}
                  onExportFhir={handleExportFhir}
                />
              </div>
            )}
          </>
        )}
      </main>

      {/* Non-intrusive Status Toast */}
      {notice && (
        <div
          role="status"
          className="no-print fixed bottom-5 left-1/2 z-50 w-[min(92vw,480px)] -translate-x-1/2 rounded-xl bg-[#074448] px-4 py-3 text-sm font-medium text-white shadow-lg md:left-[calc(50%+130px)]"
        >
          {notice}
        </div>
      )}

      {/* Modals */}
      {admitOpen && (
        <AdmitPatientModal
          clinicId={activeClinicId}
          staffRole={staffRole}
          defaultCity={activeClinic.city}
          onClose={() => setAdmitOpen(false)}
          onCreated={async (created) => {
            setAdmitOpen(false)
            await refreshAll()
            setSelectedId(created.id)
            setNotice(`Admitted ${created.patient_name} (${created.id})`)
          }}
        />
      )}

      {doctorShareOpen && doctorPing && activeEnc && (
        <DoctorShareModal
          doctorPing={doctorPing}
          encounter={activeEnc}
          onCopy={() => setNotice('Mobile doctor link copied to clipboard')}
          onClose={() => setDoctorShareOpen(false)}
        />
      )}

      {previewOpen && activeEnc && (
        <PacketPreviewModal
          encounter={activeEnc}
          clinic={activeClinic}
          onDownloadPdf={handleDownloadPdf}
          onExportFhir={handleExportFhir}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </div>
  )
}
