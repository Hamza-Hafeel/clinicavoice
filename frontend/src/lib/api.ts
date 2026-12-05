export type Encounter = {
  id: string
  patient_name: string
  age_sex: string
  city: string
  insurer: string
  policy_no: string
  estimated_bill_inr: number
  status: string
  dpdp_consent: {
    granted: boolean
    mode: string
    timestamp: string | null
    purpose: string
  }
  intake: {
    chief_complaint: string
    duration: string
    triage_level: string
    red_flags: string[]
    allergies: string
    language_detected: string
    transcript: string
  }
  doctor_dictation: string
  soap: {
    subjective: string
    objective: string
    assessment: string
    plan: string
  }
  icd_codes: Array<{ code: string; description: string }>
  tpa_audit: {
    claim_readiness_pct: number
    denial_risk_pct: number
    estimated_deduction_at_risk_inr: number
    rule_reference: string
    checked_items: string[]
    missing_items: string[]
    suggested_follow_up_question: string
  }
  guardrails: {
    autonomous_diagnosis_blocked: boolean
    autonomous_prescription_blocked: boolean
    doctor_signoff_required: boolean
    doctor_signed_off: boolean
    signed_by?: string
    signed_at?: string
    pii_masked_for_llm: boolean
    confidence_score: number
    checks: Array<{ rule: string; status: string; detail: string }>
  }
  last_room_name?: string | null
  updated_at: string
}

export type TraceEvent = {
  id: string
  timestamp: string
  category: string
  title: string
  detail: string
  status: string
  encounter_id?: string | null
  model?: string | null
}

export type HealthState = {
  status: string
  service: string
  voice_ready: boolean
  ai_ready: boolean
  livekit_url_configured: boolean
  encounter_count: number
}

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { detail?: string }).detail || `Request failed (${res.status})`)
  }
  return data as T
}

export function fetchHealth() {
  return reqJson<HealthState>('/api/health')
}

export function fetchEncounters() {
  return reqJson<{
    encounters: Encounter[]
    summary: { total_encounters: number; claims_ready: number; flagged_for_proof: number; at_risk_inr: number }
    traces: TraceEvent[]
  }>('/api/encounters')
}

export function createEncounter(body: {
  patient_name: string
  age_sex: string
  city: string
  insurer: string
  estimated_bill_inr: number
}) {
  return reqJson<Encounter>('/api/encounters', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function analyzeEncounter(
  encounterId: string,
  body: {
    intake_transcript?: string
    doctor_dictation?: string
    dpdp_consent_granted?: boolean
    use_smart_model?: boolean
  },
) {
  return reqJson<Encounter>(`/api/encounters/${encodeURIComponent(encounterId)}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function resolveEncounterGap(encounterId: string, addendum_text: string) {
  return reqJson<Encounter>(`/api/encounters/${encodeURIComponent(encounterId)}/resolve-gap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ addendum_text }),
  })
}

export function signOffEncounter(encounterId: string, doctor_name = 'Dr. Arvind Kamath (Attending)') {
  return reqJson<Encounter>(`/api/encounters/${encodeURIComponent(encounterId)}/signoff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctor_name }),
  })
}

export function resetEncounter(encounterId: string) {
  return reqJson<Encounter>(`/api/encounters/${encodeURIComponent(encounterId)}/reset`, {
    method: 'POST',
  })
}

export function startVoiceSession(body: {
  encounter_id: string
  mode: 'patient_intake' | 'doctor_scribe'
  noise_cancellation_provider?: string
  language?: string
}) {
  return reqJson<{
    token: string
    room_name: string
    agent_name: string
    livekit_url: string
    has_livekit_url: boolean
    noise_cancellation: boolean
  }>('/api/voice/start-call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function saveLivekitConfig(livekit_url: string, adminKey: string) {
  return reqJson<{ status: string; livekit_url_configured: boolean }>('/api/config/livekit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Key': adminKey,
    },
    body: JSON.stringify({ livekit_url }),
  })
}
