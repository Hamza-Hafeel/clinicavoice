export type StaffRole = 'doctor' | 'billing' | 'reception'

export type ClinicPlan = 'starter' | 'pro'

export type Clinic = {
  id: string
  name: string
  city: string
  default_language: string
  attending_doctor: string
  billing_officer: string
  reception_desk: string
  plan?: ClinicPlan
  subscription_status?: string
}

export type SuggestedMedication = {
  medicine: string
  dosage_frequency: string
  indication: string
  clinical_caution: string
  guideline_ref?: string
  verified_formulary?: boolean
  prescribed_by_doctor?: boolean
}

export type AttachmentItem = {
  id: string
  filename: string
  document_type: string
  extracted_vitals?: string
  extracted_labs?: string
  extracted_summary?: string
  uploaded_at: string
}

export type Encounter = {
  id: string
  clinic_id?: string
  patient_name: string
  age_sex: string
  city: string
  insurer: string
  policy_no: string
  ward_category?: string
  room_rent_per_day?: number
  policy_room_cap_per_day?: number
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
  suggested_medications?: SuggestedMedication[]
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
  attachments?: AttachmentItem[]
  mobile_draft?: {
    text: string
    doctor_name: string
    is_speaking: boolean
    updated_at: string
  } | null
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

export type AuthUser = {
  auth_mode: string
  email: string
  name: string
  picture: string
  clinic_id: string | null
  role: StaffRole
  staff_name: string
}

export type AuthSession = {
  authenticated: boolean
  google_oauth_ready: boolean
  user: AuthUser | null
}

export type ClinicMember = {
  email: string
  clinic_id: string
  role: StaffRole
  staff_name: string
  created_at?: string
}

export type HealthState = {
  status: string
  service: string
  voice_ready: boolean
  ai_ready: boolean
  livekit_url_configured: boolean
  database?: string
  clinic_count?: number
  encounter_count: number
}

export function isSelfPayInsurer(insurer?: string | null): boolean {
  const v = (insurer || '').trim().toLowerCase()
  return ['', 'none', 'no insurance', 'self-pay', 'self pay', 'cash', 'self-pay (cash)', 'self-pay / cash', 'none (self-pay)'].includes(v)
}

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: 'include', ...init })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { detail?: string }).detail || `Request failed (${res.status})`)
  }
  return data as T
}

export function fetchAuthMe() {
  return reqJson<AuthSession>('/api/auth/me')
}

export function logoutAuth() {
  return reqJson<{ status: string }>('/api/auth/logout', { method: 'POST' })
}

export function switchAuthView(role: StaffRole) {
  return reqJson<{ status: string; user: AuthUser }>('/api/auth/switch-view', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  })
}

export function fetchClinicMembers(clinicId?: string) {
  const q = clinicId ? `?clinic_id=${encodeURIComponent(clinicId)}` : ''
  return reqJson<{ members: ClinicMember[] }>(`/api/clinics/members${q}`)
}

