import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeClinicalNote,
  buildFhirClaimBundle,
  checkRoomRentCap,
  getGapQuickMacros,
  getSeedEncounters,
  redactPii,
} from './clinicalEngine'

test('redactPii masks Indian phone numbers and 12-digit Aadhaar IDs while keeping vitals', () => {
  const input =
    'Patient phone +91 98450 12345, Aadhaar 1234 5678 9012. BP 100/70 mmHg, Temp 102.4F, platelets 74,000.'
  const { redacted, count } = redactPii(input)
  assert.equal(count, 2)
  assert.ok(redacted.includes('[PHONE_REDACTED]'))
  assert.ok(redacted.includes('[ID_REDACTED]'))
  assert.ok(redacted.includes('100/70'))
  assert.ok(redacted.includes('74,000'))
})

test('Ramesh Shetty baseline flags missing vitals & NS1 at 45% readiness without guessing values', () => {
  const seeds = getSeedEncounters('2026-12-05T10:42:00.000Z')
  const ramesh = seeds.find((e) => e.id === 'IPD-104')!
  const { encounter } = analyzeClinicalNote(
    ramesh,
    'Admitting Ramesh Shetty, 52 male, high fever for 4 days with headache and body ache, platelets 74,000, suspected dengue, semi-private room, Star Health cashless.',
  )
  assert.equal(encounter.tpa_audit.claim_readiness_pct, 45)
  assert.equal(encounter.tpa_audit.denial_risk_pct, 55)
  assert.equal(encounter.tpa_audit.estimated_deduction_at_risk_inr, 26500)
  assert.equal(encounter.tpa_audit.missing_items.length, 2)
  assert.ok(encounter.soap.objective.includes('MISSING'))
  assert.ok(encounter.icd_codes.some((c) => c.code === 'A90'))
})

test('Closing vitals & NS1 gaps jumps Ramesh Shetty readiness from 45% to 95% and protects ₹26,500', () => {
  const seeds = getSeedEncounters('2026-12-05T10:42:00.000Z')
  const ramesh = seeds.find((e) => e.id === 'IPD-104')!
  const macros = getGapQuickMacros(ramesh)
  assert.equal(macros.length, 2)

  const combined = `${ramesh.doctor_dictation} ${macros.map((m) => m.macroText).join(' ')}`
  const { encounter } = analyzeClinicalNote(ramesh, combined)
  assert.equal(encounter.tpa_audit.claim_readiness_pct, 95)
  assert.equal(encounter.tpa_audit.denial_risk_pct, 5)
  assert.equal(encounter.tpa_audit.missing_items.length, 0)
  assert.equal(encounter.tpa_audit.estimated_deduction_at_risk_inr, 0)
})

test('Room-rent cap check flags Private AC Room exceeding policy cap for IPD-105', () => {
  const seeds = getSeedEncounters('2026-12-05T10:42:00.000Z')
  const lakshmi = seeds.find((e) => e.id === 'IPD-105')!
  const check = checkRoomRentCap(lakshmi)
  assert.equal(check.exceeds, true)
  assert.equal(check.excessPerDay, 2500)
  assert.equal(check.proportionateCutPct, 33)
})

test('buildFhirClaimBundle outputs NHCX FHIR R4 Claim (preauthorization) and DPDP Consent', () => {
  const seeds = getSeedEncounters('2026-12-05T10:42:00.000Z')
  const ramesh = seeds.find((e) => e.id === 'IPD-104')!
  const bundle = buildFhirClaimBundle(ramesh, 'CoastalCare Multispecialty')
  assert.equal(bundle.resourceType, 'Bundle')
  const claim = bundle.entry.find((e) => e.resource.resourceType === 'Claim')?.resource as
    | { use?: string; total?: { value: number; currency: string } }
    | undefined
  assert.ok(claim)
  assert.equal(claim?.use, 'preauthorization')
  assert.equal(claim?.total?.value, 26500)
  assert.equal(claim?.total?.currency, 'INR')
  const consent = bundle.entry.find((e) => e.resource.resourceType === 'Consent')?.resource
  assert.ok(consent)
})
