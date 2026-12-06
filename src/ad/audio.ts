import { LINES } from './script'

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

/** Generate the full narration with Gemini TTS. Returns raw 16-bit PCM + sample rate. */
export async function generateVoice(apiKey: string): Promise<{ pcm: Int16Array; rate: number }> {
  const prompt =
    'You are a top commercial voiceover narrator for healthcare technology in India. Read the following ad script in a crisp, confident, warm, persuasive voice with clear diction, ' +
    'and a short clean pause between paragraphs. Build energy cleanly toward the offer:\n\n' +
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
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } } },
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
