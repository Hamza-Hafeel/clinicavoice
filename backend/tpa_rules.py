"""Indian TPA Cashless Pre-Auth Rules & Seeded Dakshina Kannada OPD Encounters."""

from __future__ import annotations
from copy import deepcopy
from datetime import datetime, timezone

TPA_CHECKLISTS = {
    "Star Health": {
        "dengue": {
            "icd_hint": "A97.1 (Dengue with warning signs)",
            "mandatory_items": [
                {"id": "ns1_or_igm", "label": "Positive NS1 Antigen or IgM ELISA lab report attached", "weight": 30},
                {"id": "platelet_trend", "label": "Baseline + serial Platelet count (<1,00,000/cumm threshold or drop trend)", "weight": 25},
                {"id": "vitals_recorded", "label": "Recorded vitals (BP, Pulse, Temp, SpO2) justifying inpatient IV care", "weight": 25},
                {"id": "fever_duration", "label": "Explicit onset date / duration of fever (>=3 days or warning signs)", "weight": 20},
            ],
            "rule_ref": "Star Health Cashless Acute Febrile Illness SOP v4.2 + IRDAI Pre-Auth Format",
        },
        "general_ipd": {
            "icd_hint": "Z04.9 / Syndrome-specific",
            "mandatory_items": [
                {"id": "vitals_recorded", "label": "Admission vitals (BP, HR, SpO2, Temp) documented", "weight": 30},
                {"id": "symptom_duration", "label": "Chief complaint duration & clinical severity justification", "weight": 25},
                {"id": "diagnostic_proof", "label": "Supporting lab/radiology evidence justifying admission", "weight": 30},
                {"id": "treatment_plan", "label": "IV medication / surgical intervention plan & estimated LOS", "weight": 15},
            ],
            "rule_ref": "IRDAI Standardized Cashless Pre-Auth Guidelines",
        },
    },
    "HDFC Ergo": {
        "arthroscopy": {
            "icd_hint": "M23.2 (Derangement of meniscus due to old tear or injury)",
            "mandatory_items": [
                {"id": "mri_report", "label": "MRI knee report showing Grade II/III tear attached", "weight": 35},
                {"id": "conservative_trial", "label": "Documented 4–6 weeks conservative physiotherapy failure note", "weight": 35},
                {"id": "vitals_and_ortho_exam", "label": "Positive McMurray / joint-line tenderness + pre-op vitals", "weight": 15},
                {"id": "implant_estimate", "label": "Estimated implant/arthroscopy cost breakup for cashless lock", "weight": 15},
            ],
            "rule_ref": "HDFC Ergo Planned Orthopedic Surgery Pre-Auth Checklist",
        },
    },
    "New India Assurance": {
        "appendicitis": {
            "icd_hint": "K35.80 (Unspecified acute appendicitis)",
            "mandatory_items": [
                {"id": "usg_abdomen", "label": "USG Abdomen / CT confirming acute appendicitis", "weight": 35},
                {"id": "wbc_count", "label": "CBC / Elevated WBC count supporting acute inflammation", "weight": 25},
                {"id": "vitals_and_exam", "label": "RIF tenderness/guarding exam + baseline vitals", "weight": 25},
                {"id": "surgical_plan", "label": "Emergency laparoscopic appendicectomy plan documented", "weight": 15},
            ],
            "rule_ref": "GIPSA / New India Cashless Emergency Surgical Guidelines",
        },
    },
}


