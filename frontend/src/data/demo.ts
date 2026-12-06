export type ProofId = 'consent' | 'complaint' | 'icd' | 'vitals' | 'ns1'

export type Proof = {
  id: ProofId
  label: string
  detail: string
  weight: number
  /** Keywords that resolve the proof when found in a typed or spoken addendum. */
  keywords?: string[]
  fix?: string
}

export const encounter = {
  id: 'IPD-104',
  patient: 'Ramesh Shetty',
  age: 52,
  sex: 'M',
  insurer: 'Star Health',
  policy: 'SH-KA-2291-7741',
  clinic: 'CoastalCare Hospital · Mangaluru',
  doctor: 'Dr. Arvind Kamath',
  bill: 26500,
}

export const proofs: Proof[] = [
  { id: 'consent', label: 'DPDP verbal consent', detail: 'Logged at intake · 10:42 AM', weight: 15 },
  { id: 'complaint', label: 'Chief complaint & duration', detail: 'Fever × 4 days, myalgia, headache', weight: 15 },
  { id: 'icd', label: 'ICD-10-CM diagnosis', detail: 'A90 Dengue fever (suspected)', weight: 15 },
  {
    id: 'vitals',
    label: 'Baseline vitals (BP / HR / Temp)',
    detail: 'Not stated in dictation, so it is flagged and never inferred',
    weight: 25,
    keywords: ['bp', 'vitals', 'temp', 'hr ', 'pulse', 'heart rate'],
    fix: 'BP 118/76, HR 96, Temp 101.8 °F',
  },
  {
    id: 'ns1',
    label: 'NS1 antigen lab attachment',
    detail: 'Star Health requires lab confirmation for dengue admission',
    weight: 25,
    keywords: ['ns1', 'antigen', 'lab report', 'igm'],
    fix: 'NS1 antigen positive · report attached',
  },
]

/** Proof weights total 95%; the attending physician's sign-off completes the final 5%. */
export function readinessOf(resolved: Set<ProofId>) {
  return proofs.reduce((sum, p) => sum + (resolved.has(p.id) ? p.weight : 0), 0)
}

export const initialResolved: ProofId[] = ['consent', 'complaint', 'icd']

export const queue = [
  { id: 'IPD-101', name: 'Lakshmi Rao', insurer: 'HDFC ERGO', reason: 'Knee pain, locking', status: 'Signed' as const },
  { id: 'IPD-102', name: 'Mohammed Irfan', insurer: 'New India Assurance', reason: 'Appendicitis review', status: 'With doctor' as const },
  { id: 'IPD-103', name: 'Anita Pai', insurer: 'ICICI Lombard', reason: 'High fever, chills', status: 'Waiting' as const },
  { id: 'IPD-104', name: 'Ramesh Shetty', insurer: 'Star Health', reason: 'Fever × 4 days', status: 'Checking in' as const },
]

export const intakeScript: Array<{ who: 'agent' | 'patient'; text: string }> = [
  { who: 'agent', text: 'ClinicaVoice Ward Copilot ready. Confirm patient DPDP consent and dictate the admission summary.' },
  { who: 'patient', text: 'DPDP consent logged. Admitting Ramesh Shetty, 52 male, semi-private ward, Star Health cashless.' },
  { who: 'agent', text: 'Got it. State chief complaint, duration, and any preliminary lab counts.' },
  { who: 'patient', text: 'High fever for 4 days with severe headache and myalgia. Outside CBC shows platelets 74,000, suspected dengue.' },
  { who: 'agent', text: 'Any known drug allergies or comorbidity notes?' },
  { who: 'patient', text: 'No known drug allergies. Admit for IV Ringer Lactate and platelet monitoring.' },
]

export const intakeFields = [
  { label: 'DPDP consent', value: 'Verbal consent logged · 10:42 AM', after: 2 },
  { label: 'Admitting complaint', value: 'High fever × 4d, headache, myalgia', after: 4 },
  { label: 'Duration / Ward', value: '4 days · Semi-Private Ward', after: 4 },
  { label: 'Allergies', value: 'None reported', after: 6 },
]

export const sampleDictation =
  'Ramesh Shetty, 52, fever for 4 days with myalgia and retro-orbital headache. CBC shows platelets 1.1 lakh. Suspect dengue fever without warning signs. Admit for observation, IV fluids, paracetamol as needed, avoid NSAIDs. Cashless under Star Health.'

export const soapNote = {
  S: '52 y/o male, fever × 4 days with myalgia and retro-orbital headache. Allergy: Penicillin.',
  O: 'CBC: platelets 1.1 lakh/µL. Vitals were not stated in the dictation and are flagged for capture.',
  A: 'Dengue fever without warning signs (suspected).',
  P: 'Admit for observation, IV fluids, paracetamol PRN, avoid NSAIDs. Prescription awaits physician approval.',
  codes: [
    { code: 'A90', label: 'Dengue fever [classical dengue]' },
    { code: 'R51.9', label: 'Headache, unspecified' },
  ],
}

export const inr = (n: number) => '₹' + n.toLocaleString('en-IN')
