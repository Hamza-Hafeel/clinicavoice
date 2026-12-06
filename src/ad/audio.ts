import { LINES, type Timeline } from './script'

const MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts']

/** Decode raw PCM or RIFF/WAV bytes returned by Gemini TTS or static .wav files into Int16 PCM + sample rate. */
export function wavOrPcmToInt16(bytes: Uint8Array, mimeHint = ''): { pcm: Int16Array; rate: number } {
  const isRiff =
    bytes.length >= 44 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  if (isRiff) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const rate = view.getUint32(24, true) || 24000
    let offset = 12
    while (offset + 8 <= bytes.length) {
      const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
      const sz = view.getUint32(offset + 4, true)
      if (id === 'data') {
        const start = offset + 8
        const len = Math.min(sz, bytes.length - start)
        const sliced = bytes.slice(start, start + len)
        return { pcm: new Int16Array(sliced.buffer, 0, Math.floor(sliced.byteLength / 2)), rate }
      }
      offset += 8 + sz + (sz % 2)
    }
  }
  const rate = Number(/rate=(\d+)/.exec(mimeHint)?.[1] || 24000)
  const copy = bytes.slice()
  return { pcm: new Int16Array(copy.buffer, 0, Math.floor(copy.byteLength / 2)), rate }
}

/** Generate the full narration with Gemini TTS (trustworthy female voice Kore). Returns raw 16-bit PCM + sample rate. */
export async function generateVoice(apiKey: string): Promise<{ pcm: Int16Array; rate: number }> {
  const prompt =
    'You are a trustworthy, warm, confident female healthcare spokesperson narrating a crisp 52-second commercial for Indian hospital directors. ' +
    'Speak at a brisk, natural commercial pace with crystal-clear pronunciation and a brief pause between each line. Keep total duration around 52 seconds:\n\n' +
    LINES.join('\n\n')
  let lastErr = ''
  for (const model of MODELS) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
        },
      }),
    })
    if (!res.ok) {
      const j = await res.json().catch(() => null)
      lastErr = j?.error?.message || `HTTP ${res.status}`
      continue
    }
    const j = await res.json()
    const part = j?.candidates?.[0]?.content?.parts?.find((p: { inlineData?: unknown }) => p.inlineData)
    if (!part) {
      lastErr = 'No audio returned'
      continue
    }
    const mime: string = part.inlineData.mimeType || ''
    const bin = atob(part.inlineData.data)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return wavOrPcmToInt16(bytes, mime)
  }
  throw new Error(lastErr)
}

export async function loadBakedVoice(url = '/audio/promo-voice.wav'): Promise<{ pcm: Int16Array; rate: number } | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const buf = await res.arrayBuffer()
    return wavOrPcmToInt16(new Uint8Array(buf), 'audio/wav')
  } catch {
    return null
  }
}

export function pcmToBuffer(ctx: BaseAudioContext, pcm: Int16Array, rate: number) {
  const buf = ctx.createBuffer(1, pcm.length, rate)
  const ch = buf.getChannelData(0)
  for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768
  return buf
}

export function pcmToBase64(pcm: Int16Array) {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function base64ToPcm(b64: string) {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2))
}

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12)

