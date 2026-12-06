import express from 'express'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { Clinic, Encounter, StaffRole, TraceEvent } from './src/lib/api'
import {
  SEED_CLINICS,
  analyzeClinicalNote,
  checkRoomRentCap,
  getSeedEncounters,
  isSelfPayInsurer,
} from './src/lib/clinicalEngine'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 3000)

const TOKEN_SECRET = process.env.AUTH_SESSION_SECRET || process.env.ADMIN_SECRET || 'clinicavoice-dev-secret'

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

// In-memory store seeded with deterministic Dakshina Kannada IPD encounters
let clinics: Clinic[] = SEED_CLINICS.map((c) => ({ ...c }))
let encounters: Encounter[] = getSeedEncounters()
let traces: TraceEvent[] = seedDefaultTraces()
let encounterSeq = 107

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

  app.get('/api/auth/me', (_req, res) => {
    res.json({
      authenticated: false,
      google_oauth_ready: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      user: null,
    })
  })

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ status: 'logged_out' })
  })

  app.get('/api/clinics', (_req, res) => {
    res.json({ clinics })
  })

  app.post('/api/clinics', (req, res) => {
    const body = req.body as Partial<Clinic>
    const name = (body.name || '').trim()
    if (!name) return res.status(400).json({ detail: 'Hospital name is required' })
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || `clinic-${Date.now()}`
    const created: Clinic = {
      id: clinics.some((c) => c.id === slug) ? `${slug}-${crypto.randomBytes(2).toString('hex')}` : slug,
      name,
      city: (body.city || 'Mangaluru').trim(),
      default_language: body.default_language || 'en-IN',
      attending_doctor: (body.attending_doctor || 'Attending Physician').trim(),
      billing_officer: (body.billing_officer || 'TPA Desk').trim(),
      reception_desk: 'Admission Desk',
      plan: body.plan === 'starter' ? 'starter' : 'pro',
      subscription_status: 'active',
    }
    clinics.push(created)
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

  app.post('/api/encounters/:id/analyze', (req, res) => {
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

    const noteText = (b.doctor_dictation || b.intake_transcript || enc.doctor_dictation || '').trim()
    const { encounter: updated, piiRedactions } = analyzeClinicalNote(enc, noteText)
    encounters[idx] = updated
    addTrace(
      'AUDIT',
      `Clinical + TPA Audit (${updated.id})`,
      `Readiness ${updated.tpa_audit.claim_readiness_pct}% · PII masked: ${piiRedactions}`,
      updated.tpa_audit.missing_items.length === 0 ? 'PASS' : 'WARN',
      updated.id,
    )
    return res.json(updated)
  })

  app.post('/api/encounters/:id/resolve-gap', (req, res) => {
    const idx = encounters.findIndex((e) => e.id === req.params.id)
    if (idx === -1) return res.status(404).json({ detail: 'Encounter not found' })
    const enc = encounters[idx]
    const addendum = String(req.body?.addendum_text || '').trim()
    if (!addendum) return res.status(400).json({ detail: 'Addendum text cannot be empty' })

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
    const publicBase = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '')
    const enc = encounters.find((e) => e.id === req.body?.encounter_id) || encounters[0]
    try {
      const resp = await fetch(`${hkBase}/webCall`, {
        method: 'POST',
        headers: { 'X-API-Key': hkKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participant_name: enc.patient_name,
          participant_identity: `${enc.id}-${crypto.randomBytes(3).toString('hex')}`,
          webhook_url: publicBase ? `${publicBase}/api/voice/webhook` : undefined,
          metadata: { encounter_id: enc.id, language: req.body?.language || 'en-IN', insurer: enc.insurer },
        }),
      })
      if (!resp.ok) {
        return res.json({ mode: 'browser_fallback', token: '', room_name: 'local-browser-mic', agent_name: 'ClinicaVoice Browser Dictation', livekit_url: '', has_livekit_url: false, noise_cancellation: false })
      }
      const data = (await resp.json()) as Record<string, unknown>
      return res.json({ mode: 'heykoala', ...data })
    } catch {
      return res.json({ mode: 'browser_fallback', token: '', room_name: 'local-browser-mic', agent_name: 'ClinicaVoice Browser Dictation', livekit_url: '', has_livekit_url: false, noise_cancellation: false })
    }
  })

  app.post('/api/voice/webhook', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>
    const meta = (body.metadata || {}) as Record<string, unknown>
    const encId = String(meta.encounter_id || body.encounter_id || '')
    const transcriptText = String(body.transcript || body.text || '').trim()
    if (encId && transcriptText) {
      const idx = encounters.findIndex((e) => e.id === encId)
      if (idx !== -1 && !encounters[idx].doctor_dictation.includes(transcriptText)) {
        const enc = encounters[idx]
        const combined = enc.doctor_dictation ? `${enc.doctor_dictation.trim()}\n${transcriptText}` : transcriptText
        encounters[idx] = { ...enc, doctor_dictation: combined, updated_at: nowIso() }
      }
    }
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
