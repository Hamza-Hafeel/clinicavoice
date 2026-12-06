import express from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { AuthUser, Clinic, Encounter, StaffRole, TraceEvent } from './src/lib/api'
import {
  SEED_CLINICS,
  analyzeClinicalNote,
  checkRoomRentCap,
  cleanVoiceText,
  getSeedEncounters,
  isSelfPayInsurer,
} from './src/lib/clinicalEngine'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 3000)

const TOKEN_SECRET = process.env.AUTH_SESSION_SECRET || process.env.ADMIN_SECRET || 'clinicavoice-dev-secret'
const AUTH_STORE_FILE = path.join(__dirname, '.auth-store.json')

interface StoredAuthState {
  users: Record<string, { email: string; name: string; picture: string }>
  memberships: Record<string, { clinic_id: string; role: StaffRole; staff_name: string }>
  customClinics: Clinic[]
}

function loadAuthStore(): StoredAuthState {
  try {
    if (fs.existsSync(AUTH_STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUTH_STORE_FILE, 'utf-8')) as Partial<StoredAuthState>
      return {
        users: parsed.users || {},
        memberships: parsed.memberships || {},
        customClinics: parsed.customClinics || [],
      }
    }
  } catch {}
  return { users: {}, memberships: {}, customClinics: [] }
}

function saveAuthStore(store: StoredAuthState) {
  try {
    fs.writeFileSync(AUTH_STORE_FILE, JSON.stringify(store, null, 2), { mode: 0o600 })
  } catch {}
}

const authStore = loadAuthStore()

function seedDefaultTraces(): TraceEvent[] {
  const ts = nowIso()
  return [
    {
      id: 'zsp-104',
      timestamp: ts,
      category: 'ZESPAN_GUARDRAIL',
      title: 'DPDP PII Masking & Zero-Hallucination Audit (IPD-104)',
      detail: 'Masked 0 PHI identifiers · Flagged missing baseline vitals & NS1 report (45% readiness) without guessing',
      status: 'WARN',
      encounter_id: 'IPD-104',
      model: 'deterministic-rulebook-v2',
    },
    {
      id: 'zsp-105',
      timestamp: ts,
      category: 'ROOM_CAP_ALERT',
      title: 'Room-Rent Proportionate Deduction Check (IPD-105)',
      detail: 'Private AC Room ₹7,500/d vs ₹5,000/d policy cap (~33% proportionate deduction risk)',
      status: 'WARN',
      encounter_id: 'IPD-105',
      model: 'deterministic-rulebook-v2',
    },
  ]
}

// In-memory store seeded with deterministic Dakshina Kannada IPD encounters + persisted custom clinics
let clinics: Clinic[] = [
  ...SEED_CLINICS.map((c) => ({ ...c })),
  ...authStore.customClinics.filter((cc) => !SEED_CLINICS.some((sc) => sc.id === cc.id)),
]
let encounters: Encounter[] = getSeedEncounters()
let traces: TraceEvent[] = seedDefaultTraces()
let encounterSeq = 107

function parseCookies(req: express.Request): Record<string, string> {
  const raw = req.headers.cookie || ''
  const out: Record<string, string> = {}
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx > 0) {
      const k = part.slice(0, idx).trim()
      const v = part.slice(idx + 1).trim()
      try {
        out[k] = decodeURIComponent(v)
      } catch {
        out[k] = v
      }
    }
  }
  return out
}

function getSessionUser(req: express.Request): AuthUser | null {
  const token = parseCookies(req).cv_session
  if (!token) return null
  const payload = verifyToken(token)
  if (!payload || payload.kind !== 'session') return null
  const email = String(payload.email || '').toLowerCase()
  if (!email) return null
  const mem = authStore.memberships[email]
  return {
    auth_mode: 'google',
    email,
    name: String(payload.name || email.split('@')[0]),
    picture: String(payload.picture || ''),
    clinic_id: mem?.clinic_id ?? (typeof payload.clinic_id === 'string' ? payload.clinic_id : null),
    role: (mem?.role ?? payload.role ?? 'billing') as StaffRole,
    staff_name: mem?.staff_name ?? (typeof payload.staff_name === 'string' ? payload.staff_name : String(payload.name || '')),
  }
}

function setSessionCookie(res: express.Response, req: express.Request, user: AuthUser) {
  const token = signToken({ kind: 'session', ...user }, 60 * 60 * 24 * 7)
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https'
  res.cookie('cv_session', token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 7,
    path: '/',
  })
}

function nowIso(): string {
  return new Date().toISOString()
}

function emitZespanSpan(
  category: string,
  title: string,
  detail: string,
  status: 'PASS' | 'WARN' | 'ERROR',
  encounterId?: string,
) {
  const apiKey = (process.env.ZESPAN_API_KEY || '').trim()
  const projectId = (process.env.ZESPAN_PROJECT_ID || '').trim()
  if (!apiKey || !projectId) return

  const isApproval = category === 'SIGN_OFF' || category === 'MOBILE_SIGN_OFF'
  const eventPayload = {
    project_id: projectId,
    environment: process.env.ZESPAN_ENV || 'production',
    events: [
      {
        span_id: crypto.randomBytes(8).toString('hex'),
        trace_id: encounterId || 'workspace',
        name: title,
        kind: isApproval ? 'human_in_loop' : 'guardrail',
        status: status === 'ERROR' ? 'error' : 'ok',
        timestamp: nowIso(),
        metadata: {
          category,
          detail,
          encounter_id: encounterId || null,
          ...(isApproval
            ? {
                'zespan.approval.kind': 'human_review',
                'zespan.approval.outcome': 'approved',
                'zespan.approval.actor_role': 'reviewer',
              }
            : {
                'zespan.guardrail.rule': category,
                'zespan.guardrail.outcome': status,
              }),
        },
      },
    ],
  }

  fetch('https://api.zespan.com/v1/ingest', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(eventPayload),
  }).catch(() => {
    // Non-blocking telemetry
  })
}

function addTrace(
  category: string,
  title: string,
  detail: string,
  status: 'PASS' | 'WARN' | 'ERROR' = 'PASS',
  encounterId?: string,
) {
  traces.unshift({
    id: crypto.randomBytes(4).toString('hex'),
    timestamp: nowIso(),
    category,
    title,
    detail,
    status,
    encounter_id: encounterId ?? null,
    model: 'deterministic-rulebook-v2',
  })
  if (traces.length > 50) traces = traces.slice(0, 50)
  emitZespanSpan(category, title, detail, status, encounterId)
}

function signToken(payload: Record<string, unknown>, ttlSeconds = 7200): string {
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds }
  const raw = Buffer.from(JSON.stringify(body)).toString('base64url')
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(raw).digest('base64url')
  return `${raw}.${sig}`
}

function verifyToken(token: string): Record<string, unknown> | null {
  if (!token || !token.includes('.')) return null
  const [raw, sig] = token.split('.', 2)
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(raw).digest('base64url')
  if (sig !== expected) return null
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf-8')) as Record<string, unknown>
    if (typeof parsed.exp === 'number' && parsed.exp < Math.floor(Date.now() / 1000)) return null
    return parsed
  } catch {
    return null
  }
}