/** Uplifting synthesized music bed: pad chords, soft arpeggio and a pulse that kicks in at the logo reveal. */
export function scheduleMusic(ctx: AudioContext, out: AudioNode, t0: number, total: number, kickFrom: number) {
  const now = ctx.currentTime
  const safe = (ts: number) => Math.max(now, ts)
  if (t0 + total <= now) return

  const master = ctx.createGain()
  const fadeInEnd = t0 + 1.5
  const fadeOutStart = t0 + total - 2.5
  if (now < fadeInEnd) {
    master.gain.setValueAtTime(Math.max(0, ((now - t0) / 1.5) * 0.22), now)
    master.gain.linearRampToValueAtTime(0.22, fadeInEnd)
  } else if (now < fadeOutStart) {
    master.gain.setValueAtTime(0.22, now)
  } else {
    const remFrac = Math.max(0, (t0 + total - now) / 2.5)
    master.gain.setValueAtTime(0.22 * remFrac, now)
  }
  if (fadeOutStart > now) {
    master.gain.setValueAtTime(0.22, fadeOutStart)
  }
  master.gain.linearRampToValueAtTime(0, Math.max(now + 0.05, t0 + total))

  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 2400
  master.connect(lp).connect(out)

  const bpm = 100
  const beat = 60 / bpm
  const bar = beat * 4
  // C - G - Am - F (in C major), root midi notes
  const chords = [
    [48, 55, 60, 64, 67],
    [43, 55, 59, 62, 67],
    [45, 57, 60, 64, 69],
    [41, 53, 57, 60, 65],
  ]
  const bars = Math.ceil(total / bar)
  for (let b = 0; b < bars; b++) {
    const start = t0 + b * bar
    const stopAt = start + bar + 0.3
    if (stopAt <= now) continue
    const chord = chords[b % 4]
    chord.forEach((n, i) => {
      const o = ctx.createOscillator()
      o.type = i === 0 ? 'sine' : 'triangle'
      o.frequency.value = midi(n)
      const g = ctx.createGain()
      const vol = i === 0 ? 0.22 : 0.07
      if (start >= now) {
        g.gain.setValueAtTime(0, start)
        g.gain.linearRampToValueAtTime(vol, start + 0.5)
      } else {
        g.gain.setValueAtTime(vol, now)
      }
      if (start + bar - 0.4 > now) g.gain.setValueAtTime(vol, start + bar - 0.4)
      g.gain.linearRampToValueAtTime(0, Math.max(now + 0.02, start + bar + 0.2))
      o.connect(g).connect(master)
      o.start(safe(start))
      o.stop(stopAt)
    })
    // arpeggio eighth notes
    const arp = [chord[2] + 12, chord[3] + 12, chord[4] + 12, chord[3] + 12]
    for (let k = 0; k < 8; k++) {
      const ts = start + k * (beat / 2)
      if (ts > t0 + total - 1 || ts + 0.4 <= now) continue
      const o = ctx.createOscillator()
      o.type = 'sine'
      o.frequency.value = midi(arp[k % 4])
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, safe(ts))
      g.gain.linearRampToValueAtTime(0.06, safe(ts + 0.01))
      g.gain.exponentialRampToValueAtTime(0.0008, Math.max(now + 0.05, ts + 0.35))
      o.connect(g).connect(master)
      o.start(safe(ts))
      o.stop(Math.max(now + 0.06, ts + 0.4))
    }
  }
  // soft kick pulse after the logo reveal
  for (let ts = t0 + kickFrom; ts < t0 + total - 2; ts += beat) {
    if (ts + 0.25 <= now) continue
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(120, safe(ts))
    o.frequency.exponentialRampToValueAtTime(40, Math.max(now + 0.04, ts + 0.18))
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.35, safe(ts))
    g.gain.exponentialRampToValueAtTime(0.001, Math.max(now + 0.05, ts + 0.22))
    o.connect(g).connect(master)
    o.start(safe(ts))
    o.stop(Math.max(now + 0.06, ts + 0.25))
  }
}

