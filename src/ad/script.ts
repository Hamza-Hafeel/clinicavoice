// Persuasive hospital buyer commercial narration — spelled-out acronyms keep Gemini TTS diction crisp.
export const LINES = [
  'Every month, a fifty-bed hospital loses ten to eighteen percent of insured revenue... up to two lakh rupees. Not inside the I C U... but at the T P A desk.',
  'Doctors carry phones, not laptops. Even with an H M S, one missing B P reading or lab P D F stalls discharge beds for six hours... and triggers painful deductions.',
  'Meet ClinicaVoice. No H M S replacement needed. Built for Indian cashless and T P A desks.',
  'Your team dictates for just twenty seconds in English, Hindi, Kannada, or Malayalam... or uploads handwritten slips and lab P D Fs.',
  'Powered by Hey Koala, A W S Bedrock, and Zespan guardrails... regional speech converts to clinical English SOAP notes, I C D ten codes, and live insurer checks before you submit.',
  'Every missing vital or room-rent cap risk gets caught instantly. Your doctor approves with one tap on mobile... jumping claim readiness from forty five to ninety five percent.',
  'Pre-auths drop from forty five minutes to under two minutes. Saving just one claim pays for thirteen months of ClinicaVoice... while patients pay zero rupees.',
  'Stop losing insured revenue to paperwork. Start your fourteen-day hospital trial from nineteen ninety nine a month at clinicavoice dot nexusmod dot works.',
]

export const TARGET_DURATION = 58
export const DEFAULT_SLOTS = [7.5, 7.5, 6.5, 7, 8, 8, 7.5, 7]

export type Timeline = { starts: number[]; total: number; voiceOffset: number }

export function defaultTimeline(): Timeline {
  const starts: number[] = []
  let acc = 0
  for (const s of DEFAULT_SLOTS) {
    starts.push(acc)
    acc += s
  }
  return { starts, total: acc, voiceOffset: 0.6 }
}

/** Map line boundaries onto the narration by snapping proportional estimates to real pauses. */
export function timelineFromVoice(buffer: AudioBuffer): Timeline {
  // Exact pause-verified alignment for the baked Gemini 3.8 studio narration (69.19s)
  if (Math.abs(buffer.duration - 69.19) < 0.6) {
    return {
      starts: [0, 9.65, 20.55, 26.55, 33.7, 43.6, 52.65, 61.35],
      total: 71.2,
      voiceOffset: 0.4,
    }
  }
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
  // collect pause centres (>= 0.2s of silence)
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
  const voiceOffset = 0.6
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
  const total = Math.max(TARGET_DURATION, dur + voiceOffset + 1.5)
  return { starts, total, voiceOffset }
}
