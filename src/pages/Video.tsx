import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { base64ToPcm, generateVoice, loadBakedVoice, pcmToBase64, pcmToBuffer, scheduleMusic, scheduleSfx } from '../ad/audio'
import { drawFrame, H, loadFonts, W } from '../ad/render'
import { defaultTimeline, LINES, timelineFromVoice, type Timeline } from '../ad/script'
import { Icon, LinkButton, Logo, Pill } from '../components/ui'

const KEY_STORE = 'cv_gemini_key'
const VOICE_STORE = 'cv_voice_v2'

type Voice = { pcm: Int16Array; rate: number }

function pickMime() {
  const opts = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
  return opts.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || ''
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function loadCachedVoice(): Voice | null {
  try {
    const raw = localStorage.getItem(VOICE_STORE)
    if (!raw) return null
    const { rate, data } = JSON.parse(raw)
    return { pcm: base64ToPcm(data), rate }
  } catch {
    return null
  }
}

export default function VideoPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [apiKey, setApiKey] = useState(() => localStorage.getItem(KEY_STORE) || '')
  const [voice, setVoice] = useState<Voice | null>(loadCachedVoice)
  const [voiceSource, setVoiceSource] = useState<'studio' | 'custom' | 'loading'>(loadCachedVoice() ? 'custom' : 'loading')
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [voiceError, setVoiceError] = useState('')
  const [customOpen, setCustomOpen] = useState(false)
  const [timeline, setTimeline] = useState<Timeline>(defaultTimeline)
  const [mode, setMode] = useState<'idle' | 'playing' | 'recording'>('idle')
  const [time, setTime] = useState(0)
  const [download, setDownload] = useState<{ url: string; name: string } | null>(null)
  const [fontsReady, setFontsReady] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)

  // Automatically load baked Google Gemini 3.8 studio voiceover on mount
  useEffect(() => {
    if (voice) return
    let active = true
    loadBakedVoice('/audio/promo-voice.wav').then((baked) => {
      if (!active) return
      if (baked) {
        setVoice(baked)
        setVoiceSource('studio')
      } else {
        setVoiceSource('custom')
      }
    })
    return () => {
      active = false
    }
  }, [voice])

  useEffect(() => {
    if (!voice) return setTimeline(defaultTimeline())
    const ctx = new OfflineAudioContext(1, 1, voice.rate)
    setTimeline(timelineFromVoice(pcmToBuffer(ctx, voice.pcm, voice.rate)))
  }, [voice])

  useEffect(() => {
    loadFonts().then(() => setFontsReady(true))
  }, [])

  const paint = useCallback(
    (t: number) => {
      const ctx = canvasRef.current?.getContext('2d')
      if (ctx) drawFrame(ctx, t, timeline)
    },
    [timeline],
  )

  useEffect(() => {
    if (mode === 'idle') paint(time === 0 ? 4.4 : time)
  }, [paint, time, mode, fontsReady])

  useEffect(() => () => stopRef.current?.(), [])

  const activeScene = useMemo(() => {
    let i = 0
    while (i + 1 < timeline.starts.length && time >= timeline.starts[i + 1]) i++
    return i
  }, [time, timeline])

  async function onGenerate() {
    if (!apiKey.trim()) {
      setVoiceStatus('error')
      setVoiceError('Paste your Google Gemini API key first.')
      return
    }
    localStorage.setItem(KEY_STORE, apiKey.trim())
    setVoiceStatus('loading')
    setVoiceError('')
    try {
      const v = await generateVoice(apiKey.trim())
      setVoice(v)
      setVoiceSource('custom')
      try {
        localStorage.setItem(VOICE_STORE, JSON.stringify({ rate: v.rate, data: pcmToBase64(v.pcm) }))
      } catch {
        /* keep in memory */
      }
      setVoiceStatus('idle')
    } catch (e) {
      setVoiceStatus('error')
      setVoiceError(e instanceof Error ? e.message : 'Voice generation failed')
    }
  }

  function stop() {
    stopRef.current?.()
    stopRef.current = null
  }

  function run(record: boolean) {
    stop()
    const canvas = canvasRef.current
    if (!canvas) return
    const tl = timeline
    const actx = new AudioContext()
    const out = actx.createGain()
    const dest = actx.createMediaStreamDestination()
    out.connect(actx.destination)
    out.connect(dest)
    const startFrom = record ? 0 : time >= tl.total - 0.2 ? 0 : time
    const t0 = actx.currentTime + 0.15 - startFrom
    scheduleMusic(actx, out, t0, tl.total, tl.starts[2])
    scheduleSfx(actx, out, t0, tl)
    if (voice) {
      const src = actx.createBufferSource()
      src.buffer = pcmToBuffer(actx, voice.pcm, voice.rate)
      const vg = actx.createGain()
      vg.gain.value = 1.25
      src.connect(vg).connect(out)
      const vStart = t0 + tl.voiceOffset
      const offset = Math.max(0, actx.currentTime + 0.15 - vStart)
      src.start(Math.max(vStart, actx.currentTime + 0.15), offset)
    }

    let recorder: MediaRecorder | null = null
    const chunks: Blob[] = []
    const mime = pickMime()
    if (record) {
      setDownload(null)
      const stream = canvas.captureStream(30)
      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr))
      recorder = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 10_000_000, audioBitsPerSecond: 192_000 })
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      recorder.onstop = () => {
        const type = recorder?.mimeType || mime || 'video/webm'
        const blob = new Blob(chunks, { type })
        const ext = type.includes('mp4') ? 'mp4' : 'webm'
        const d = { url: URL.createObjectURL(blob), name: `ClinicaVoice-Hospital-Promo.${ext}` }
        setDownload(d)
        const a = document.createElement('a')
        a.href = d.url
        a.download = d.name
        a.click()
      }
      paint(0)
      recorder.start(1000)
    }

    let raf = 0
    let done = false
    const finish = () => {
      if (done) return
      done = true
      cancelAnimationFrame(raf)
      if (recorder && recorder.state !== 'inactive') recorder.stop()
      setTimeout(() => actx.close(), 300)
      setMode('idle')
    }
    const tick = () => {
      const t = actx.currentTime - t0
      paint(Math.max(0, t))
      setTime(Math.max(0, Math.min(t, tl.total)))
      if (t >= tl.total + (record ? 0.3 : 0)) return finish()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    stopRef.current = finish
    setMode(record ? 'recording' : 'playing')
  }

  const busy = mode !== 'idle'

  return (
    <div className="min-h-screen bg-teal-banner text-white">
      <header className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5 lg:px-8">
        <a href="/" aria-label="ClinicaVoice Home">
          <Logo light />
        </a>
        <div className="flex flex-wrap items-center gap-2.5">
          <LinkButton href="/#/app" size="sm" variant="white">
            <Icon name="mic" className="size-4" /> Live Demo
          </LinkButton>
          <LinkButton href="/#/login" size="sm" variant="outline" className="border-white/25 bg-white/10 text-white hover:bg-white/20">
            Start 14-Day Hospital Trial
          </LinkButton>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-8 px-5 pb-16 lg:grid-cols-[1fr_360px] lg:px-8">
        <section>
          <div className="flex flex-wrap items-center gap-2.5">
            <Pill tone="white">For Hospital Founders &amp; Medical Directors</Pill>
            {voice && (
              <span className="rounded-full bg-[#dcf4ec] px-3 py-1 text-xs font-semibold text-[#0c7a5d]">
                ● Gemini 3.8 Studio Narration Ready
              </span>
            )}
          </div>

          <h1 className="mt-3 font-display text-4xl leading-tight tracking-tight sm:text-5xl">
            Stop losing <span className="text-teal-100">₹1–2 Lakh / month</span> at the TPA desk
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-teal-50/85 sm:text-base">
            Watch the 55-second hospital overview with Google Gemini female narration &amp; studio sound effects — see how ClinicaVoice protects every insured rupee without replacing your HMS.
          </p>

          <div className="relative mt-6 overflow-hidden rounded-3xl bg-black shadow-[0_40px_80px_-30px_rgba(0,0,0,.7)] ring-1 ring-white/20">
            <canvas ref={canvasRef} width={W} height={H} className="block aspect-video w-full" />
            {mode === 'recording' && (
              <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/65 px-3.5 py-1.5 text-sm font-semibold backdrop-blur">
                <span className="size-2.5 animate-pulse rounded-full bg-alert" /> Rendering 1080p {fmt(time)} / {fmt(timeline.total)}
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center gap-4 rounded-2xl bg-white/10 p-3.5 ring-1 ring-white/15 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => (mode === 'playing' ? stop() : run(false))}
              disabled={mode === 'recording'}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-white text-teal-900 shadow-sm transition hover:bg-teal-50 disabled:opacity-40"
              aria-label={mode === 'playing' ? 'Pause' : 'Play'}
            >
              {mode === 'playing' ? (
                <svg viewBox="0 0 24 24" className="size-5" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" className="ml-0.5 size-5" fill="currentColor"><path d="M7 5.5v13a1 1 0 0 0 1.5.9l10.5-6.5a1 1 0 0 0 0-1.7L8.5 4.6A1 1 0 0 0 7 5.5Z" /></svg>
              )}
            </button>
            <input
              type="range"
              min={0}
              max={timeline.total}
              step={0.05}
              value={time}
              disabled={busy}
              onChange={(e) => setTime(Number(e.target.value))}
              className="w-full accent-teal-200"
              aria-label="Scrub timeline"
            />
            <span className="w-24 shrink-0 text-right text-sm tabular-nums text-teal-100">
              {fmt(time)} / {fmt(timeline.total)}
            </span>
          </div>
        </section>

        <aside className="space-y-5">
          {/* Why Hospitals Buy Card */}
          <div className="rounded-3xl bg-white p-6 text-ink shadow-[0_30px_60px_-30px_rgba(0,0,0,.6)]">
            <h2 className="text-lg font-bold text-teal-950">Why Hospitals Switch in 10 Mins</h2>
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-teal-950">
              <li className="flex items-start gap-2">
                <Icon name="check" className="mt-0.5 size-4 shrink-0 text-[#13a27d]" strokeWidth={3} />
                <span><strong>No HMS Replacement:</strong> Sits above Star Health, HDFC ERGO &amp; Medi Assist portals</span>
              </li>
              <li className="flex items-start gap-2">
                <Icon name="check" className="mt-0.5 size-4 shrink-0 text-[#13a27d]" strokeWidth={3} />
                <span><strong>Doctors Stay on Rounds:</strong> 20s EN/HI/KN/ML voice + 1-tap mobile lock</span>
              </li>
              <li className="flex items-start gap-2">
                <Icon name="check" className="mt-0.5 size-4 shrink-0 text-[#13a27d]" strokeWidth={3} />
                <span><strong>13× Instant ROI:</strong> Save 1 claim (₹26,500) = 13 months paid (₹1,999/mo · ₹0 to patients)</span>
              </li>
            </ul>
            <a
              href="/#/app"
              className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-teal-700 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
            >
              Try Live TPA Workspace <Icon name="arrow" className="size-4" />
            </a>
          </div>

          {/* Export Video + Baked Voice Info */}
          <div className="rounded-3xl bg-white p-6 text-ink shadow-[0_30px_60px_-30px_rgba(0,0,0,.6)]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-teal-950">Export Commercial</h2>
              <span className="rounded-full bg-[#dcf4ec] px-2.5 py-0.5 text-[11px] font-semibold text-[#0c7a5d]">
                {voice ? (voiceSource === 'studio' ? 'Gemini 3.8 Ready' : 'Custom Ready') : 'Loading audio…'}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              Includes Gemini 3.8 voiceover + music bed in 1080p ({Math.round(timeline.total)}s). Or download our pre-rendered MP4 directly below.
            </p>
            <button
              type="button"
              onClick={() => (mode === 'recording' ? stop() : run(true))}
              disabled={mode === 'playing'}
              className="mt-3.5 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-teal-900 text-sm font-semibold text-white transition hover:bg-teal-950 disabled:opacity-50"
            >
              {mode === 'recording' ? `Recording… ${Math.round((time / timeline.total) * 100)}% (stop)` : 'Record & Download in Browser'}
            </button>
            <a
              href="/audio/promo-voice.wav"
              download="ClinicaVoice-Gemini3.8-Narration.wav"
              className="mt-2.5 flex h-10 w-full items-center justify-center rounded-full border border-teal-200 text-xs font-semibold text-teal-900 hover:bg-teal-50"
            >
              Download Gemini Narration (.wav)
            </a>
            {download && (
              <a href={download.url} download={download.name} className="mt-2.5 flex h-10 w-full items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200 hover:bg-emerald-100">
                Save {download.name}
              </a>
            )}

            <button
              type="button"
              onClick={() => setCustomOpen((v) => !v)}
              className="mt-3 w-full text-center text-xs font-semibold text-teal-700 hover:underline"
            >
              {customOpen ? 'Hide custom voice key' : 'Regenerate narration with custom Gemini key'}
            </button>
            {customOpen && (
              <div className="mt-3 space-y-2 border-t border-teal-100 pt-3">
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Google Gemini API key"
                  className="h-10 w-full rounded-xl border border-teal-200 px-3 text-xs outline-none focus:border-teal-500"
                />
                <button
                  type="button"
                  onClick={onGenerate}
                  disabled={voiceStatus === 'loading' || busy}
                  className="h-9 w-full rounded-full bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {voiceStatus === 'loading' ? 'Generating Gemini 3.8 TTS…' : 'Regenerate Voice'}
                </button>
                {voiceStatus === 'error' && <p className="text-xs text-alert">{voiceError}</p>}
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-white/10 p-5 ring-1 ring-white/15">
            <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-teal-200">Synced Script</h2>
            <ol className="mt-3 space-y-1.5">
              {LINES.map((l, i) => (
                <li
                  key={i}
                  onClick={() => !busy && setTime(Math.min(timeline.total - 1, (timeline.starts[i] ?? 0) + (i === 0 ? 4.4 : 2.2)))}
                  className={`cursor-pointer rounded-xl px-3 py-2 text-xs leading-snug transition ${
                    i === activeScene ? 'bg-white/20 text-white font-medium' : 'text-teal-50/70 hover:bg-white/10'
                  }`}
                >
                  {l
                    .replace(/I C U/g, 'ICU')
                    .replace(/T P A/g, 'TPA')
                    .replace(/B P/g, 'BP')
                    .replace(/H M S/g, 'HMS')
                    .replace(/A W S/g, 'AWS')
                    .replace(/P D Fs/g, 'PDFs')
                    .replace(/P D F/g, 'PDF')
                    .replace(/I C D ten/g, 'ICD-10')}
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </main>
    </div>
  )
}