export function inviteClinicMember(body: { email: string; role: StaffRole; staff_name: string; clinic_id?: string }) {
  return reqJson<ClinicMember>('/api/clinics/members', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function fetchHealth() {
  return reqJson<HealthState>('/api/health')
}

export function fetchClinics() {
  return reqJson<{ clinics: Clinic[] }>('/api/clinics')
}

export function createClinic(body: {
  name: string
  city: string
  attending_doctor: string
  billing_officer: string
  default_language?: string
  plan?: ClinicPlan
  owner_role?: StaffRole
}) {
  return reqJson<Clinic>('/api/clinics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function updateClinicPlan(plan: ClinicPlan, clinicId: string, role: StaffRole = 'doctor') {
  return reqJson<Clinic>('/api/clinics/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
    body: JSON.stringify({ plan, clinic_id: clinicId }),
  })
}

export function fetchEncounters(clinicId = 'coastalcare') {
  return reqJson<{
    clinic_id?: string
    encounters: Encounter[]
    summary: { total_encounters: number; claims_ready: number; flagged_for_proof: number; at_risk_inr: number }
    traces: TraceEvent[]
  }>(`/api/encounters?clinic_id=${encodeURIComponent(clinicId)}`)
}

export function createEncounter(
  body: {
    clinic_id?: string
    patient_name: string
    age_sex: string
    city: string
    insurer: string
    ward_category?: string
    room_rent_per_day?: number
    policy_room_cap_per_day?: number
    estimated_bill_inr: number
    dpdp_standing_consent?: boolean
  },
  clinicId = 'coastalcare',
  role: StaffRole = 'doctor',
) {
  return reqJson<Encounter>('/api/encounters', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
    body: JSON.stringify({ ...body, clinic_id: body.clinic_id || clinicId }),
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
  clinicId = 'coastalcare',
  role: StaffRole = 'doctor',
) {
  return reqJson<Encounter>(`/api/encounters/${encodeURIComponent(encounterId)}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
    body: JSON.stringify(body),
  })
}

export function resolveEncounterGap(
  encounterId: string,
  addendum_text: string,
  clinicId = 'coastalcare',
  role: StaffRole = 'doctor',
) {
  return reqJson<Encounter>(`/api/encounters/${encodeURIComponent(encounterId)}/resolve-gap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
    body: JSON.stringify({ addendum_text }),
  })
}

export function signOffEncounter(
  encounterId: string,
  doctor_name = 'Dr. Arvind Kamath (Attending)',
  clinicId = 'coastalcare',
  role: StaffRole = 'doctor',
) {
  return reqJson<Encounter>(`/api/encounters/${encodeURIComponent(encounterId)}/signoff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
    body: JSON.stringify({ doctor_name }),
  })
}

export function sendEncounterForBilling(encounterId: string, clinicId = 'coastalcare', role: StaffRole = 'doctor') {
  return reqJson<Encounter>(`/api/encounters/${encodeURIComponent(encounterId)}/send-billing`, {
    method: 'POST',
    headers: { 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
  })
}

export function updateEncounterMedications(
  encounterId: string,
  medications: SuggestedMedication[],
  clinicId = 'coastalcare',
  role: StaffRole = 'doctor',
) {
  return reqJson<Encounter & { advisory_warnings?: string[] }>(`/api/encounters/${encodeURIComponent(encounterId)}/medications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
    body: JSON.stringify({ medications }),
  })
}

export function aiEditEncounterMedications(
  encounterId: string,
  instruction: string,
  current_medications: SuggestedMedication[],
  clinicId = 'coastalcare',
  role: StaffRole = 'doctor',
) {
  return reqJson<{ medications: SuggestedMedication[]; warnings: string[]; model?: string }>(
    `/api/encounters/${encodeURIComponent(encounterId)}/medications/ai-edit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
      body: JSON.stringify({ instruction, current_medications }),
    },
  )
}

export async function fetchEncounterPdfBlob(encounterId: string, clinicId = 'coastalcare', role: StaffRole = 'doctor') {
  const res = await fetch(`/api/encounters/${encodeURIComponent(encounterId)}/packet.pdf`, {
    credentials: 'include',
    headers: { 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
  })
  if (!res.ok) {
    throw new Error(`PDF export failed (${res.status})`)
  }
  return res.blob()
}

export function resetEncounter(encounterId: string, clinicId = 'coastalcare', role: StaffRole = 'doctor') {
  return reqJson<Encounter>(`/api/encounters/${encodeURIComponent(encounterId)}/reset`, {
    method: 'POST',
    headers: { 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
  })
}

export function startVoiceSession(body: {
  encounter_id: string
  mode: 'patient_intake' | 'doctor_scribe'
  noise_cancellation_provider?: string
  language?: string
  dpdp_preauthorized?: boolean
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

export type ProofExtractionResult = {
  document_type: string
  extracted_vitals: string
  extracted_labs: string
  extracted_clinical_summary: string
  verified_addendum_line: string
  pii_redactions?: number
  model?: string
}

export function uploadEncounterProof(
  encounterId: string,
  body: {
    filename: string
    mime_type: string
    content_base64: string
    proof_label?: string
    dpdp_consent_granted?: boolean
  },
  clinicId = 'coastalcare',
  role: StaffRole = 'doctor',
) {
  return reqJson<{ encounter: Encounter; extracted: ProofExtractionResult; attachment: AttachmentItem }>(
    `/api/encounters/${encodeURIComponent(encounterId)}/upload-proof`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
      body: JSON.stringify(body),
    },
  )
}

export type DoctorPingLink = {
  token: string
  mobile_url: string
  whatsapp_text: string
  doctor_name: string
  missing_items: string[]
  expires_in_seconds: number
}

export function createDoctorPing(
  encounterId: string,
  body: { doctor_name?: string; note_for_doctor?: string },
  clinicId = 'coastalcare',
  role: StaffRole = 'billing',
) {
  return reqJson<DoctorPingLink>(`/api/encounters/${encodeURIComponent(encounterId)}/doctor-ping`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Clinic-Id': clinicId, 'X-Staff-Role': role },
    body: JSON.stringify(body),
  })
}

export type DoctorPingContext = {
  encounter: Encounter
  clinic: { id: string; name: string; city: string; attending_doctor: string }
  doctor_name: string
  note_for_doctor: string
}

export function fetchDoctorPing(token: string) {
  return reqJson<DoctorPingContext>(`/api/doctor-ping/${encodeURIComponent(token)}`)
}

export function sendDoctorPingLive(
  token: string,
  body: { draft_text: string; doctor_name?: string; is_speaking?: boolean },
) {
  return reqJson<{ ok: boolean; mobile_draft: Encounter['mobile_draft'] }>(
    `/api/doctor-ping/${encodeURIComponent(token)}/live`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  )
}

export function completeDoctorPing(
  token: string,
  body: { dictation_text: string; approve_and_lock: boolean; doctor_name?: string },
) {
  return reqJson<{ encounter: Encounter; clinic: { id: string; name: string; city: string }; doctor_name: string }>(
    `/api/doctor-ping/${encodeURIComponent(token)}/complete`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  )
}