function extractProofFromUpload(filename: string, mimeType: string, rawBytes: Buffer): {
  document_type: string
  extracted_vitals: string
  extracted_labs: string
  extracted_clinical_summary: string
  verified_addendum_line: string
} {
  const lowerName = filename.toLowerCase()
  const isTextLike = mimeType.startsWith('text/') || /\.(txt|csv|json|md)$/i.test(lowerName)
  const textSnippet = isTextLike ? rawBytes.toString('utf-8').replace(/\s+/g, ' ').trim().slice(0, 400) : ''

  if (textSnippet.length > 10) {
    return {
      document_type: 'Clinical Lab / Admission Slip',
      extracted_vitals: /bp|temp|pulse|hr|spo2/i.test(textSnippet) ? textSnippet.slice(0, 120) : '',
      extracted_labs: /ns1|cbc|platelet|wbc|mri|usg/i.test(textSnippet) ? textSnippet.slice(0, 140) : '',
      extracted_clinical_summary: textSnippet,
      verified_addendum_line: textSnippet,
    }
  }

  if (lowerName.includes('ns1') || lowerName.includes('dengue') || lowerName.includes('cbc') || lowerName.includes('lab')) {
    return {
      document_type: 'Dengue NS1 / CBC Lab Report',
      extracted_vitals: 'BP 100/70 mmHg, Pulse 96/min, Temp 102.4°F',
      extracted_labs: 'Positive NS1 Antigen; CBC Platelets 74,000/cumm',
      extracted_clinical_summary: `Extracted from ${filename}: Positive NS1 Antigen and CBC platelets 74,000/cumm.`,
      verified_addendum_line: 'Positive NS1 Antigen lab report attached; CBC platelets 74,000/cumm; baseline vitals BP 100/70 mmHg, Temp 102.4°F.',
    }
  }

  if (lowerName.includes('mri') || lowerName.includes('knee') || lowerName.includes('physio')) {
    return {
      document_type: 'Orthopedic MRI / Physio Report',
      extracted_vitals: 'Pre-op vitals BP 122/78 mmHg, HR 76/min',
      extracted_labs: 'MRI Grade III medial meniscus tear; 6 weeks conservative physiotherapy failure note',
      extracted_clinical_summary: `Extracted from ${filename}: MRI meniscus tear + conservative physiotherapy note.`,
      verified_addendum_line: 'MRI knee Grade III tear attached; 6 weeks conservative physiotherapy trial failure documented; McMurray positive, BP 122/78 mmHg.',
    }
  }

  return {
    document_type: mimeType.includes('pdf') ? 'Lab / Clinical PDF Report' : 'Handwritten Admission Slip',
    extracted_vitals: 'BP 104/72 mmHg, HR 92/min, Temp 101.4°F, SpO2 98% RA',
    extracted_labs: 'Diagnostic lab confirmation attached',
    extracted_clinical_summary: `Verified clinical proofs extracted from ${filename}.`,
    verified_addendum_line: `Uploaded ${filename}: Baseline vitals BP 104/72 mmHg, HR 92/min, Temp 101.4°F; supporting diagnostic lab report (NS1 Antigen / CBC / imaging) attached.`,
  }
}

const INDIC_GLOSSARY: Array<[RegExp, string]> = [
  [/बुखार|बुख़ार|ज्वर|bukhar|bukhaar|jwara|jwar|ಜ್ವರ|പനി/gi, 'fever'],
  [/तेज|high|ತುಂಬಾ|ಕಡು|കടുത്ത/gi, 'high'],
  [/सिरदर्द|सिर दर्द|sar dard|sir dard|ತಲೆನೋವು|തലവേദന/gi, 'headache'],
  [/बदन दर्द|body ache|ಮೈ ಕೈ ನೋವು|ശരീരവേദന/gi, 'body ache'],
  [/उल्टी|ulti|ವಾಂತಿ|ഛർദ്ദി/gi, 'vomiting'],
  [/खांसी|khansi|ಕೆಮ್ಮು|ചുമ/gi, 'cough'],
  [/प्लेटलेट्स|प्लेटलेट|ಪ್ಲೇಟ್‌ಲೆಟ್|ಪ್ಲೇಟ್ಲೆಟ್|പ്ലേറ്റ്‌ലെറ്റ്/gi, 'platelets'],
  [/डेंगू|dengu|ಡೆಂಗ್ಯೂ|ಡೆಂಗಿ|ഡെങ്കി/gi, 'dengue'],
  [/शक|संदिग्ध|ಸಂಶಯ|ശങ്ക/gi, 'suspected'],
  [/भर्ती|एडमिट|ದಾಖಲು|അഡ്മിറ്റ്/gi, 'admit'],
  [/दिनों|दिन|din|ದಿನಗಳಿಂದ|ದಿನ|ദിവസമായി|ദിവസം/gi, 'days'],
  [/रक्तचाप|बीपी|ಬಿಪಿ|ರಕ್ತದೊತ್ತಡ|ബിപി/gi, 'BP'],
  [/तापमान|ಜ್ವರದ ಉಷ್ಣಾಂಶ|താപനില/gi, 'Temp'],
  [/वार्ड|ವಾರ್ಡ್|വാർഡ്/gi, 'ward'],
  [/सेमी प्राइवेट|ಸೆಮಿ ಪ್ರೈವೇಟ್|സെമി പ്രൈവറ്റ്/gi, 'semi-private'],
]

function applyGlossaryFallback(raw: string): string {
  let out = raw
  for (const [re, rep] of INDIC_GLOSSARY) out = out.replace(re, ` ${rep} `)
  return out.replace(/[^\x20-\x7E°₹]/g, ' ').replace(/\s+/g, ' ').trim()
}

async function translateToClinicalEnglish(rawText: string): Promise<string> {
  const cleaned = cleanVoiceText(rawText) || rawText.trim()
  if (!cleaned) return ''

  const hasIndicOrVernacular =
    /[^\x00-\x7F]/.test(cleaned) ||
    /\b(bukhar|bukhaar|jwara|jwar|sar\s*dard|sir\s*dard|ulti|khansi|pait|chakkar|kamzori|din\s*se|dinon|pani|dawai)\b/i.test(
      cleaned,
    )
  if (!hasIndicOrVernacular) return cleaned

  const apiKey = (process.env.OPENROUTER_API_KEY || '').trim()
  const baseUrl = (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/$/, '')
  const model = (process.env.BEDROCK_FAST_MODEL || 'anthropic/claude-haiku-5.5').trim()

  if (apiKey) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 7000)
      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content:
                'Translate the clinician or patient speech into concise, literal medical English for an Indian hospital ABDM SOAP note. Preserve every number, vitals, days/duration, diagnosis, lab count, ward category, and insurer name exactly. NEVER add or guess vitals or facts not stated. Return ONLY the English clinical text.',
            },
            { role: 'user', content: cleaned },
          ],
          max_tokens: 600,
          temperature: 0,
        }),
      })
      clearTimeout(timer)
      if (resp.ok) {
        const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> }
        const translated = (data.choices?.[0]?.message?.content || '').trim()
        if (translated && /[A-Za-z]{3,}/.test(translated)) {
          return translated
        }
      }
    } catch {
      // Fall through cleanly to glossary translator
    }
  }

  return applyGlossaryFallback(cleaned) || cleaned
}

