import type { Timeline } from './script'

export const W = 1920
export const H = 1080

const C = {
  t950: '#04363b',
  t900: '#064f56',
  t800: '#0a6c74',
  t700: '#108e97',
  t600: '#18a0a8',
  t500: '#2bb3ba',
  t300: '#6cc9d0',
  t200: '#a8e3e6',
  t100: '#d6f1f2',
  t50: '#eff9f9',
  pearl: '#f6f4fd',
  ink: '#0b2f35',
  muted: '#557178',
  alert: '#ef6f5e',
  alertSoft: '#fde8e4',
  amber: '#f2b33d',
  ok: '#13a27d',
  okSoft: '#dcf4ec',
}

const DISPLAY = "'Hidophin', 'Outfit', sans-serif"
const SANS = "'Outfit', sans-serif"

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const prog = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3)
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const back = (x: number) => {
  const c1 = 1.70158
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2)
}
const lerp = (a: number, b: number, p: number) => a + (b - a) * p

type Ctx = CanvasRenderingContext2D

function text(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  o: { size: number; color?: string; weight?: number; font?: string; align?: CanvasTextAlign; alpha?: number; rise?: number; spacing?: number },
) {
  const alpha = o.alpha ?? 1
  if (alpha <= 0) return
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.fillStyle = o.color ?? '#fff'
  ctx.font = `${o.weight ?? 600} ${o.size}px ${o.font ?? SANS}`
  ctx.textAlign = o.align ?? 'left'
  ctx.textBaseline = 'alphabetic'
  if (o.spacing) ctx.letterSpacing = `${o.spacing}px`
  ctx.fillText(s, x, y + (o.rise ?? 0) * (1 - alpha))
  ctx.restore()
}

/** Animated reveal helper: fade + rise based on local time. */
function reveal(t: number, at: number, dur = 0.6) {
  return easeOut(prog(t, at, at + dur))
}

function rrect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number | number[], fill?: string | CanvasGradient, stroke?: string) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = 2
    ctx.stroke()
  }
}

function shadowCard(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill = '#fff') {
  ctx.save()
  ctx.shadowColor = 'rgba(4,54,59,0.35)'
  ctx.shadowBlur = 60
  ctx.shadowOffsetY = 24
  rrect(ctx, x, y, w, h, r, fill)
  ctx.restore()
}

export function plusMark(ctx: Ctx, cx: number, cy: number, r: number) {
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r)
  g.addColorStop(0, '#8EDDE2')
  g.addColorStop(1, '#18A0A8')
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = g
  ctx.fill()
  const s = r / 30
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'
  ctx.lineWidth = 3 * s
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.ellipse(cx, cy + 4 * s, 26 * s, 22 * s, 0, Math.PI * 1.08, Math.PI * 1.85)
  ctx.stroke()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 8.5 * s
  ctx.beginPath()
  ctx.moveTo(cx, cy - 15 * s)
  ctx.lineTo(cx, cy + 15 * s)
  ctx.moveTo(cx - 15 * s, cy)
  ctx.lineTo(cx + 15 * s, cy)
  ctx.stroke()
  ctx.restore()
}

function logo(ctx: Ctx, x: number, y: number, size: number, color = '#fff', alpha = 1) {
  ctx.save()
  ctx.globalAlpha *= alpha
  plusMark(ctx, x + size * 0.7, y - size * 0.32, size * 0.68)
  text(ctx, 'clinicavoice', x + size * 1.62, y, { size, color, font: DISPLAY })
  ctx.restore()
}

function check(ctx: Ctx, cx: number, cy: number, r: number, color: string, p = 1) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r * back(clamp(p)), 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = r * 0.28
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.globalAlpha *= clamp(p * 2 - 0.6)
  ctx.beginPath()
  ctx.moveTo(cx - r * 0.42, cy + r * 0.02)
  ctx.lineTo(cx - r * 0.1, cy + r * 0.34)
  ctx.lineTo(cx + r * 0.45, cy - r * 0.3)
  ctx.stroke()
  ctx.restore()
}