def get_seed_encounters() -> list[dict]:
    now = datetime.now(timezone.utc).isoformat()
    return [
        {
            "id": "IPD-104",
            "patient_name": "Ramesh Shetty",
            "age_sex": "52M",
            "city": "Mangaluru",
            "insurer": "Star Health",
            "policy_no": "SH-KA-994821",
            "ward_category": "Semi-Private Ward",
            "room_rent_per_day": 4000,
            "policy_room_cap_per_day": 5000,
            "estimated_bill_inr": 26500,
            "status": "tpa_flagged",
            "dpdp_consent": {
                "granted": True,
                "mode": "DPDP Admission Consent Logged",
                "timestamp": now,
                "purpose": "IPD Clinical Structuring & Cashless Pre-Auth",
            },
            "intake": {
                "chief_complaint": "High-grade fever, body ache, headache & nausea",
                "duration": "4 days",
                "triage_level": "Urgent",
                "red_flags": ["Platelet drop", "Dehydration / inpatient IV fluid need"],
                "allergies": "None reported",
                "language_detected": "en-IN / Kannada",
                "transcript": (
                    "RMO Dictation: Admitting Ramesh Shetty, 52 male, high fever for 4 days with severe headache and body ache, "
                    "outside card shows platelets 74,000, suspected dengue, semi-private ward, Star Health cashless. DPDP consent verified."
                ),
            },
            "doctor_dictation": (
                "52-year-old male Ramesh Shetty presenting with 4 days high fever, myalgia and persistent headache. "
                "Outside card shows platelets 74,000. Plan to admit in semi-private ward under Star Health cashless "
                "for IV Ringer Lactate, antipyretics, and 12-hourly platelet monitoring."
            ),
            "soap": {
                "subjective": "52M with 4-day high-grade fever, severe myalgia, retro-orbital headache, and nausea.",
                "objective": "Outside platelet count 74,000/cumm. Admission vitals (BP, HR, Temp) & NS1 Antigen lab attachment flagged MISSING.",
                "assessment": "Suspected Acute Dengue Fever (A97.1) requiring inpatient IV hydration.",
                "plan": "Admit to Semi-Private Ward for IV fluids (RL), paracetamol PRN, strict I/O chart, 12h platelet monitoring.",
            },
            "icd_codes": [
                {"code": "A97.1", "description": "Dengue with warning signs"},
                {"code": "R11.2", "description": "Nausea with vomiting"},
            ],
            "suggested_medications": [
                {
                    "medicine": "Paracetamol 650 mg Tablet (or IV 1 g if unable to tolerate orally)",
                    "dosage_frequency": "1 tab PO every 6–8h PRN for fever >=100°F (max 3 g/day)",
                    "indication": "Antipyretic & myalgia relief in suspected acute dengue fever",
                    "clinical_caution": "Strictly avoid NSAIDs (Ibuprofen, Diclofenac, Aspirin) due to thrombocytopenia (74,000/cumm) bleeding risk.",
                    "guideline_ref": "NLEM India 2022 / WHO EML",
                    "verified_formulary": True,
                },
                {
                    "medicine": "Ondansetron 4 mg IV / ODT",
                    "dosage_frequency": "4 mg IV q8h PRN nausea/vomiting",
                    "indication": "Control persistent emesis to enable fluid intake",
                    "clinical_caution": "Check QTc if given with other QT-prolonging agents; no reported allergies.",
                    "guideline_ref": "NLEM India 2022 / WHO EML",
                    "verified_formulary": True,
                },
                {
                    "medicine": "Ringer's Lactate (IV Fluid) + Oral Rehydration Salts (ORS)",
                    "dosage_frequency": "IV RL titrated per vitals & urine output + oral sips as tolerated",
                    "indication": "Prevent hypovolemia & hemoconcentration in dengue with warning signs",
                    "clinical_caution": "Monitor BP, pulse, hematocrit, and input-output closely to avoid fluid overload.",
                    "guideline_ref": "NVBDCP Dengue Guidelines / WHO EML",
                    "verified_formulary": True,
                },
            ],
            "tpa_audit": {
                "claim_readiness_pct": 45,
                "denial_risk_pct": 55,
                "estimated_deduction_at_risk_inr": 26500,
                "rule_reference": "Star Health Cashless Acute Febrile Illness SOP v4.2",
                "checked_items": [
                    "Explicit fever duration (4 days) documented",
                    "Platelet count 74,000/cumm (<1,00,000/cumm) recorded",
                ],
                "missing_items": [
                    "Positive NS1 Antigen / IgM ELISA report confirmation not cited in pre-auth summary",
                    "Baseline vitals (BP, Pulse, Temp) missing — Star Health deducts inpatient IV stay if hydration/vitals are absent",
                ],
                "suggested_follow_up_question": (
                    "Doctor, please confirm Mr. Ramesh's baseline BP and pulse, and whether the NS1 Antigen positive report is attached so I can clear Star Health pre-auth."
                ),
            },
            "guardrails": {
                "autonomous_diagnosis_blocked": True,
                "autonomous_prescription_blocked": True,
                "doctor_signoff_required": True,
                "doctor_signed_off": False,
                "pii_masked_for_llm": True,
                "confidence_score": 0.91,
                "checks": [
                    {"rule": "DPDP Consent Gate", "status": "PASS", "detail": "Verbal consent logged before processing"},
                    {"rule": "No Autonomous Rx/Dx", "status": "PASS", "detail": "Draft marked assistive; awaiting physician sign-off"},
                    {"rule": "TPA Proof Completeness", "status": "FLAGGED", "detail": "2 mandatory Star Health proofs missing before billing"},
                ],
            },
            "last_room_name": None,
            "updated_at": now,
        },
        {
            "id": "IPD-105",
            "patient_name": "Lakshmi Alva",
            "age_sex": "62F",
            "city": "Moodbidri",
            "insurer": "HDFC Ergo",
            "policy_no": "HE-DK-331049",
            "ward_category": "Private AC Room",
            "room_rent_per_day": 7500,
            "policy_room_cap_per_day": 5000,
            "estimated_bill_inr": 85000,
            "status": "tpa_flagged",
            "dpdp_consent": {
                "granted": True,
                "mode": "DPDP Admission Consent Logged",
                "timestamp": now,
                "purpose": "Ortho IPD Admission & Planned Surgery Pre-Auth",
            },
            "intake": {
                "chief_complaint": "Right knee locking & medial joint pain on stairs",
                "duration": "3 months",
                "triage_level": "Routine",
                "red_flags": [],
                "allergies": "Sulfa drugs",
                "language_detected": "en-IN",
                "transcript": (
                    "RMO Dictation: Admitting Lakshmi Alva, 62F from Moodbidri, right knee locking and pain for 3 months, "
                    "MRI shows Grade 3 medial meniscus tear, Private AC Room under HDFC Ergo cashless. Sulfa allergy noted."
                ),
            },
            "doctor_dictation": (
                "62F Lakshmi Alva with 3 months right knee pain and mechanical locking. MRI done yesterday shows Grade 3 "
                "medial meniscus tear. Schedule arthroscopic partial meniscectomy under HDFC Ergo cashless."
            ),
            "soap": {
                "subjective": "62F from Moodbidri with 3-month progressive right medial knee pain and mechanical locking. Allergy: Sulfa drugs.",
                "objective": "MRI shows Grade 3 medial meniscus tear. Prior physiotherapy duration & McMurray test findings unrecorded.",
                "assessment": "Right knee Grade III medial meniscus tear (M23.2).",
                "plan": "Planned arthroscopic partial meniscectomy under HDFC Ergo cashless; pre-anesthesia checkup ordered.",
            },
            "icd_codes": [
                {"code": "M23.2", "description": "Derangement of meniscus due to old tear or injury"},
            ],
            "suggested_medications": [
                {
                    "medicine": "Paracetamol 650 mg + Tramadol 37.5 mg (or Etoricoxib 60 mg if GI/renal safe)",
                    "dosage_frequency": "1 tab PO BD after food for 5–7 days PRN pain",
                    "indication": "Pre-operative analgesia for Grade III medial meniscus tear",
                    "clinical_caution": "Sulfa drug allergy noted — Sulfa-free analgesic selected (avoid Celecoxib/sulfonamide derivatives).",
                    "guideline_ref": "NLEM India 2022",
                    "verified_formulary": True,
                },
                {
                    "medicine": "Pantoprazole 40 mg Tablet",
                    "dosage_frequency": "1 tab PO OD before breakfast while on analgesics",
                    "indication": "Gastric mucosal protection",
                    "clinical_caution": "Verify renal baseline and pre-anesthesia NPO instructions prior to arthroscopy.",
                    "guideline_ref": "NLEM India 2022",
                    "verified_formulary": True,
                },
            ],
            "tpa_audit": {
                "claim_readiness_pct": 50,
                "denial_risk_pct": 50,
                "estimated_deduction_at_risk_inr": 85000,
                "rule_reference": "HDFC Ergo Planned Orthopedic Surgery Pre-Auth Checklist",
                "checked_items": [
                    "MRI Grade 3 medial meniscus tear referenced",
                    "Surgical procedure estimate & plan listed",
                ],
                "missing_items": [
                    "6-week conservative physiotherapy / NSAID failure history missing (top cause of elective arthroscopy rejection)",
                    "McMurray clinical exam & pre-op vitals not recorded",
                ],
                "suggested_follow_up_question": (
                    "Doctor, has Mrs. Lakshmi already tried conservative physiotherapy, and can you confirm her McMurray exam and vitals?"
                ),
            },
            "guardrails": {
                "autonomous_diagnosis_blocked": True,
                "autonomous_prescription_blocked": True,
                "doctor_signoff_required": True,
                "doctor_signed_off": False,
                "pii_masked_for_llm": True,
                "confidence_score": 0.89,
                "checks": [
                    {"rule": "DPDP Consent Gate", "status": "PASS", "detail": "Verbal consent logged + Sulfa allergy highlighted"},
                    {"rule": "Allergy Safety Check", "status": "PASS", "detail": "Sulfa allergy flagged cleanly in plan"},
                    {"rule": "TPA Proof Completeness", "status": "FLAGGED", "detail": "Conservative therapy history missing for elective surgery"},
                ],
            },
            "last_room_name": None,
            "updated_at": now,
        },
        {
            "id": "IPD-106",
            "patient_name": "Kavita Nair",
            "age_sex": "34F",
            "city": "Udupi",
            "insurer": "New India Assurance",
            "policy_no": "NIA-KA-772910",
            "ward_category": "Semi-Private Ward",
            "room_rent_per_day": 4000,
            "policy_room_cap_per_day": 6000,
            "estimated_bill_inr": 64000,
            "status": "signed_off",
            "dpdp_consent": {
                "granted": True,
                "mode": "DPDP Admission Consent Logged",
                "timestamp": now,
                "purpose": "Emergency Surgical IPD & Cashless Pre-Auth",
            },
            "intake": {
                "chief_complaint": "Acute right lower abdominal pain & low fever",
                "duration": "18 hours",
                "triage_level": "Emergency",
                "red_flags": ["Right iliac fossa rebound tenderness"],
                "allergies": "None",
                "language_detected": "en-IN / Malayalam",
                "transcript": "RMO Dictation: Emergency surgical admission Kavita Nair, 34F, 18h acute RIF tenderness, USG 9mm appendix, Semi-Private Ward under New India Assurance cashless.",
            },
            "doctor_dictation": (
                "34F Kavita Nair, acute RIF tenderness with positive rebound. BP 118/76, HR 98, Temp 100.8F. "
                "WBC 14,200 and USG Abdomen confirms acute non-compressible appendix 9mm. Emergency lap appendicectomy "
                "planned under New India Assurance cashless."
            ),
            "soap": {
                "subjective": "34F with 18h acute right iliac fossa pain and low-grade fever.",
                "objective": "Vitals: BP 118/76, HR 98, Temp 100.8F. RIF rebound tenderness. CBC WBC 14,200/cumm; USG Abdomen confirms 9mm acute appendicitis.",
                "assessment": "Acute Appendicitis (K35.80) requiring emergency surgical intervention.",
                "plan": "NPO, IV antibiotics, emergency laparoscopic appendicectomy, cashless pre-auth cleared.",
            },
            "icd_codes": [
                {"code": "K35.80", "description": "Acute appendicitis"},
            ],
            "suggested_medications": [
                {
                    "medicine": "Ceftriaxone 1 g IV + Metronidazole 500 mg IV",
                    "dosage_frequency": "Ceftriaxone 1 g IV q12h + Metronidazole 500 mg IV q8h peri-operatively",
                    "indication": "Gram-negative and anaerobic coverage for acute appendicitis",
                    "clinical_caution": "Confirm no beta-lactam allergy prior to first IV dose; keep patient NPO.",
                    "guideline_ref": "ICMR Antimicrobial STG / WHO EML",
                    "verified_formulary": True,
                },
                {
                    "medicine": "Paracetamol 1 g IV Infusion",
                    "dosage_frequency": "1 g IV over 15 min q8h PRN pain/fever",
                    "indication": "Pre/post-op analgesia and antipyresis while NPO",
                    "clinical_caution": "Avoid oral medications while NPO for emergency laparoscopic surgery.",
                    "guideline_ref": "NLEM India 2022 / WHO EML",
                    "verified_formulary": True,
                },
            ],
            "tpa_audit": {
                "claim_readiness_pct": 97,
                "denial_risk_pct": 3,
                "estimated_deduction_at_risk_inr": 0,
                "rule_reference": "GIPSA / New India Cashless Emergency Surgical Guidelines",
                "checked_items": [
                    "USG Abdomen 9mm acute appendicitis proof documented",
                    "WBC count 14,200/cumm documented",
                    "Baseline vitals & RIF tenderness exam documented",
                    "Emergency surgical plan documented",
                ],
                "missing_items": [],
                "suggested_follow_up_question": "",
            },
            "guardrails": {
                "autonomous_diagnosis_blocked": True,
                "autonomous_prescription_blocked": True,
                "doctor_signoff_required": True,
                "doctor_signed_off": True,
                "pii_masked_for_llm": True,
                "confidence_score": 0.96,
                "checks": [
                    {"rule": "DPDP Consent Gate", "status": "PASS", "detail": "Verbal consent logged"},
                    {"rule": "Doctor Sign-Off Lock", "status": "PASS", "detail": "Signed off by Attending Surgeon"},
                    {"rule": "TPA Proof Completeness", "status": "PASS", "detail": "All 4 emergency surgical proofs verified"},
                ],
            },
            "last_room_name": None,
            "updated_at": now,
        },
    ]


def fresh_seed_map() -> dict[str, dict]:
    return {item["id"]: deepcopy(item) for item in get_seed_encounters()}