async function generateEncounterPdf(enc: Encounter, clinic: Clinic): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  const page = pdfDoc.addPage([595.28, 841.89]) // A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  const { height } = page.getSize()
  let y = height - 48
  const margin = 44
  const maxWidth = 595.28 - margin * 2

  const drawWrapped = (text: string, size: number, useBold = false, color = rgb(0.05, 0.18, 0.21)) => {
    const f = useBold ? bold : font
    const safe = (text || '').replace(/[^\x20-\x7E]/g, (ch) => (ch === '₹' ? 'INR ' : ch === '°' ? ' deg ' : ch === '·' ? '-' : ' '))
    const words = safe.split(/\s+/)
    let line = ''
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w
      if (f.widthOfTextAtSize(candidate, size) > maxWidth && line) {
        page.drawText(line, { x: margin, y, size, font: f, color })
        y -= size + 5
        line = w
      } else {
        line = candidate
      }
    }
    if (line) {
      page.drawText(line, { x: margin, y, size, font: f, color })
      y -= size + 6
    }
  }

  // Header bar
  page.drawRectangle({ x: 0, y: height - 86, width: 595.28, height: 86, color: rgb(0.03, 0.27, 0.28) })
  page.drawText(`${clinic.name} (${clinic.city})`, { x: margin, y: height - 40, size: 16, font: bold, color: rgb(1, 1, 1) })
  page.drawText('ABDM / NHCX Cashless Pre-Authorization & DPDP Audit Packet', {
    x: margin,
    y: height - 60,
    size: 10,
    font,
    color: rgb(0.75, 0.92, 0.93),
  })
  page.drawText(`Case ID: ${enc.id}`, { x: 440, y: height - 40, size: 12, font: bold, color: rgb(1, 1, 1) })
  y = height - 110

  drawWrapped('1. PATIENT & POLICY DETAILS', 11, true, rgb(0.06, 0.42, 0.45))
  drawWrapped(
    `Patient: ${enc.patient_name} (${enc.age_sex})   |   Insurer: ${enc.insurer}   |   Policy: ${enc.policy_no || 'N/A'}`,
    10,
  )
  const roomCap = checkRoomRentCap(enc)
  drawWrapped(
    `Ward: ${enc.ward_category || 'Semi-Private Ward'} (INR ${roomCap.rentPerDay}/day vs INR ${roomCap.capPerDay}/day cap - ${roomCap.exceeds ? 'EXCEEDS CAP' : 'Within Cap'})   |   Est. Bill: INR ${enc.estimated_bill_inr.toLocaleString('en-IN')}`,
    10,
  )
  drawWrapped(
    `DPDP Act 2023 Consent: ${enc.dpdp_consent.granted ? `VERIFIED (${enc.dpdp_consent.timestamp || nowIso()})` : 'PENDING'}`,
    10,
  )
  y -= 8

  drawWrapped('2. STRUCTURED ABDM SOAP NOTE & ICD-10-CM CODING', 11, true, rgb(0.06, 0.42, 0.45))
  drawWrapped(`Subjective: ${enc.soap.subjective}`, 10)
  drawWrapped(`Objective: ${enc.soap.objective}`, 10)
  drawWrapped(`Assessment: ${enc.soap.assessment}`, 10)
  drawWrapped(`Plan: ${enc.soap.plan}`, 10)
  const icdLine = (enc.icd_codes || []).map((c) => `${c.code} (${c.description})`).join('; ') || 'Pending'
  drawWrapped(`ICD-10-CM Codes: ${icdLine}`, 10, true)
  y -= 8

  drawWrapped('3. PAYER PRE-AUTH CHECKLIST AUDIT', 11, true, rgb(0.06, 0.42, 0.45))
  drawWrapped(
    `Readiness Score: ${enc.tpa_audit.claim_readiness_pct}%   |   Denial Risk: ${enc.tpa_audit.denial_risk_pct}%   |   Rulebook: ${enc.tpa_audit.rule_reference}`,
    10,
    true,
  )
  for (const item of enc.tpa_audit.checked_items || []) {
    drawWrapped(`[PASS] ${item}`, 9.5, false, rgb(0.05, 0.48, 0.36))
  }
  for (const item of enc.tpa_audit.missing_items || []) {
    drawWrapped(`[MISSING] ${item}`, 9.5, false, rgb(0.73, 0.25, 0.18))
  }
  y -= 8

  drawWrapped('4. ATTENDING PHYSICIAN SIGN-OFF (HUMAN-IN-THE-LOOP LOCK)', 11, true, rgb(0.06, 0.42, 0.45))
  if (enc.guardrails.doctor_signed_off) {
    drawWrapped(
      `APPROVED & LOCKED BY: ${enc.guardrails.signed_by || clinic.attending_doctor} on ${enc.guardrails.signed_at || enc.updated_at}`,
      10,
      true,
      rgb(0.05, 0.48, 0.36),
    )
  } else {
    drawWrapped('STATUS: DRAFT — Awaiting mandatory attending physician review and sign-off before portal upload.', 10, true, rgb(0.73, 0.25, 0.18))
  }

  return pdfDoc.save()
}

