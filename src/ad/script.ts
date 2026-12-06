// Tight ~55-second commercial voiceover script (spelled-out acronyms keep Gemini TTS diction sharp).
export const LINES = [
  'Hospitals lose ten to eighteen percent of insured revenue... up to two lakh rupees a month. Not in the I C U... at the T P A desk.',
  'Doctors carry phones, not laptops. Even with an H M S, one missing B P reading or lab PDF stalls beds six hours and triggers cuts.',
  'Meet ClinicaVoice. Zero H M S replacement. Built for Indian cashless desks.',
  'Speak twenty seconds in English, Hindi, Kannada, or Malayalam... or upload handwritten slips and lab P D Fs.',
  'Hey Koala, A W S Bedrock, and Zespan convert regional speech to English SOAP notes, I C D ten codes, and insurer audits before submission.',
  'Missing vitals or room-cap risks flag immediately. Doctors sign off in one tap on mobile... lifting readiness to ninety five percent.',
  'Pre-auths drop to under two minutes. Just one saved claim pays for thirteen months... while patients pay zero rupees.',
  'Stop losing claims to paperwork. Start your hospital trial at nineteen ninety nine a month at clinicavoice dot nexusmod dot works.',
]

export const TARGET_DURATION = 55
export const DEFAULT_SLOTS = [6.5, 7, 5.5, 6.5, 7.5, 7.5, 7, 7.5]

export type Timeline = { starts: number[]; total: number; voiceOffset: number }

export function defaultTimeline(): Timeline {
  const starts: number[] = []
  let acc = 0
  for (const s of DEFAULT_SLOTS) {
    starts.push(acc)
    acc += s
  }
  return { starts, total: acc, voiceOffset: 0.5 }
}

/** Map line boundaries onto the narration by snapping proportional estimates to real pauses. */
export function timelineFromVoice(buffer: AudioBuffer): Timeline {
  const data = buffer.getChannelData(0)
  const rate = buffer.sampleRate
  const win = Math.round(rate * 0.02)
  const rms: number[] = []
  for (let i = 0; i < data.length; i += win) {
    let s = 0
    const end = Math.min(data.length, i + win)
    for (let j = i; j < end; j++) s += data[j] * data[j]
    rms.push(Math.sqrt(s / (end - i)))
  }
  const peak = Math.max(...rms)
  const silent = rms.map((v) => v < peak * 0.04)
  const pauses: number[] = []
  let run = 0
  for (let i = 0; i <= silent.length; i++) {
    if (i < silent.length && silent[i]) run++
    else {
      if (run >= 10) pauses.push(((i - run / 2) * win) / rate)
      run = 0
    }
  }
  const dur = buffer.duration
  const chars = LINES.map((l) => l.length)
  const totalChars = chars.reduce((a, b) => a + b, 0)
  const voiceOffset = 0.5
  const starts = [0]
  let acc = 0
  let last = 0
  for (let i = 0; i < LINES.length - 1; i++) {
    acc += chars[i]
    const guess = (acc / totalChars) * dur
    let best = guess
    let bestD = Infinity
    for (const p of pauses) {
      const d = Math.abs(p - guess)
      if (p > last + 1.5 && d < bestD && d < 3) {
        best = p
        bestD = d
      }
    }
    last = best
    starts.push(best + voiceOffset)
  }
  const total = Math.max(TARGET_DURATION, dur + voiceOffset + 1.2)
  return { starts, total, voiceOffset }
}