/** Crisp studio WebAudio sound effects synced to visual transitions, stamps, OCR scan, mobile tap & 95% success. */
export function scheduleSfx(ctx: AudioContext, out: AudioNode, t0: number, tl: Timeline) {
  const now = ctx.currentTime
  const sfxBus = ctx.createGain()
  sfxBus.gain.setValueAtTime(0.34, now)
  sfxBus.connect(out)

  // Shared short white-noise buffer for subtle air whooshes & paper stamp
  const noiseLen = Math.round(ctx.sampleRate * 0.45)
  const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate)
  const nd = noiseBuf.getChannelData(0)
  for (let i = 0; i < noiseLen; i++) nd[i] = Math.random() * 2 - 1

  const playTone = (at: number, fStart: number, fEnd: number, dur: number, vol = 0.2, type: OscillatorType = 'sine') => {
    if (at + dur <= now) return
    const safeAt = Math.max(now, at)
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(fStart, safeAt)
    if (fEnd !== fStart) o.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), safeAt + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, safeAt)
    g.gain.linearRampToValueAtTime(vol, safeAt + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0005, safeAt + dur)
    o.connect(g).connect(sfxBus)
    o.start(safeAt)
    o.stop(safeAt + dur + 0.02)
  }

  const playWhoosh = (at: number, fFrom = 420, fTo = 1600, dur = 0.38, vol = 0.12) => {
    if (at + dur <= now) return
    const safeAt = Math.max(now, at)
    const src = ctx.createBufferSource()
    src.buffer = noiseBuf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 1.8
    bp.frequency.setValueAtTime(fFrom, safeAt)
    bp.frequency.exponentialRampToValueAtTime(fTo, safeAt + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, safeAt)
    g.gain.linearRampToValueAtTime(vol, safeAt + dur * 0.45)
    g.gain.exponentialRampToValueAtTime(0.0005, safeAt + dur)
    src.connect(bp).connect(g).connect(sfxBus)
    src.start(safeAt)
    src.stop(safeAt + dur + 0.02)
  }

  const dur = (i: number) => (i + 1 < tl.starts.length ? tl.starts[i + 1] : tl.total) - tl.starts[i]

  // Transition air whooshes on every circular wipe
  for (let i = 1; i < tl.starts.length; i++) {
    playWhoosh(t0 + tl.starts[i] - 0.1, 350, 1500, 0.36, 0.11)
  }

  // Scene 1: deep alert thud when "Not in the ICU" badge drops
  playTone(t0 + tl.starts[0] + dur(0) * 0.55, 130, 52, 0.32, 0.32, 'sine')

  // Scene 2: sharp denial stamp impact ("CLAIM STALLED")
  const stampAt = t0 + tl.starts[1] + dur(1) * 0.42
  playTone(stampAt, 160, 48, 0.24, 0.36, 'triangle')
  playWhoosh(stampAt, 900, 280, 0.18, 0.22)

  // Scene 3: bright ClinicaVoice logo reveal glass chord
  const s3 = t0 + tl.starts[2] + 0.35
  ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
    playTone(s3 + idx * 0.09, freq, freq * 1.005, 0.9, 0.13, 'sine')
  })

  // Scene 4: subtle voice-record chime + cyan OCR scan shimmer
  playTone(t0 + tl.starts[3] + 0.7, 880, 1046.5, 0.16, 0.14, 'sine')
  playWhoosh(t0 + tl.starts[3] + dur(3) * 0.48, 700, 2600, 0.5, 0.1)

  // Scene 5: soft UI ticks as SOAP, ICD-10 & Audit cards slide in
  ;[0, 1, 2].forEach((k) => {
    playTone(t0 + tl.starts[4] + 0.65 + k * 0.85, 740 + k * 110, 880 + k * 110, 0.14, 0.12, 'triangle')
  })

  // Scene 6: 1-tap phone click + uplifting 95% Ready major chord
  const tapAt = t0 + tl.starts[5] + dur(5) * 0.74
  playTone(tapAt, 1400, 620, 0.08, 0.22, 'sine')
  ;[587.33, 739.99, 880, 1174.66].forEach((freq, idx) => {
    playTone(tapAt + 0.16 + idx * 0.07, freq, freq, 0.8, 0.15, 'sine')
  })

  // Scene 7: crisp ROI metric triad (<2 Min, 13x ROI, 4-6 Hrs)
  ;[0, 1, 2].forEach((k) => {
    playTone(t0 + tl.starts[6] + 0.35 + k * 0.55, 659.25 + k * 130, 659.25 + k * 130, 0.22, 0.13, 'sine')
  })

  // Scene 8: warm resolving commercial outro chord
  const s8 = t0 + tl.starts[7] + 0.45
  ;[523.25, 659.25, 783.99, 1318.51].forEach((freq, idx) => {
    playTone(s8 + idx * 0.08, freq, freq, 1.3, 0.12, 'sine')
  })
}