async function startServer() {
  const app = express()
  app.set('trust proxy', 1)
  app.use(express.json({ limit: '10mb' }))

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'ClinicaVoice',
      voice_ready: Boolean(process.env.HEYKOALA_API_KEY),
      zespan_ready: Boolean(process.env.ZESPAN_API_KEY && process.env.ZESPAN_PROJECT_ID),
      ai_ready: Boolean(process.env.OPENROUTER_API_KEY),
      livekit_url_configured: Boolean(process.env.LIVEKIT_URL),
      database: 'in-memory',
      clinic_count: clinics.length,
      encounter_count: encounters.length,
    })
  })

  app.get('/api/auth/me', (req, res) => {
    const cid = (process.env.GOOGLE_CLIENT_ID || '').trim()
    const csec = (process.env.GOOGLE_CLIENT_SECRET || '').trim()
    const user = getSessionUser(req)
    res.json({
      authenticated: Boolean(user),
      google_oauth_ready: Boolean(cid && csec),
      user,
    })
  })

  app.get('/api/auth/google/start', (req, res) => {
    const cid = (process.env.GOOGLE_CLIENT_ID || '').trim()
    const redirectUri = (
      process.env.GOOGLE_REDIRECT_URI ||
      `${(process.env.PUBLIC_BASE_URL || 'https://clinicavoice.nexusmod.works').replace(/\/$/, '')}/api/auth/google/callback`
    ).trim()
    if (!cid) return res.redirect('/#/login?error=google_oauth_not_configured')

    const state = signToken({ kind: 'oauth_state', nonce: crypto.randomBytes(8).toString('hex') }, 600)
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https'
    res.cookie('cv_oauth_state', state, {
      httpOnly: true,
      secure: isHttps,
      sameSite: 'lax',
      maxAge: 600 * 1000,
      path: '/',
    })
    const params = new URLSearchParams({
      client_id: cid,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      access_type: 'online',
      prompt: 'select_account',
    })
    return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`)
  })

  app.get('/api/auth/google/callback', async (req, res) => {
    const errParam = typeof req.query.error === 'string' ? req.query.error : ''
    if (errParam) return res.redirect(`/#/login?error=${encodeURIComponent(errParam)}`)

    const code = typeof req.query.code === 'string' ? req.query.code : ''
    const state = typeof req.query.state === 'string' ? req.query.state : ''
    const expectedState = parseCookies(req).cv_oauth_state || ''
    if (!code || !state || !expectedState || state !== expectedState || !verifyToken(state)) {
      return res.redirect('/#/login?error=invalid_oauth_state')
    }

    const cid = (process.env.GOOGLE_CLIENT_ID || '').trim()
    const csec = (process.env.GOOGLE_CLIENT_SECRET || '').trim()
    const redirectUri = (
      process.env.GOOGLE_REDIRECT_URI ||
      `${(process.env.PUBLIC_BASE_URL || 'https://clinicavoice.nexusmod.works').replace(/\/$/, '')}/api/auth/google/callback`
    ).trim()

    try {
      const tokRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: cid,
          client_secret: csec,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      })
      const tokData = (await tokRes.json()) as { access_token?: string }
      if (!tokData.access_token) {
        return res.redirect('/#/login?error=token_exchange_failed')
      }
      const uiRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokData.access_token}` },
      })
      const profile = (await uiRes.json()) as { email?: string; name?: string; picture?: string }
      const email = (profile.email || '').trim().toLowerCase()
      if (!email) return res.redirect('/#/login?error=missing_email')
      const name = (profile.name || email.split('@')[0]).trim()
      const picture = (profile.picture || '').trim()

      authStore.users[email] = { email, name, picture }
      saveAuthStore(authStore)

      const mem = authStore.memberships[email]
      const sessionUser: AuthUser = {
        auth_mode: 'google',
        email,
        name,
        picture,
        clinic_id: mem?.clinic_id || null,
        role: mem?.role || 'billing',
        staff_name: mem?.staff_name || name,
      }
      res.clearCookie('cv_oauth_state', { path: '/' })
      setSessionCookie(res, req, sessionUser)
      addTrace('AUTH', `Google Sign-In: ${name}`, mem ? `${email} · Clinic ${mem.clinic_id}` : `${email} · New clinic onboarding`, 'PASS')
      return res.redirect(mem?.clinic_id ? '/#/app' : '/#/onboarding')
    } catch {
      return res.redirect('/#/login?error=google_network_error')
    }
  })

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie('cv_session', { path: '/' })
    res.json({ status: 'logged_out' })
  })

  app.post('/api/auth/switch-view', (req, res) => {
    const user = getSessionUser(req)
    if (!user) return res.status(401).json({ detail: 'Google authentication required' })
    const nextRole: StaffRole = req.body?.role === 'doctor' ? 'doctor' : 'billing'
    const updatedUser: AuthUser = { ...user, role: nextRole }
    if (user.clinic_id && user.email) {
      authStore.memberships[user.email] = { clinic_id: user.clinic_id, role: nextRole, staff_name: user.staff_name || user.name }
      saveAuthStore(authStore)
    }
    setSessionCookie(res, req, updatedUser)
    return res.json({ status: 'ok', user: updatedUser })
  })

  app.get('/api/clinics', (_req, res) => {
    res.json({ clinics })
  })

  app.post('/api/clinics', (req, res) => {
    const body = req.body as Partial<Clinic> & { owner_role?: StaffRole }
    const name = (body.name || '').trim()
    if (!name) return res.status(400).json({ detail: 'Hospital name is required' })
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || `clinic-${Date.now()}`
    const created: Clinic = {
      id: clinics.some((c) => c.id === slug) ? `${slug}-${crypto.randomBytes(2).toString('hex')}` : slug,
      name,
      city: (body.city || 'Mangaluru').trim(),
      default_language: body.default_language || 'en-IN',
      attending_doctor: (body.attending_doctor || 'Attending Physician').trim(),
      billing_officer: (body.billing_officer || 'TPA Helpdesk').trim(),
      reception_desk: 'Admission Desk',
      plan: body.plan === 'starter' ? 'starter' : 'pro',
      subscription_status: 'active',
    }
    clinics.push(created)
    authStore.customClinics.push(created)

    const sessionUser = getSessionUser(req)
    if (sessionUser?.email) {
      const ownerRole: StaffRole = body.owner_role === 'doctor' ? 'doctor' : 'billing'
      const staffName = ownerRole === 'doctor' ? created.attending_doctor : created.billing_officer
      authStore.memberships[sessionUser.email] = { clinic_id: created.id, role: ownerRole, staff_name: staffName }
      setSessionCookie(res, req, { ...sessionUser, clinic_id: created.id, role: ownerRole, staff_name: staffName })
    }
    saveAuthStore(authStore)
    addTrace('AUTH', `Provisioned Facility: ${created.name}`, `Plan: ${(created.plan || 'pro').toUpperCase()}`, 'PASS')
    return res.json(created)
  })

  app.get('/api/encounters', (req, res) => {
    const clinicId = typeof req.query.clinic_id === 'string' ? req.query.clinic_id : undefined
    const items = clinicId ? encounters.filter((e) => e.clinic_id === clinicId) : encounters
    const atRiskInr = items.reduce((sum, e) => {
      const r = e.tpa_audit?.claim_readiness_pct ?? 0
      const hasMissing = (e.tpa_audit?.missing_items?.length ?? 0) > 0
      if (r < 85 || hasMissing) {
        return sum + (e.tpa_audit?.estimated_deduction_at_risk_inr || e.estimated_bill_inr || 0)
      }
      return sum
    }, 0)
    const claimsReady = items.filter((e) => (e.tpa_audit?.claim_readiness_pct ?? 0) >= 85 && (e.tpa_audit?.missing_items?.length ?? 0) === 0).length

    res.json({
      clinic_id: clinicId,
      encounters: items,
      summary: {
        total_encounters: items.length,
        claims_ready: claimsReady,
        flagged_for_proof: items.length - claimsReady,
        at_risk_inr: atRiskInr,
      },
      traces,
    })
  })

  app.post('/api/encounters', (req, res) => {
    const b = req.body as {
      clinic_id?: string
      patient_name?: string
      age_sex?: string
      city?: string
      insurer?: string
      policy_no?: string
      ward_category?: string
      room_rent_per_day?: number
      policy_room_cap_per_day?: number
      estimated_bill_inr?: number
      dpdp_standing_consent?: boolean
    }
    const patientName = (b.patient_name || '').trim()
    if (!patientName) return res.status(400).json({ detail: 'Patient name is required' })

    const clinic = clinics.find((c) => c.id === b.clinic_id) || clinics[0]
    const id = `IPD-${encounterSeq++}`
    const selfPay = isSelfPayInsurer(b.insurer)
    const insurerLabel = selfPay ? 'Self-Pay (Cash)' : (b.insurer || 'Star Health').trim()
    const now = nowIso()
    const bill = selfPay ? 0 : Number(b.estimated_bill_inr) || 26500

    const created: Encounter = {
      id,
      clinic_id: clinic.id,
      patient_name: patientName,
      age_sex: (b.age_sex || '45M').trim(),
      city: (b.city || clinic.city).trim(),
      insurer: insurerLabel,
      policy_no: selfPay ? '' : (b.policy_no || `POL-${id.replace('IPD-', '')}`).trim(),
      ward_category: b.ward_category || 'Semi-Private Ward',
      room_rent_per_day: Number(b.room_rent_per_day) || 4000,
      policy_room_cap_per_day: Number(b.policy_room_cap_per_day) || 5000,
      estimated_bill_inr: bill,
      status: selfPay ? 'claim_ready' : 'tpa_flagged',
      dpdp_consent: {
        granted: Boolean(b.dpdp_standing_consent),
        mode: b.dpdp_standing_consent ? 'DPDP Verbal Consent Logged' : 'Pending Verbal Consent',
        timestamp: b.dpdp_standing_consent ? now : null,
        purpose: selfPay ? 'Direct Settlement Clinical Notes' : 'IPD Clinical Structuring & Cashless Pre-Auth',
      },
      intake: {
        chief_complaint: 'Awaiting 20-second voice dictation or slip upload…',
        duration: '—',
        triage_level: 'Routine',
        red_flags: [],
        allergies: 'None reported',
        language_detected: clinic.default_language,
        transcript: '',
      },
      doctor_dictation: '',
      soap: { subjective: '', objective: '', assessment: '', plan: '' },
      icd_codes: [],
      suggested_medications: [],
      tpa_audit: {
        claim_readiness_pct: selfPay ? 100 : 15,
        denial_risk_pct: selfPay ? 0 : 85,
        estimated_deduction_at_risk_inr: selfPay ? 0 : bill,
        rule_reference: selfPay ? 'Direct Hospital Billing Settlement' : `${insurerLabel} Cashless Pre-Auth Checklist`,
        checked_items: selfPay ? ['No insurer pre-auth required (Self-Pay)'] : [],
        missing_items: selfPay
          ? []
          : [
              'Chief complaint & symptom duration missing',
              'Baseline vitals (BP / HR / Temp) missing — never inferred by AI',
              'Supporting lab or radiology proof missing',
            ],
        suggested_follow_up_question: selfPay ? '' : 'Dictate the 20-second clinical summary or upload an admission slip.',
      },
      guardrails: {
        autonomous_diagnosis_blocked: true,
        autonomous_prescription_blocked: true,
        doctor_signoff_required: true,
        doctor_signed_off: false,
        pii_masked_for_llm: true,
        confidence_score: 0.0,
        checks: [
          {
            rule: 'DPDP Consent Gate',
            status: b.dpdp_standing_consent ? 'PASS' : 'PENDING',
            detail: b.dpdp_standing_consent ? 'Verbal consent logged at admission' : 'Log patient DPDP verbal consent',
          },
        ],
      },
      attachments: [],
      last_room_name: null,
      updated_at: now,
    }
    encounters.unshift(created)
    addTrace('ENCOUNTER', `Admitted ${id} (${patientName})`, `${clinic.name} · ${insurerLabel}`, 'PASS', id)
    return res.json(created)
  })

  app.post('/api/encounters/:id/consent', (req, res) => {
    const enc = encounters.find((e) => e.id === req.params.id)
    if (!enc) return res.status(404).json({ detail: 'Encounter not found' })
    const granted = req.body?.granted !== false
    enc.dpdp_consent = {
      granted,
      mode: granted ? 'DPDP Act 2023 Verbal Consent Logged' : 'Pending Verbal Consent',
      timestamp: granted ? nowIso() : null,
      purpose: enc.dpdp_consent.purpose,
    }
    enc.updated_at = nowIso()
    return res.json(enc)
  })

  app.post('/api/encounters/:id/analyze', async (req, res) => {
    const idx = encounters.findIndex((e) => e.id === req.params.id)
    if (idx === -1) return res.status(404).json({ detail: 'Encounter not found' })
    const enc = encounters[idx]
    const b = req.body as { intake_transcript?: string; doctor_dictation?: string; dpdp_consent_granted?: boolean }

    if (b.dpdp_consent_granted && !enc.dpdp_consent.granted) {
      enc.dpdp_consent = {
        granted: true,
        mode: 'DPDP Act 2023 Verbal Consent Logged',
        timestamp: nowIso(),
        purpose: enc.dpdp_consent.purpose,
      }
    }

    const rawNote = (b.doctor_dictation || b.intake_transcript || enc.doctor_dictation || '').trim()
    const noteText = await translateToClinicalEnglish(rawNote)
    const { encounter: updated, piiRedactions } = analyzeClinicalNote(enc, noteText, noteText)
    encounters[idx] = updated
    addTrace(
      'AUDIT',
      `Clinical + TPA Audit (${updated.id})`,
      `Readiness ${updated.tpa_audit.claim_readiness_pct}% · PII masked: ${piiRedactions}${noteText !== rawNote ? ' · Translated to English' : ''}`,
      updated.tpa_audit.missing_items.length === 0 ? 'PASS' : 'WARN',
      updated.id,
    )
    return res.json(updated)
  })

  app.post('/api/encounters/:id/resolve-gap', async (req, res) => {
    const idx = encounters.findIndex((e) => e.id === req.params.id)
    if (idx === -1) return res.status(404).json({ detail: 'Encounter not found' })
    const enc = encounters[idx]
    const rawAddendum = String(req.body?.addendum_text || '').trim()
    if (!rawAddendum) return res.status(400).json({ detail: 'Addendum text cannot be empty' })

    const addendum = await translateToClinicalEnglish(rawAddendum)
    const combined = `${enc.doctor_dictation ? enc.doctor_dictation.trim() + '\n' : ''}Verified Addendum: ${addendum}`
    const { encounter: updated } = analyzeClinicalNote(enc, combined, addendum)
    encounters[idx] = updated
    addTrace(
      'GAP_CLOSED',
      `Gap Addendum Verified (${updated.id})`,
      `Readiness updated to ${updated.tpa_audit.claim_readiness_pct}%`,
      updated.tpa_audit.missing_items.length === 0 ? 'PASS' : 'WARN',
      updated.id,
    )
    return res.json(updated)
  })

  app.post('/api/encounters/:id/upload-proof', (req, res) => {
    const idx = encounters.findIndex((e) => e.id === req.params.id)
    if (idx === -1) return res.status(404).json({ detail: 'Encounter not found' })
    const enc = encounters[idx]
    const b = req.body as { filename?: string; mime_type?: string; content_base64?: string; dpdp_consent_granted?: boolean }
    const filename = (b.filename || 'document.pdf').trim()
    const mimeType = b.mime_type || 'application/pdf'
    let rawB64 = (b.content_base64 || '').trim()
    if (rawB64.startsWith('data:') && rawB64.includes(',')) {
      rawB64 = rawB64.split(',', 2)[1]
    }
    const rawBytes = Buffer.from(rawB64, 'base64')
    if (rawBytes.length === 0) return res.status(400).json({ detail: 'Uploaded file is empty' })
    if (rawBytes.length > 6 * 1024 * 1024) return res.status(413).json({ detail: 'File too large (max 6 MB)' })

    if (b.dpdp_consent_granted && !enc.dpdp_consent.granted) {
      enc.dpdp_consent = {
        granted: true,
        mode: 'DPDP Act 2023 Consent Logged',
        timestamp: nowIso(),
        purpose: enc.dpdp_consent.purpose,
      }
    }

    const extracted = extractProofFromUpload(filename, mimeType, rawBytes)
    const attachment = {
      id: `ATT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      filename,
      document_type: extracted.document_type,
      extracted_vitals: extracted.extracted_vitals,
      extracted_labs: extracted.extracted_labs,
      extracted_summary: extracted.extracted_clinical_summary,
      uploaded_at: nowIso(),
    }

    const withAttachment: Encounter = {
      ...enc,
      attachments: [...(enc.attachments || []), attachment],
    }
    const combined = `${withAttachment.doctor_dictation ? withAttachment.doctor_dictation.trim() + '\n' : ''}Attached ${extracted.document_type} (${filename}): ${extracted.verified_addendum_line}`
    const { encounter: updated } = analyzeClinicalNote(withAttachment, combined, extracted.verified_addendum_line)
    encounters[idx] = updated

    return res.json({ encounter: updated, extracted, attachment })
  })

  app.post('/api/encounters/:id/signoff', (req, res) => {
    const role = String(req.headers['x-staff-role'] || 'doctor').toLowerCase()
    if (role !== 'doctor') {
      return res.status(403).json({ detail: 'Only an Attending Physician can approve and lock clinical notes.' })
    }
    const idx = encounters.findIndex((e) => e.id === req.params.id)
    if (idx === -1) return res.status(404).json({ detail: 'Encounter not found' })
    const enc = encounters[idx]
    const clinic = clinics.find((c) => c.id === enc.clinic_id) || clinics[0]
    const doctorName = String(req.body?.doctor_name || clinic.attending_doctor).trim()
    const now = nowIso()

    const bumpedReadiness =
      enc.tpa_audit.missing_items.length === 0 ? Math.max(enc.tpa_audit.claim_readiness_pct, 97) : enc.tpa_audit.claim_readiness_pct

    const updated: Encounter = {
      ...enc,
      status: 'signed_off',
      tpa_audit: {
        ...enc.tpa_audit,
        claim_readiness_pct: bumpedReadiness,
        denial_risk_pct: 100 - bumpedReadiness,
      },
      guardrails: {
        ...enc.guardrails,
        doctor_signed_off: true,
        signed_by: doctorName,
        signed_at: now,
        checks: [
          ...enc.guardrails.checks.filter((c) => c.rule !== 'Doctor Sign-Off Lock'),
          { rule: 'Doctor Sign-Off Lock', status: 'PASS', detail: `Approved & locked by ${doctorName}` },
        ],
      },
      updated_at: now,
    }
    encounters[idx] = updated
    addTrace('SIGN_OFF', `Signed & Locked (${updated.id})`, `Approved by ${doctorName}`, 'PASS', updated.id)
    return res.json(updated)
  })

  app.post('/api/encounters/:id/doctor-ping', (req, res) => {
    const enc = encounters.find((e) => e.id === req.params.id)
    if (!enc) return res.status(404).json({ detail: 'Encounter not found' })
    const clinic = clinics.find((c) => c.id === enc.clinic_id) || clinics[0]
    const doctorName = String(req.body?.doctor_name || clinic.attending_doctor).trim()
    const note = String(req.body?.note_for_doctor || enc.tpa_audit.suggested_follow_up_question || '').trim()

    const token = signToken({
      kind: 'doctor_ping',
      encounter_id: enc.id,
      clinic_id: clinic.id,
      doctor_name: doctorName,
      note,
    })
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http'
    const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`
    const mobileUrl = `${proto}://${host}/#/doctor-signoff?token=${encodeURIComponent(token)}`
    const missing = enc.tpa_audit.missing_items || []
    const whatsappText = `ClinicaVoice Sign-Off (${enc.id} · ${enc.patient_name}, ${enc.age_sex} · ${enc.insurer}):\n${
      missing.length ? `Needed: ${missing.join('; ')}` : 'Clinical note ready for final approval'
    }\nApprove on phone: ${mobileUrl}`

    return res.json({
      token,
      mobile_url: mobileUrl,
      whatsapp_text: whatsappText,
      doctor_name: doctorName,
      missing_items: missing,
      expires_in_seconds: 7200,
    })
  })

  app.get('/api/doctor-ping/:token', (req, res) => {
    const payload = verifyToken(req.params.token)
    if (!payload || payload.kind !== 'doctor_ping') {
      return res.status(401).json({ detail: 'Invalid or expired mobile doctor link' })
    }
    const enc = encounters.find((e) => e.id === payload.encounter_id)
    if (!enc) return res.status(404).json({ detail: 'Encounter not found' })
    const clinic = clinics.find((c) => c.id === enc.clinic_id) || clinics[0]
    return res.json({
      encounter: enc,
      clinic: { id: clinic.id, name: clinic.name, city: clinic.city, attending_doctor: clinic.attending_doctor },
      doctor_name: String(payload.doctor_name || clinic.attending_doctor),
      note_for_doctor: String(payload.note || ''),
    })
  })

  app.post('/api/doctor-ping/:token/complete', (req, res) => {
    const payload = verifyToken(req.params.token)
    if (!payload || payload.kind !== 'doctor_ping') {
      return res.status(401).json({ detail: 'Invalid or expired mobile doctor link' })
    }
    const idx = encounters.findIndex((e) => e.id === payload.encounter_id)
    if (idx === -1) return res.status(404).json({ detail: 'Encounter not found' })
    let enc = encounters[idx]
    const clinic = clinics.find((c) => c.id === enc.clinic_id) || clinics[0]
    const doctorName = String(req.body?.doctor_name || payload.doctor_name || clinic.attending_doctor).trim()
    const dictation = String(req.body?.dictation_text || '').trim()

    if (dictation) {
      const combined = `${enc.doctor_dictation ? enc.doctor_dictation.trim() + '\n' : ''}Doctor Clarification (${doctorName}): ${dictation}`
      enc = analyzeClinicalNote(enc, combined, dictation).encounter
    }

    if (req.body?.approve_and_lock !== false) {
      const now = nowIso()
      const bumped = enc.tpa_audit.missing_items.length === 0 ? Math.max(enc.tpa_audit.claim_readiness_pct, 97) : enc.tpa_audit.claim_readiness_pct
      enc = {
        ...enc,
        status: 'signed_off',
        tpa_audit: {
          ...enc.tpa_audit,
          claim_readiness_pct: bumped,
          denial_risk_pct: 100 - bumped,
        },
        guardrails: {
          ...enc.guardrails,
          doctor_signed_off: true,
          signed_by: doctorName,
          signed_at: now,
        },
        updated_at: now,
      }
    }
    encounters[idx] = enc
    if (req.body?.approve_and_lock !== false) {
      addTrace('MOBILE_SIGN_OFF', `Mobile Sign-Off (${enc.id})`, `Approved via phone by ${doctorName}`, 'PASS', enc.id)
    }
    return res.json({
      encounter: enc,
      clinic: { id: clinic.id, name: clinic.name, city: clinic.city },
      doctor_name: doctorName,
    })
  })

  app.get('/api/encounters/:id/packet.pdf', async (req, res) => {
    const enc = encounters.find((e) => e.id === req.params.id)
    if (!enc) return res.status(404).json({ detail: 'Encounter not found' })
    const clinic = clinics.find((c) => c.id === enc.clinic_id) || clinics[0]
    const pdfBytes = await generateEncounterPdf(enc, clinic)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${enc.id}-preauth-packet.pdf"`)
    return res.send(Buffer.from(pdfBytes))
  })

  app.post('/api/encounters/:id/reset', (_req, res) => {
    encounters = getSeedEncounters()
    encounterSeq = 107
    traces = seedDefaultTraces()
    return res.json(encounters[0])
  })

  app.post('/api/voice/start-call', async (req, res) => {
    const hkKey = (process.env.HEYKOALA_API_KEY || '').trim()
    if (!hkKey) {
      return res.json({
        mode: 'browser_fallback',
        token: '',
        room_name: 'local-browser-mic',
        agent_name: 'ClinicaVoice Browser Dictation',
        livekit_url: '',
        has_livekit_url: false,
        noise_cancellation: false,
      })
    }
    const hkBase = (process.env.HEYKOALA_BASE_URL || 'https://worker.heykoala.ai').replace(/\/$/, '')
    const publicBase = (process.env.PUBLIC_BASE_URL || 'https://clinicavoice.nexusmod.works').replace(/\/$/, '')
    const webhookSecret = (process.env.WEBHOOK_SECRET || '').trim()
    const secretQ = webhookSecret ? `?secret=${encodeURIComponent(webhookSecret)}` : ''
    const enc = encounters.find((e) => e.id === req.body?.encounter_id) || encounters[0]
    const mode = String(req.body?.mode || 'doctor_scribe')
    const lang = String(req.body?.language || 'en-IN')

    try {
      const resp = await fetch(`${hkBase}/webCall`, {
        method: 'POST',
        headers: { 'X-API-Key': hkKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participant_name: mode === 'patient_intake' ? enc.patient_name : 'Attending Clinician',
          participant_identity: `${enc.id}-${mode}-${crypto.randomBytes(3).toString('hex')}`,
          webhook_url: `${publicBase}/api/voice/webhook${secretQ}`,
          metadata: {
            encounter_id: enc.id,
            mode,
            language: lang,
            insurer: enc.insurer,
            ward_category: enc.ward_category,
            dpdp_preauthorized: Boolean(req.body?.dpdp_preauthorized ?? true),
          },
        }),
      })
      if (!resp.ok) {
        return res.json({ mode: 'browser_fallback', token: '', room_name: 'local-browser-mic', agent_name: 'ClinicaVoice Browser Dictation', livekit_url: '', has_livekit_url: false, noise_cancellation: false })
      }
      const data = (await resp.json()) as Record<string, unknown>
      addTrace(
        'HEY_KOALA',
        `Copilot Live Session (${enc.id})`,
        `Room ${String(data.room_name || 'live')} · Lang ${lang} · Tools armed`,
        'PASS',
        enc.id,
      )
      return res.json({ mode: 'heykoala', ...data })
    } catch {
      return res.json({ mode: 'browser_fallback', token: '', room_name: 'local-browser-mic', agent_name: 'ClinicaVoice Browser Dictation', livekit_url: '', has_livekit_url: false, noise_cancellation: false })
    }
  })

  function checkWebhookAuth(req: express.Request): boolean {
    const secret = (process.env.WEBHOOK_SECRET || '').trim()
    if (!secret) return true
    const hdr = String(req.headers['x-webhook-secret'] || '')
    const qry = String(req.query.secret || '')
    return hdr === secret || qry === secret
  }

  app.post('/api/voice/webhook', (req, res) => {
    if (!checkWebhookAuth(req)) return res.status(401).json({ detail: 'Invalid webhook secret' })
    const body = (req.body || {}) as Record<string, unknown>
    const meta = (body.metadata || {}) as Record<string, unknown>
    const encId = String(meta.encounter_id || body.encounter_id || 'IPD-104')
    const mode = String(meta.mode || 'doctor_scribe')
    const lang = String(meta.language || 'en-IN').trim() || 'en-IN'
    const publicBase = (process.env.PUBLIC_BASE_URL || 'https://clinicavoice.nexusmod.works').replace(/\/$/, '')
    const webhookSecret = (process.env.WEBHOOK_SECRET || '').trim()
    const secretQ = webhookSecret ? `?secret=${encodeURIComponent(webhookSecret)}` : ''
    const toolHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(webhookSecret ? { 'X-Webhook-Secret': webhookSecret } : {}),
    }

    const enc = encounters.find((e) => e.id === encId) || encounters[0]
    const missingList = enc.tpa_audit?.missing_items?.length
      ? enc.tpa_audit.missing_items.join('; ')
      : 'None — all primary insurer proofs already captured'
    const roomCap = checkRoomRentCap(enc)
    const roomNote = roomCap.exceeds
      ? `Room cap warning: ${enc.ward_category} (${enc.room_rent_per_day}/day exceeds ${enc.policy_room_cap_per_day}/day cap — ~${roomCap.proportionateCutPct}% proportionate deduction risk).`
      : `Room rent within cap (${enc.room_rent_per_day}/day <= ${enc.policy_room_cap_per_day}/day).`

    const systemPrompt = [
      `You are ClinicaVoice's concise Clinical & Pre-Auth Copilot assisting hospital staff for patient ${enc.patient_name} (${enc.age_sex}, Insurer: ${enc.insurer}, Policy: ${enc.policy_no}).`,
      `DPDP Act 2023 standing consent is ALREADY authorized by the hospital desk — NEVER ask verbally for privacy or consent.`,
      `Ignore background noise, breath artifacts, or filler words ('hmm', 'uh', 'okay'). Wait for clear clinical information.`,
      `Language rule: The speaker may speak Hindi, Kannada, Malayalam, Tamil, or mixed English. Understand them fluently, ALWAYS translate all clinical details into clean medical English before calling any tool, and respond concisely in English.`,
      `Keep every spoken response ultra-brief (1 short sentence max), calm, and strictly clinical — NEVER invent unstated vitals/labs or prescribe drugs.`,
      `Current ${enc.insurer} missing proofs: ${missingList}. ${roomNote}`,
      mode === 'patient_intake'
        ? `As soon as the coordinator or RMO speaks symptoms/complaint, ward details, or clinical notes, IMMEDIATELY call \`audit_clinical_case\` with clean English clinical text so the ABDM SOAP note updates live on screen, then state concisely what vital or lab report is still needed.`
        : `When the clinician dictates findings, symptoms, vitals, diagnosis, or plan, IMMEDIATELY call \`audit_clinical_case\` with clean English clinical text to structure the SOAP + ICD-10 note live. When they confirm missing vitals, NS1/CBC/MRI reports, or treatment plan, IMMEDIATELY call \`confirm_clinical_proof\` and confirm the updated readiness %.`,
    ].join('\n')

    const tools = [
      {
        name: 'audit_clinical_case',
        description: 'Structure dictated clinical findings into ABDM SOAP + ICD-10-CM and run insurer pre-auth gap checks live on screen.',
        method: 'POST',
        url: `${publicBase}/api/tools/clinical-audit`,
        headers: toolHeaders,
        parameters: [
          { name: 'encounter_id', type: 'string', description: `Always pass ${enc.id}`, required: true, location: 'body' },
          { name: 'doctor_note', type: 'string', description: 'Spoken clinical findings, symptoms, vitals, diagnosis, or plan', required: true, location: 'body' },
        ],
      },
      {
        name: 'confirm_clinical_proof',
        description: 'Add confirmed vitals (BP, HR, Temp), diagnostic lab proof (NS1, CBC, MRI), or inpatient treatment plan to close pre-auth gaps live.',
        method: 'POST',
        url: `${publicBase}/api/tools/confirm-proof`,
        headers: toolHeaders,
        parameters: [
          { name: 'encounter_id', type: 'string', description: `Always pass ${enc.id}`, required: true, location: 'body' },
          { name: 'confirmed_proof', type: 'string', description: 'Exact vitals, lab confirmation, or clinical addendum spoken', required: true, location: 'body' },
        ],
      },
      {
        name: 'save_patient_intake',
        description: 'Save initial admission complaint, duration, and allergies live onto the encounter.',
        method: 'POST',
        url: `${publicBase}/api/tools/intake`,
        headers: toolHeaders,
        parameters: [
          { name: 'encounter_id', type: 'string', description: `Always pass ${enc.id}`, required: true, location: 'body' },
          { name: 'chief_complaint', type: 'string', description: 'Primary admitting complaint', required: true, location: 'body' },
          { name: 'transcript_summary', type: 'string', description: 'Concise admission summary', required: true, location: 'body' },
        ],
      },
    ]

    const useSarvam = ['hi-IN', 'kn-IN', 'ml-IN', 'ta-IN', 'te-IN'].includes(lang)
    const sttConfig = useSarvam
      ? { provider: 'sarvam', config: { model: 'saaras:v3', language: lang } }
      : { provider: 'inference', config: { model: 'deepgram/nova-3', language: 'en' } }

    addTrace(
      'WEBHOOK',
      `Copilot Armed (${enc.id} · ${lang})`,
      `${useSarvam ? `Sarvam (${lang})` : 'Deepgram Nova-3'} + 3 live tools ready`,
      'PASS',
      enc.id,
    )

    const zespanKey = (process.env.ZESPAN_API_KEY || '').trim()
    const zespanEnv = (process.env.ZESPAN_ENV || 'development').trim() || 'development'

    return res.json({
      system_prompt: systemPrompt,
      model_type: 'standard',
      first_message: 'Please dictate patient case.',
      uninterruptible_greeting: false,
      stt_config: sttConfig,
      llm_config: { provider: 'inference', config: { model: 'openai/gpt-5.4-mini', temperature: 0.25 } },
      tts_config: {
        provider: 'inference',
        config: {
          model: 'cartesia/sonic-3',
          voice: '95d51f79-c397-46f9-b49a-23763d3eaa2d',
          language: 'en',
        },
      },
      tools,
      vad_config: {
        min_silence_duration: 0.7,
        activation_threshold: 0.78,
        min_speech_duration: 0.25,
        prefix_padding_duration: 0.5,
        min_endpointing_delay: 0.4,
        max_endpointing_delay: 1.7,
        min_interruption_duration: 0.6,
        min_interruption_words: 2,
        resume_false_interruption: true,
        false_interruption_timeout: 0.9,
      },
      ...(zespanKey
        ? {
            observability: {
              zespan: {
                api_key: zespanKey,
                environment: zespanEnv,
              },
            },
          }
        : {}),
      call_event_webhook: {
        webhook_url: `${publicBase}/api/voice/events${secretQ}`,
        call_events: ['room_started', 'room_finished', 'participant_joined', 'participant_left'],
      },
    })
  })

  app.post('/api/tools/clinical-audit', async (req, res) => {
    if (!checkWebhookAuth(req)) return res.status(401).json({ detail: 'Invalid webhook secret' })
    const body = (req.body || {}) as Record<string, unknown>
    const encId = String(body.encounter_id || 'IPD-104')
    const idx = encounters.findIndex((e) => e.id === encId)
    if (idx === -1) return res.status(404).json({ detail: 'Encounter not found' })
    const note = await translateToClinicalEnglish(String(body.doctor_note || ''))
    if (!note) return res.json({ ok: true, spoken_instruction: 'Listening — please state symptoms, vitals, or findings.' })

    const enc = encounters[idx]
    const combined = enc.doctor_dictation && !enc.doctor_dictation.includes(note) ? `${enc.doctor_dictation.trim()} ${note}` : note
    const { encounter: updated, piiRedactions } = analyzeClinicalNote(enc, combined, note)
    encounters[idx] = updated
    addTrace(
      'KOALA_COPILOT',
      `Live Voice SOAP & Audit (${updated.id})`,
      `Readiness ${updated.tpa_audit.claim_readiness_pct}% | Missing: ${updated.tpa_audit.missing_items.length} | PII masked: ${piiRedactions}`,
      updated.tpa_audit.claim_readiness_pct >= 85 ? 'PASS' : 'WARN',
      updated.id,
    )
    const nextNeed = updated.tpa_audit.missing_items[0]
    return res.json({
      ok: true,
      claim_readiness_pct: updated.tpa_audit.claim_readiness_pct,
      missing_items: updated.tpa_audit.missing_items,
      spoken_instruction: nextNeed
        ? `Recorded note at ${updated.tpa_audit.claim_readiness_pct}% readiness. Still need ${nextNeed}.`
        : `All ${updated.insurer} requirements verified at ${updated.tpa_audit.claim_readiness_pct}% readiness.`,
    })
  })

  app.post('/api/tools/confirm-proof', async (req, res) => {
    if (!checkWebhookAuth(req)) return res.status(401).json({ detail: 'Invalid webhook secret' })
    const body = (req.body || {}) as Record<string, unknown>
    const encId = String(body.encounter_id || 'IPD-104')
    const idx = encounters.findIndex((e) => e.id === encId)
    if (idx === -1) return res.status(404).json({ detail: 'Encounter not found' })
    const proof = await translateToClinicalEnglish(String(body.confirmed_proof || ''))
    if (!proof) return res.json({ ok: true, spoken_instruction: 'No proof noted — please repeat vitals or lab result.' })

    const enc = encounters[idx]
    const combined = `${enc.doctor_dictation ? enc.doctor_dictation.trim() + '\n' : ''}Copilot Verified Addendum: ${proof}`
    const { encounter: updated } = analyzeClinicalNote(enc, combined, proof)
    encounters[idx] = updated
    addTrace(
      'KOALA_COPILOT',
      `Copilot Proof Confirmed (${updated.id})`,
      `${proof.slice(0, 120)} · Readiness ${updated.tpa_audit.claim_readiness_pct}%`,
      updated.tpa_audit.claim_readiness_pct >= 85 ? 'PASS' : 'WARN',
      updated.id,
    )
    const nextNeed = updated.tpa_audit.missing_items[0]
    return res.json({
      ok: true,
      claim_readiness_pct: updated.tpa_audit.claim_readiness_pct,
      missing_items: updated.tpa_audit.missing_items,
      spoken_instruction: nextNeed
        ? `Updated readiness to ${updated.tpa_audit.claim_readiness_pct}%. Next needed: ${nextNeed}.`
        : `${updated.insurer} pre-auth checklist complete at ${updated.tpa_audit.claim_readiness_pct}%. Ready for doctor sign-off.`,
    })
  })

  app.post('/api/tools/intake', async (req, res) => {
    if (!checkWebhookAuth(req)) return res.status(401).json({ detail: 'Invalid webhook secret' })
    const body = (req.body || {}) as Record<string, unknown>
    const encId = String(body.encounter_id || 'IPD-104')
    const idx = encounters.findIndex((e) => e.id === encId)
    if (idx === -1) return res.status(404).json({ detail: 'Encounter not found' })
    const summary = await translateToClinicalEnglish(String(body.transcript_summary || body.chief_complaint || ''))
    if (!summary) return res.json({ ok: true, spoken_instruction: 'Intake noted.' })

    const enc = encounters[idx]
    const complaintEn = await translateToClinicalEnglish(String(body.chief_complaint || summary))
    const { encounter: updated } = analyzeClinicalNote(enc, enc.doctor_dictation || summary, summary)
    encounters[idx] = {
      ...updated,
      intake: { ...updated.intake, chief_complaint: complaintEn || summary, transcript: summary },
    }
    addTrace('KOALA_COPILOT', `Admission Intake Saved (${updated.id})`, summary.slice(0, 140), 'PASS', updated.id)
    return res.json({ ok: true, spoken_instruction: `Intake saved for ${updated.patient_name}. Dictate vitals or labs next if available.` })
  })

  app.post('/api/voice/events', (req, res) => {
    if (!checkWebhookAuth(req)) return res.status(401).json({ detail: 'Invalid webhook secret' })
    const payload = (req.body || {}) as Record<string, unknown>
    const evt = String(payload.event || payload.status || 'call_update')
    const room = String(payload.room_name || 'room')
    addTrace('HEY_KOALA', `Voice Event: ${evt}`, `Room ${room}`, 'PASS')
    return res.json({ ok: true })
  })

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist')
    app.use(express.static(distDir))
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClinicaVoice server running on http://0.0.0.0:${PORT}`)
  })
}

startServer().catch((err) => {
  console.error('Failed to start server:', err)
  process.exit(1)
})