function cross(ctx: Ctx, cx: number, cy: number, r: number, p = 1) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r * back(clamp(p)), 0, Math.PI * 2)
  ctx.fillStyle = C.alert
  ctx.fill()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = r * 0.26
  ctx.lineCap = 'round'
  const k = r * 0.36
  ctx.beginPath()
  ctx.moveTo(cx - k, cy - k)
  ctx.lineTo(cx + k, cy + k)
  ctx.moveTo(cx + k, cy - k)
  ctx.lineTo(cx - k, cy + k)
  ctx.stroke()
  ctx.restore()
}

function rings(ctx: Ctx, cx: number, cy: number, r: number, t: number, alpha = 0.12) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(t * 0.05)
  for (let i = 0; i < 7; i++) {
    ctx.beginPath()
    ctx.arc(0, 0, r * (0.35 + i * 0.11), 0, Math.PI * 2)
    ctx.strokeStyle = `rgba(255,255,255,${alpha * (1 - i * 0.1)})`
    ctx.lineWidth = 2
    ctx.setLineDash(i % 2 ? [4, 14] : [])
    ctx.stroke()
  }
  ctx.restore()
}

function bgBanner(ctx: Ctx, t: number) {
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, C.t950)
  g.addColorStop(0.55, C.t800)
  g.addColorStop(1, C.t600)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  const rg = ctx.createRadialGradient(W * 0.85, H * 0.1, 0, W * 0.85, H * 0.1, W * 0.7)
  rg.addColorStop(0, 'rgba(108,201,208,0.5)')
  rg.addColorStop(1, 'rgba(108,201,208,0)')
  ctx.fillStyle = rg
  ctx.fillRect(0, 0, W, H)
  rings(ctx, -80, H / 2, 900, t)
  rings(ctx, W + 60, -60, 560, -t, 0.09)
}

function bgDark(ctx: Ctx, t: number) {
  ctx.fillStyle = '#022a2e'
  ctx.fillRect(0, 0, W, H)
  const rg = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, W * 0.6)
  rg.addColorStop(0, 'rgba(16,142,151,0.45)')
  rg.addColorStop(1, 'rgba(16,142,151,0)')
  ctx.fillStyle = rg
  ctx.fillRect(0, 0, W, H)
  rings(ctx, W / 2, H / 2, 1100, t, 0.06)
}

function bgLight(ctx: Ctx, t: number) {
  ctx.fillStyle = C.t50
  ctx.fillRect(0, 0, W, H)
  const rg = ctx.createRadialGradient(W * 0.1, H, 0, W * 0.1, H, W * 0.7)
  rg.addColorStop(0, 'rgba(168,227,230,0.9)')
  rg.addColorStop(1, 'rgba(168,227,230,0)')
  ctx.fillStyle = rg
  ctx.fillRect(0, 0, W, H)
  const rg2 = ctx.createRadialGradient(W, 0, 0, W, 0, W * 0.6)
  rg2.addColorStop(0, 'rgba(217,211,244,0.8)')
  rg2.addColorStop(1, 'rgba(217,211,244,0)')
  ctx.fillStyle = rg2
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.translate(W - 200, H + 100)
  ctx.rotate(t * 0.04)
  for (let i = 0; i < 6; i++) {
    ctx.beginPath()
    ctx.arc(0, 0, 260 + i * 90, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(16,142,151,0.08)'
    ctx.lineWidth = 2
    ctx.stroke()
  }
  ctx.restore()
}

function kicker(ctx: Ctx, s: string, x: number, y: number, a: number, color = C.t300, align: CanvasTextAlign = 'left') {
  text(ctx, s.toUpperCase(), x, y, { size: 26, color, weight: 700, spacing: 6, alpha: a, rise: 16, align })
}

function pill(ctx: Ctx, s: string, cx: number, cy: number, o: { size?: number; bg?: string; color?: string; alpha?: number; pad?: number }) {
  const size = o.size ?? 28
  ctx.save()
  ctx.globalAlpha *= o.alpha ?? 1
  ctx.font = `600 ${size}px ${SANS}`
  const w = ctx.measureText(s).width + (o.pad ?? 36) * 2
  const h = size * 2.1
  rrect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2, o.bg ?? '#fff')
  ctx.fillStyle = o.color ?? C.t900
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(s, cx, cy + 1)
  ctx.restore()
  return w
}

