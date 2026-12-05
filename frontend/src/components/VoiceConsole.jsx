import { useEffect, useRef, useState } from 'react'
import { Room, RoomEvent, Track } from 'livekit-client'
import { Mic, MicOff, PhoneCall, PhoneOff, Sparkles, Volume2, Radio, RotateCcw } from 'lucide-react'

export default function VoiceConsole({
  encounter,
  health,
  onRefresh,
  onOpenLivekitModal,
  onToast,
}) {
  const [mode, setMode] = useState('doctor_scribe')
  const [noiseProvider, setNoiseProvider] = useState('krisp_viva')
  const [callState, setCallState] = useState('idle') // idle | connecting | live
  const [activeRoomName, setActiveRoomName] = useState('')
  const [transcriptText, setTranscriptText] = useState(encounter?.doctor_dictation || '')
  const [intakeText, setIntakeText] = useState(encounter?.intake?.transcript || '')
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [useSmartModel, setUseSmartModel] = useState(false)
  const [speechListening, setSpeechListening] = useState(false)
  const [agentSpeaking, setAgentSpeaking] = useState(false)

  const roomRef = useRef(null)
  const audioContainerRef = useRef(null)
  const speechRecRef = useRef(null)

  useEffect(() => {
    setTranscriptText(encounter?.doctor_dictation || '')
    setIntakeText(encounter?.intake?.transcript || '')
  }, [encounter?.id, encounter?.doctor_dictation, encounter?.intake?.transcript])

  useEffect(() => {
    if (callState !== 'live') return
    const timer = setInterval(() => {
      onRefresh()
    }, 2200)
    return () => clearInterval(timer)
  }, [callState, onRefresh])

  useEffect(() => {
    return () => {
      if (roomRef.current) {
        roomRef.current.disconnect()
      }
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop()
        } catch {}
      }
    }
  }, [])

  async function startHeyKoalaCall() {
    if (!encounter) return
    setCallState('connecting')
    try {
      const res = await fetch('/api/voice/start-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          encounter_id: encounter.id,
          mode,
          noise_cancellation_provider: noiseProvider,
          language: 'unknown',
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to start Hey Koala call')

      setActiveRoomName(data.room_name)
      onRefresh()

      if (!data.has_livekit_url || !data.livekit_url) {
        setCallState('idle')
        onToast(
          `Hey Koala room ${data.room_name} created! Paste your LiveKit wss:// URL to connect live audio.`
        )
        onOpenLivekitModal()
        return
      }

      const room = new Room({ adaptiveStream: true, dynacast: true })
      roomRef.current = room

      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Audio && audioContainerRef.current) {
          const el = track.attach()
          el.autoplay = true
          audioContainerRef.current.appendChild(el)
        }
      })

      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((el) => el.remove())
      })

      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        const remoteTalking = speakers.some((s) => !s.isLocal)
        setAgentSpeaking(remoteTalking)
      })

      room.on(RoomEvent.Disconnected, () => {
        setCallState('idle')
        setAgentSpeaking(false)
        onRefresh()
      })

      await room.connect(data.livekit_url, data.token)
      const cloudDenoise = noiseProvider !== 'none'
      await room.localParticipant.setMicrophoneEnabled(true, {
        noiseSuppression: !cloudDenoise,
        echoCancellation: true,
        autoGainControl: true,
      })

      setCallState('live')
      onToast(`Connected to Hey Koala (${data.room_name}) with ${noiseProvider}`)
    } catch (err) {
      setCallState('idle')
      onToast(err.message || 'Voice connection error')
    }
  }

  async function stopHeyKoalaCall() {
    if (roomRef.current) {
      await roomRef.current.disconnect()
      roomRef.current = null
    }
    if (audioContainerRef.current) {
      audioContainerRef.current.innerHTML = ''
    }
    setCallState('idle')
    setAgentSpeaking(false)
    onRefresh()
  }

  function toggleBrowserDictation() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRec) {
      onToast('Browser Web Speech unavailable here — type or use Hey Koala Web Call.')
      return
    }
    if (speechListening && speechRecRef.current) {
      speechRecRef.current.stop()
      setSpeechListening(false)
      return
    }
    const rec = new SpeechRec()
    rec.continuous = true
    rec.interimResults = true
    rec.lang = 'en-IN'
    let finalBuf = mode === 'patient_intake' ? intakeText : transcriptText

    rec.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const txt = event.results[i][0].transcript
        if (event.results[i].isFinal) {
          finalBuf = `${finalBuf} ${txt}`.trim()
        } else {
          interim += txt
        }
      }
      const combined = `${finalBuf} ${interim}`.trim()
      if (mode === 'patient_intake') setIntakeText(combined)
      else setTranscriptText(combined)
    }
    rec.onerror = () => setSpeechListening(false)
    rec.onend = () => setSpeechListening(false)
    rec.start()
    speechRecRef.current = rec
    setSpeechListening(true)
  }

  async function runBedrockAudit() {
    if (!encounter) return
    setIsAnalyzing(true)
    try {
      const res = await fetch(`/api/encounters/${encounter.id}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          intake_transcript: intakeText,
          doctor_dictation: transcriptText,
          dpdp_consent_granted: true,
          use_smart_model: useSmartModel,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Bedrock analysis failed')
      onToast(`AWS Bedrock audit complete · Readiness ${data.tpa_audit?.claim_readiness_pct}%`)
      await onRefresh()
    } catch (err) {
      onToast(err.message || 'Analysis failed')
    } finally {
      setIsAnalyzing(false)
    }
  }

  async function resetEncounter() {
    if (!encounter) return
    const res = await fetch(`/api/encounters/${encounter.id}/reset`, { method: 'POST' })
    if (res.ok) {
      onToast(`Restored ${encounter.id} demo baseline`)
      await onRefresh()
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5 flex flex-col gap-4">
      <div ref={audioContainerRef} className="hidden" />

      {/* Header + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
            Step 1 · Real-Time Voice & Dictation
          </span>
          <h2 className="text-base sm:text-lg font-bold text-[#0F2942]">
            {encounter?.patient_name}{' '}
            <span className="text-xs font-medium text-slate-500">
              ({encounter?.age_sex} · {encounter?.city})
            </span>
          </h2>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setMode('patient_intake')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              mode === 'patient_intake'
                ? 'bg-white text-[#0F2942] shadow-sm'
                : 'text-slate-600 hover:text-[#0F2942]'
            }`}
          >
            Patient Triage
          </button>
          <button
            type="button"
            onClick={() => setMode('doctor_scribe')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              mode === 'doctor_scribe'
                ? 'bg-[#0F2942] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#0F2942]'
            }`}
          >
            Doctor Dictation
          </button>
        </div>
      </div>

      {/* Hey Koala Live Call Control Box */}
      <div
        className={`rounded-xl border p-3.5 transition ${
          callState === 'live'
            ? 'border-teal-500 bg-teal-50/70'
            : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                callState === 'live'
                  ? 'bg-teal-600 text-white animate-pulse'
                  : 'bg-[#0F2942] text-white'
              }`}
            >
              {callState === 'live' ? <Volume2 className="w-5 h-5" /> : <PhoneCall className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#0F2942]">
                  Hey Koala Voice Agent (Ishita)
                </span>
                {callState === 'live' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-600 text-white">
                    <Radio className="w-3 h-3" /> {agentSpeaking ? 'Speaking' : 'Listening'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Sarvam <span className="font-mono">saaras:v4</span> +{' '}
                <span className="font-mono">ishita_en_medical</span> · Bedrock Haiku 4.5
                {activeRoomName ? ` · ${activeRoomName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={noiseProvider}
              onChange={(e) => setNoiseProvider(e.target.value)}
              disabled={callState !== 'idle'}
              className="text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-2 font-medium text-slate-700"
              title="Noise cancellation mode passed to Hey Koala /webCall"
            >
              <option value="krisp_viva">Krisp Viva (Crowd Filter)</option>
              <option value="krisp">Krisp Standard</option>
              <option value="none">Raw Mic</option>
            </select>

            {callState === 'live' ? (
              <button
                type="button"
                onClick={stopHeyKoalaCall}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition whitespace-nowrap shrink-0"
              >
                <PhoneOff className="w-3.5 h-3.5" /> End Call
              </button>
            ) : (
              <button
                type="button"
                onClick={startHeyKoalaCall}
                disabled={callState === 'connecting'}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition whitespace-nowrap shrink-0"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                {callState === 'connecting' ? 'Connecting...' : 'Start Live Call'}
              </button>
            )}
          </div>
        </div>

        {!health?.livekit_url_configured && (
          <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 flex items-center justify-between text-[11px] text-amber-800 bg-amber-50/80 px-2.5 py-1.5 rounded-lg">
            <span>LiveKit server URL not set yet — click to paste wss:// URL for live audio.</span>
            <button
              type="button"
              onClick={onOpenLivekitModal}
              className="font-bold underline ml-2 shrink-0"
            >
              Set URL
            </button>
          </div>
        )}
      </div>

      {/* Patient Intake + Doctor Dictation Textarea */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-slate-700">
            {mode === 'patient_intake'
              ? 'Patient Pre-Triage Transcript (DPDP Consent + Symptoms)'
              : 'Doctor Post-Consult Voice Dictation'}
          </label>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleBrowserDictation}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition whitespace-nowrap shrink-0 ${
                speechListening
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {speechListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {speechListening ? 'Stop Mic' : 'Mic Dictate'}
            </button>

            {['OPD-104', 'OPD-105', 'OPD-106'].includes(encounter?.id) && (
              <button
                type="button"
                onClick={resetEncounter}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
                title="Reset case back to initial demo state"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </button>
            )}
          </div>
        </div>

        <textarea
          rows={5}
          value={mode === 'patient_intake' ? intakeText : transcriptText}
          onChange={(e) =>
            mode === 'patient_intake'
              ? setIntakeText(e.target.value)
              : setTranscriptText(e.target.value)
          }
          placeholder={
            mode === 'patient_intake'
              ? 'Speak or paste patient complaints, duration, and consent...'
              : 'Speak or dictate findings, vitals, lab tests, and cashless admission plan...'
          }
          className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-sm text-[#0F2942] focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
        />

        {/* Quick Triage Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
            <span className="text-slate-500 block text-[10px] uppercase font-semibold">Triage</span>
            <span
              className={`font-bold ${
                encounter?.intake?.triage_level === 'Emergency'
                  ? 'text-rose-700'
                  : encounter?.intake?.triage_level === 'Urgent'
                  ? 'text-amber-700'
                  : 'text-teal-700'
              }`}
            >
              {encounter?.intake?.triage_level || 'Routine'}
            </span>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
            <span className="text-slate-500 block text-[10px] uppercase font-semibold">Allergies</span>
            <span className="font-bold text-[#0F2942]">{encounter?.intake?.allergies || 'None'}</span>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
            <span className="text-slate-500 block text-[10px] uppercase font-semibold">DPDP Consent</span>
            <span
              className={`font-bold ${
                encounter?.dpdp_consent?.granted ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {encounter?.dpdp_consent?.granted ? 'Verified & Logged' : 'Pending'}
            </span>
          </div>
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={useSmartModel}
              onChange={(e) => setUseSmartModel(e.target.checked)}
              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            <span>
              Deep Audit Mode (<code className="font-mono">Claude Sonnet 5.5</code>)
            </span>
          </label>

          <button
            type="button"
            onClick={runBedrockAudit}
            disabled={isAnalyzing}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F2942] hover:bg-[#173a5c] disabled:opacity-60 text-white text-xs sm:text-sm font-bold shadow-sm transition"
          >
            <Sparkles className="w-4 h-4 text-teal-300" />
            {isAnalyzing ? 'Running AWS Bedrock Audit...' : 'Structure SOAP & Audit TPA Claim'}
          </button>
        </div>
      </div>
    </div>
  )
}