/* ------------------------------- Scenes -------------------------------- */

function scene1(ctx: Ctx, t: number, d: number) {
  bgDark(ctx, t)
  kicker(ctx, 'The hidden revenue leak', W / 2, 250, reveal(t, 0.2), C.t300, 'center')
  const p = easeOut(prog(t, 0.4, 2.4))
  const a = reveal(t, 0.3)
  const lo = Math.round(10 * p)
  const hi = Math.round(18 * p)
  ctx.save()
  const sc = lerp(0.9, 1, a)
  ctx.translate(W / 2, 560)
  ctx.scale(sc, sc)
  text(ctx, `${lo}–${hi}%`, 0, 0, { size: 300, weight: 800, align: 'center', alpha: a, color: '#fff' })
  ctx.restore()
  text(ctx, 'of insured revenue lost, every month', W / 2, 670, { size: 56, weight: 400, align: 'center', color: C.t100, alpha: reveal(t, 1.2), rise: 30 })
  const b = reveal(t, d * 0.55)
  pill(ctx, 'Not in the ICU  —  at the TPA desk', W / 2, 820, { size: 40, bg: C.alert, color: '#fff', alpha: b, pad: 44 })
  // strike the ICU hint
  text(ctx, '₹1–2 Lakh / month per hospital', W / 2, 935, { size: 30, weight: 500, align: 'center', color: C.t300, alpha: reveal(t, d * 0.65) })
}

function scene2(ctx: Ctx, t: number, d: number) {
  bgDark(ctx, t)
  const a = reveal(t, 0.1, 0.8)
  // claim card
  const x = 220
  const y = lerp(220, 170, a)
  ctx.save()
  ctx.globalAlpha = a
  shadowCard(ctx, x, y, 720, 740, 36)
  rrect(ctx, x, y, 720, 120, [36, 36, 0, 0], C.t900)
  text(ctx, 'Cashless Pre-Auth', x + 48, y + 64, { size: 38, weight: 700 })
  text(ctx, 'Star Health · IPD-2291 · Ramesh S., 52M', x + 48, y + 100, { size: 22, weight: 400, color: C.t200 })
  const rows: [string, boolean][] = [
    ['Admission notes', true],
    ['Baseline BP / Temp', false],
    ['NS1 / CBC lab report', false],
    ['Room-rent cap check', true],
    ['Patient consent', true],
  ]
  rows.forEach(([label, ok], i) => {
    const at = 0.6 + i * 0.45
    const ra = reveal(t, at, 0.4)
    const ry = y + 200 + i * 104
    ctx.save()
    ctx.globalAlpha *= ra
    rrect(ctx, x + 40, ry - 46, 640, 84, 20, ok ? C.t50 : C.alertSoft)
    text(ctx, label, x + 130, ry + 10, { size: 32, weight: 600, color: ok ? C.ink : '#b3412f' })
    if (ok) check(ctx, x + 88, ry - 4, 22, C.ok, prog(t, at, at + 0.4))
    else cross(ctx, x + 88, ry - 4, 22, prog(t, at, at + 0.4))
    if (!ok) text(ctx, 'MISSING', x + 650, ry + 8, { size: 22, weight: 700, color: C.alert, align: 'right', spacing: 3 })
    ctx.restore()
  })
  ctx.restore()
  // stamp
  const sAt = d * 0.42
  const sp = prog(t, sAt, sAt + 0.35)
  if (sp > 0) {
    ctx.save()
    ctx.translate(x + 380, y + 470)
    ctx.rotate(-0.2)
    const sc = lerp(2.4, 1, easeOut(sp))
    ctx.scale(sc, sc)
    ctx.globalAlpha = sp
    ctx.strokeStyle = C.alert
    ctx.lineWidth = 8
    rrect(ctx, -300, -70, 600, 140, 18, 'rgba(255,255,255,0.92)')
    ctx.stroke()
    text(ctx, 'CLAIM STALLED', 0, 26, { size: 72, weight: 800, color: C.alert, align: 'center', spacing: 4 })
    ctx.restore()
  }
  // consequences
  const items = [
    ['Claim stalls', 'Query from insurer, re-submission loop'],
    ['Bed stays blocked', '4–6 hour discharge delays'],
    ['Deduction lands', 'Post-discharge write-offs'],
  ]
  items.forEach(([h, s], i) => {
    const at = d * 0.5 + i * 0.7
    const ia = reveal(t, at)
    const iy = 380 + i * 200
    ctx.save()
    ctx.globalAlpha = ia
    ctx.translate(lerp(60, 0, ia), 0)
    ctx.beginPath()
    ctx.arc(1110, iy - 18, 14, 0, Math.PI * 2)
    ctx.fillStyle = C.alert
    ctx.fill()
    text(ctx, h, 1150, iy, { size: 64, font: DISPLAY })
    text(ctx, s, 1150, iy + 52, { size: 30, weight: 400, color: C.t200 })
    ctx.restore()
  })
}

function scene3(ctx: Ctx, t: number) {
  bgBanner(ctx, t)
  const p = prog(t, 0.1, 1.0)
  const cx = W / 2
  const cy = 400
  // pulse rings
  for (let i = 0; i < 3; i++) {
    const q = ((t * 0.6 + i / 3) % 1) * clamp(t - 0.6)
    ctx.beginPath()
    ctx.arc(cx, cy, 110 + q * 220, 0, Math.PI * 2)
    ctx.strokeStyle = `rgba(214,241,242,${0.5 * (1 - q)})`
    ctx.lineWidth = 4
    ctx.stroke()
  }
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((1 - easeOut(p)) * -1.4)
  ctx.scale(back(p), back(p))
  ctx.shadowColor = 'rgba(4,54,59,0.5)'
  ctx.shadowBlur = 60
  plusMark(ctx, 0, 0, 120)
  ctx.restore()
  const wa = reveal(t, 0.8, 0.8)
  text(ctx, 'clinicavoice', cx, 700, { size: 170, font: DISPLAY, align: 'center', alpha: wa, rise: 50 })
  text(ctx, 'Voice AI for Hospital TPA & Cashless Desks', cx, 800, { size: 50, weight: 500, align: 'center', color: C.t100, alpha: reveal(t, 1.5), rise: 30 })
  pill(ctx, 'No HMS Replacement  ·  20s Voice  ·  Slip & Lab OCR', cx, 900, { size: 28, alpha: reveal(t, 2.1) })
}

function scene4(ctx: Ctx, t: number, d: number) {
  bgLight(ctx, t)
  kicker(ctx, 'Step 1 · Capture', 160, 150, reveal(t, 0), C.t700)
  text(ctx, 'Speak 20 seconds. Or just upload.', 160, 240, { size: 76, font: DISPLAY, color: C.t900, alpha: reveal(t, 0.15), rise: 30 })

  // phone
  const pa = reveal(t, 0.4, 0.8)
  const px = 300
  const py = lerp(420, 330, pa)
  ctx.save()
  ctx.globalAlpha = pa
  shadowCard(ctx, px, py, 380, 680, 56, C.t950)
  rrect(ctx, px + 14, py + 14, 352, 652, 44, C.t900)
  rrect(ctx, px + 140, py + 30, 100, 22, 11, C.t950)
  text(ctx, 'Dr. Rao · Ward 3', px + 190, py + 120, { size: 26, weight: 500, align: 'center', color: C.t200 })
  const secs = Math.min(20, Math.floor(prog(t, 0.8, d - 1) * 20))
  text(ctx, `0:${String(secs).padStart(2, '0')}`, px + 190, py + 200, { size: 64, weight: 700, align: 'center' })
  // mic
  const mcx = px + 190
  const mcy = py + 340
  for (let i = 0; i < 2; i++) {
    const q = (t * 0.8 + i * 0.5) % 1
    ctx.beginPath()
    ctx.arc(mcx, mcy, 70 + q * 70, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(108,201,208,${0.35 * (1 - q)})`
    ctx.fill()
  }
  ctx.beginPath()
  ctx.arc(mcx, mcy, 70, 0, Math.PI * 2)
  ctx.fillStyle = C.t500
  ctx.fill()
  rrect(ctx, mcx - 16, mcy - 36, 32, 52, 16, '#fff')
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(mcx, mcy - 6, 30, 0.15 * Math.PI, 0.85 * Math.PI)
  ctx.moveTo(mcx, mcy + 24)
  ctx.lineTo(mcx, mcy + 40)
  ctx.stroke()
  // waveform
  for (let i = 0; i < 22; i++) {
    const h = 12 + Math.abs(Math.sin(t * 7 + i * 0.7) * Math.cos(t * 3 + i)) * 70
    rrect(ctx, px + 52 + i * 13, py + 500 - h / 2, 7, h, 4, i % 3 ? C.t300 : '#fff')
  }
  text(ctx, '"52M, fever 4 days, ?dengue..."', px + 190, py + 610, { size: 22, weight: 400, align: 'center', color: C.t100 })
  ctx.restore()

  // languages
  const langs = ['English', 'हिंदी → EN', 'ಕನ್ನಡ → EN', 'മലയാളം → EN']
  langs.forEach((l, i) => {
    pill(ctx, l, 860, 440 + i * 100, { size: 26, bg: '#fff', color: C.t800, alpha: reveal(t, 1 + i * 0.25) })
  })

  // slip + scan
  const sa = reveal(t, d * 0.45, 0.8)
  const sx = 1120
  const sy = lerp(420, 360, sa)
  ctx.save()
  ctx.globalAlpha = sa
  ctx.translate(sx + 300, sy + 300)
  ctx.rotate(0.04)
  ctx.translate(-(sx + 300), -(sy + 300))
  shadowCard(ctx, sx, sy, 600, 600, 24, '#fffdf6')
  text(ctx, 'Admission slip', sx + 40, sy + 70, { size: 30, weight: 700, color: C.ink })
  ctx.strokeStyle = '#5a6b7a'
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  for (let i = 0; i < 7; i++) {
    const ly = sy + 140 + i * 56
    const len = 380 + ((i * 97) % 140)
    ctx.beginPath()
    for (let k = 0; k <= len; k += 10) {
      const yy = ly + Math.sin(k * 0.09 + i) * 6
      if (k === 0) ctx.moveTo(sx + 40 + k, yy)
      else ctx.lineTo(sx + 40 + k, yy)
    }
    ctx.stroke()
  }
  // scan beam
  const bp = ((t - d * 0.45) * 0.6) % 1
  if (t > d * 0.45 + 0.4) {
    const by = sy + 20 + bp * 560
    const g = ctx.createLinearGradient(0, by - 60, 0, by)
    g.addColorStop(0, 'rgba(43,179,186,0)')
    g.addColorStop(1, 'rgba(43,179,186,0.45)')
    ctx.fillStyle = g
    ctx.fillRect(sx, by - 60, 600, 60)
    ctx.fillStyle = C.t500
    ctx.fillRect(sx, by, 600, 5)
  }
  ctx.restore()
  pill(ctx, 'Handwritten slip & lab PDF  →  OCR', sx + 300, 1010, { size: 26, bg: C.t700, color: '#fff', alpha: reveal(t, d * 0.55) })
}

function scene5(ctx: Ctx, t: number) {
  bgLight(ctx, t)
  kicker(ctx, 'Hey Koala · AWS Bedrock · Zespan Guardrails', W / 2, 150, reveal(t, 0), C.t700, 'center')
  text(ctx, 'Regional speech to audited claim.', W / 2, 245, { size: 76, font: DISPLAY, color: C.t900, align: 'center', alpha: reveal(t, 0.15), rise: 30 })
  const cards = [
    { title: 'English SOAP', tag: 'ABDM Format' },
    { title: 'ICD-10 & Audit', tag: 'AWS Bedrock' },
    { title: 'Zero Hallucination', tag: 'Zespan HITL' },
  ]
  const cw = 500
  const gap = 60
  const x0 = (W - (cw * 3 + gap * 2)) / 2
  cards.forEach((c, i) => {
    const at = 0.6 + i * 0.9
    const a = reveal(t, at, 0.7)
    const x = x0 + i * (cw + gap)
    const y = lerp(420, 340, a)
    ctx.save()
    ctx.globalAlpha = a
    shadowCard(ctx, x, y, cw, 600, 32)
    rrect(ctx, x, y, cw, 10, 5, [C.t600, C.t700, C.ok][i])
    text(ctx, c.tag.toUpperCase(), x + 40, y + 70, { size: 20, weight: 700, color: C.t600, spacing: 3 })
    text(ctx, c.title, x + 40, y + 125, { size: 46, weight: 700, color: C.ink })
    const lt = t - at - 0.4
    if (i === 0) {
      const rows = [
        ['S', 'Fever × 4 days, myalgia'],
        ['O', 'BP 118/76 · T 101.8°F'],
        ['A', 'Suspected dengue'],
        ['P', 'Admit · NS1, CBC'],
      ]
      rows.forEach(([k, v], j) => {
        const ra = clamp((lt - j * 0.25) / 0.3)
        const ry = y + 210 + j * 90
        ctx.save()
        ctx.globalAlpha *= ra
        rrect(ctx, x + 40, ry - 36, 56, 56, 14, C.t100)
        text(ctx, k, x + 68, ry + 2, { size: 28, weight: 800, color: C.t800, align: 'center' })
        text(ctx, v, x + 118, ry + 2, { size: 27, weight: 500, color: C.ink })
        ctx.restore()
      })
    } else if (i === 1) {
      const codes = [
        ['A90', 'Dengue fever'],
        ['R50.9', 'Fever, unspecified'],
        ['M79.1', 'Myalgia'],
      ]
      codes.forEach(([code, v], j) => {
        const ra = clamp((lt - j * 0.3) / 0.3)
        const ry = y + 220 + j * 110
        ctx.save()
        ctx.globalAlpha *= ra
        rrect(ctx, x + 40, ry - 44, 420, 88, 20, C.t50, C.t200)
        text(ctx, code, x + 70, ry + 12, { size: 34, weight: 800, color: C.t700 })
        text(ctx, v, x + 210, ry + 10, { size: 25, weight: 500, color: C.muted })
        ctx.restore()
      })
    } else {
      const ins = ['Star Health', 'HDFC ERGO', 'New India Assurance', 'IRDAI IPD rules']
      ins.forEach((v, j) => {
        const ra = clamp((lt - j * 0.3) / 0.3)
        const ry = y + 215 + j * 92
        ctx.save()
        ctx.globalAlpha *= ra
        check(ctx, x + 66, ry - 8, 22, C.ok, ra)
        text(ctx, v, x + 108, ry + 2, { size: 30, weight: 600, color: C.ink })
        ctx.restore()
      })
    }
    ctx.restore()
  })
}

function ring(ctx: Ctx, cx: number, cy: number, r: number, v: number, color: string) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineWidth = 44
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = 40
  ctx.beginPath()
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * v) / 100)
  ctx.stroke()
  ctx.restore()
}

function mix(a: string, b: string, p: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], p))).join(',')})`
}

function scene6(ctx: Ctx, t: number, d: number) {
  bgBanner(ctx, t)
  kicker(ctx, 'Step 3 · Guardrail & sign-off', 160, 150, reveal(t, 0))
  text(ctx, 'Missing proof, caught before submission.', 160, 240, { size: 72, font: DISPLAY, alpha: reveal(t, 0.15), rise: 30 })
  const rp = easeInOut(prog(t, d * 0.35, d * 0.8))
  const v = lerp(45, 95, rp)
  const color = rp < 0.5 ? mix(C.alert, C.amber, rp * 2) : mix(C.amber, C.ok, (rp - 0.5) * 2)
  const a = reveal(t, 0.3, 0.8)
  ctx.save()
  ctx.globalAlpha = a
  ring(ctx, 520, 650, 230, v, color)
  text(ctx, `${Math.round(v)}%`, 520, 680, { size: 130, weight: 800, align: 'center' })
  text(ctx, 'CLAIM READINESS', 520, 740, { size: 24, weight: 700, align: 'center', color: C.t100, spacing: 5 })
  ctx.restore()
  const list = ['Baseline vitals', 'NS1 / CBC lab', 'Patient consent', 'Doctor sign-off']
  list.forEach((l, i) => {
    const ia = reveal(t, 0.5 + i * 0.2)
    const flip = prog(t, d * 0.35 + i * ((d * 0.42) / 4), d * 0.35 + i * ((d * 0.42) / 4) + 0.35)
    const y = 440 + i * 120
    ctx.save()
    ctx.globalAlpha = ia
    rrect(ctx, 960, y - 52, 480, 96, 28, 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.2)')
    if (flip > 0) check(ctx, 1012, y - 4, 26, C.ok, flip)
    else cross(ctx, 1012, y - 4, 26, 1)
    text(ctx, l, 1062, y + 8, { size: 34, weight: 600 })
    ctx.restore()
  })
  // 1-tap phone
  const pa = reveal(t, d * 0.2, 0.7)
  const px = 1530
  const py = lerp(420, 380, pa)
  ctx.save()
  ctx.globalAlpha = pa
  shadowCard(ctx, px, py, 260, 500, 40, '#fff')
  text(ctx, 'RMO mobile', px + 130, py + 80, { size: 22, weight: 600, align: 'center', color: C.muted })
  text(ctx, 'IPD-2291', px + 130, py + 130, { size: 34, weight: 800, align: 'center', color: C.ink })
  const tapAt = d * 0.75
  const press = prog(t, tapAt, tapAt + 0.2)
  const done = t > tapAt + 0.2
  const bs = 1 - Math.sin(press * Math.PI) * 0.08
  ctx.save()
  ctx.translate(px + 130, py + 330)
  ctx.scale(bs, bs)
  rrect(ctx, -100, -50, 200, 100, 50, done ? C.ok : C.t700)
  text(ctx, done ? 'Signed' : 'Sign off', 0, 12, { size: 32, weight: 700, align: 'center' })
  ctx.restore()
  text(ctx, '1-tap · no laptop', px + 130, py + 450, { size: 20, weight: 500, align: 'center', color: C.muted })
  ctx.restore()
}

function scene7(ctx: Ctx, t: number) {
  bgDark(ctx, t)
  kicker(ctx, 'Why hospitals choose ClinicaVoice', W / 2, 200, reveal(t, 0), C.t300, 'center')
  const tiles = [
    ['<2 Min', 'pre-auth turnaround', 'Down from 25–45 mins'],
    ['13x ROI', 'pays for itself fast', '1 saved ₹26.5k claim = 13 mo'],
    ['4–6 Hrs', 'discharge beds freed', 'Zero surprise family bills'],
  ]
  const tw = 500
  const gap = 50
  const x0 = (W - (tw * 3 + gap * 2)) / 2
  tiles.forEach(([big, sub, note], i) => {
    const a = reveal(t, 0.3 + i * 0.55, 0.7)
    const x = x0 + i * (tw + gap)
    const y = lerp(380, 300, a)
    ctx.save()
    ctx.globalAlpha = a
    const g = ctx.createLinearGradient(x, y, x + tw, y + 420)
    g.addColorStop(0, 'rgba(43,179,186,0.35)')
    g.addColorStop(1, 'rgba(10,108,116,0.25)')
    rrect(ctx, x, y, tw, 420, 36, g, 'rgba(255,255,255,0.18)')
    check(ctx, x + 80, y + 90, 34, C.ok, prog(t, 0.6 + i * 0.55, 1.1 + i * 0.55))
    text(ctx, big, x + 50, y + 260, { size: 110, font: DISPLAY })
    text(ctx, sub, x + 50, y + 320, { size: 36, weight: 500, color: C.t100 })
    text(ctx, note, x + 50, y + 375, { size: 26, weight: 400, color: C.t300 })
    ctx.restore()
  })
  const badges = ['DPDP compliant', 'NHCX FHIR R4 packet', 'ABDM SOAP notes', 'Printable A4 PDF']
  const bAlpha = reveal(t, 2.4)
  let bx = 330
  badges.forEach((b) => {
    ctx.save()
    ctx.font = `600 28px ${SANS}`
    const w = ctx.measureText(b).width + 72
    ctx.restore()
    pill(ctx, b, bx + w / 2, 900, { size: 28, bg: 'rgba(255,255,255,0.1)', color: '#fff', alpha: bAlpha })
    bx += w + 30
  })
}

function scene8(ctx: Ctx, t: number) {
  bgBanner(ctx, t)
  const a = reveal(t, 0.1, 0.8)
  ctx.save()
  ctx.globalAlpha = a
  ctx.translate(W / 2, 300)
  ctx.scale(back(prog(t, 0.1, 0.9)), back(prog(t, 0.1, 0.9)))
  plusMark(ctx, 0, 0, 90)
  ctx.restore()
  text(ctx, 'clinicavoice', W / 2, 510, { size: 120, font: DISPLAY, align: 'center', alpha: reveal(t, 0.4), rise: 30 })
  text(ctx, 'Protect every insured rupee.', W / 2, 630, { size: 70, weight: 700, align: 'center', alpha: reveal(t, 0.9), rise: 30 })
  const ua = reveal(t, 1.6)
  ctx.save()
  const sc = 1 + Math.sin(t * 3) * 0.015 * ua
  ctx.translate(W / 2, 780)
  ctx.scale(sc, sc)
  pill(ctx, 'clinicavoice.nexusmod.works', 0, 0, { size: 46, alpha: ua, pad: 60, color: C.t800 })
  ctx.restore()
  text(ctx, '14-Day Hospital Trial  ·  From ₹1,999/mo  ·  Patients pay ₹0', W / 2, 920, { size: 34, weight: 500, align: 'center', color: C.t100, alpha: reveal(t, 2.2) })
}

const SCENES = [scene1, scene2, scene3, scene4, scene5, scene6, scene7, scene8]

function drawScene(ctx: Ctx, i: number, t: number, tl: Timeline) {
  const start = tl.starts[i]
  const end = i + 1 < tl.starts.length ? tl.starts[i + 1] : tl.total
  SCENES[i](ctx, Math.max(0, t - start), end - start)
}

export function drawFrame(ctx: Ctx, time: number, tl: Timeline) {
  const t = clamp(time, 0, tl.total)
  let i = 0
  while (i + 1 < tl.starts.length && t >= tl.starts[i + 1]) i++
  ctx.save()
  ctx.clearRect(0, 0, W, H)
  const local = t - tl.starts[i]
  const TR = 0.55
  if (i > 0 && local < TR) {
    drawScene(ctx, i - 1, t, tl)
    const p = easeInOut(local / TR)
    // circular wipe from the centre
    ctx.save()
    ctx.beginPath()
    ctx.arc(W / 2, H / 2, p * Math.hypot(W, H) * 0.55, 0, Math.PI * 2)
    ctx.clip()
    drawScene(ctx, i, t, tl)
    ctx.restore()
  } else {
    drawScene(ctx, i, t, tl)
  }
  // persistent brand + progress
  if (i !== 2 && i !== 7) {
    const light = i === 3 || i === 4
    logo(ctx, 70, 92, 36, light ? C.t900 : '#fff', 0.95)
  }
  ctx.fillStyle = 'rgba(255,255,255,0.15)'
  ctx.fillRect(0, H - 8, W, 8)
  ctx.fillStyle = C.t500
  ctx.fillRect(0, H - 8, (W * t) / tl.total, 8)
  // fade in/out of the whole spot
  const fade = Math.min(prog(t, 0, 0.5), 1 - prog(t, tl.total - 0.6, tl.total))
  if (fade < 1) {
    ctx.fillStyle = `rgba(2,42,46,${1 - fade})`
    ctx.fillRect(0, 0, W, H)
  }
  ctx.restore()
}

export async function loadFonts() {
  await Promise.all([
    document.fonts.load(`400 100px 'Hidophin'`, 'clinicavoice'),
    document.fonts.load(`600 100px 'Hidophin'`, 'clinicavoice'),
    ...[400, 500, 600, 700, 800].map((w) => document.fonts.load(`${w} 40px 'Outfit'`, 'Aa0₹')),
  ]).catch(() => {})
}
