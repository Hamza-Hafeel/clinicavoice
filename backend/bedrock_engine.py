"""AWS Bedrock (via OpenRouter Claude) clinical structuring, TPA audit & Zespan observability engine."""

from __future__ import annotations
import json
import os
import re
from contextlib import nullcontext
from typing import Any
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

_zespan_client = None
try:
    import zespan

    zsp_key = os.getenv("ZESPAN_API_KEY", "").strip()
    zsp_pid = os.getenv("ZESPAN_PROJECT_ID", "").strip()
    if zsp_key and zsp_pid:
        _zespan_client = zespan.init(
            api_key=zsp_key,
            project_id=zsp_pid,
            environment=os.getenv("ZESPAN_ENV", "development"),
            redact_pii=True,
            guardrail_spans=True,
            autopatch=True,
        )
        zespan.patch_openai(guardrails={"pre": True, "post": True})
except Exception:
    zespan = None  # type: ignore

AUDIT_TOOL = {
    "type": "function",
    "function": {
        "name": "emit_clinical_audit",
        "description": "Emit structured ABDM SOAP note, ICD-10 hints, Indian TPA claim readiness audit, and clinical guardrails.",
        "parameters": {
            "type": "object",
            "properties": {
                "soap": {
                    "type": "object",
                    "properties": {
                        "subjective": {"type": "string"},
                        "objective": {"type": "string"},
                        "assessment": {"type": "string"},
                        "plan": {"type": "string"},
                    },
                    "required": ["subjective", "objective", "assessment", "plan"],
                },
                "icd_codes": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "code": {"type": "string"},
                            "description": {"type": "string"},
                        },
                        "required": ["code", "description"],
                    },
                },
                "suggested_medications": {
                    "type": "array",
                    "description": "Evidence-based, disease-specific assistive medication recommendations cross-checked against patient allergies and contraindications for physician review.",
                    "items": {
                        "type": "object",
                        "properties": {
                            "medicine": {"type": "string", "description": "Generic drug name, strength, and formulation (e.g. Paracetamol 650 mg Tablet)"},
                            "dosage_frequency": {"type": "string", "description": "Route, dose, frequency, and duration (e.g. 1 tab PO q6h PRN fever x 3-5 days)"},
                            "indication": {"type": "string", "description": "Specific condition or symptom targeted"},
                            "clinical_caution": {"type": "string", "description": "Allergy check, renal/hepatic or disease-specific contraindication note"},
                        },
                        "required": ["medicine", "dosage_frequency", "indication", "clinical_caution"],
                    },
                },
                "triage_level": {"type": "string", "enum": ["Routine", "Urgent", "Emergency"]},
                "red_flags": {"type": "array", "items": {"type": "string"}},
                "tpa_audit": {
                    "type": "object",
                    "properties": {
                        "claim_readiness_pct": {"type": "integer"},
                        "denial_risk_pct": {"type": "integer"},
                        "estimated_deduction_at_risk_inr": {"type": "integer"},
                        "rule_reference": {"type": "string"},
                        "checked_items": {"type": "array", "items": {"type": "string"}},
                        "missing_items": {"type": "array", "items": {"type": "string"}},
                        "suggested_follow_up_question": {"type": "string"},
                    },
                    "required": [
                        "claim_readiness_pct",
                        "denial_risk_pct",
                        "estimated_deduction_at_risk_inr",
                        "rule_reference",
                        "checked_items",
                        "missing_items",
                        "suggested_follow_up_question",
                    ],
                },
                "guardrail_summary": {
                    "type": "object",
                    "properties": {
                        "confidence_score": {"type": "number"},
                        "hallucination_risk": {"type": "string", "enum": ["LOW", "MEDIUM"]},
                        "safety_notes": {"type": "array", "items": {"type": "string"}},
                    },
                    "required": ["confidence_score", "hallucination_risk", "safety_notes"],
                },
            },
            "required": ["soap", "icd_codes", "suggested_medications", "triage_level", "red_flags", "tpa_audit", "guardrail_summary"],
        },
    },
}


def _get_client() -> OpenAI:
    return OpenAI(
        base_url=os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"),
        api_key=os.getenv("OPENROUTER_API_KEY", ""),
    )


def redact_pii_preview(text: str) -> tuple[str, int]:
    """DPDP hygiene helper: masks phone/Aadhaar-like numbers before clinical LLM reasoning."""
    redacted = text
    count = 0
    for pattern, token in [
        (r"\+?\d[\d\s-]{8,13}\d", "[PHONE_REDACTED]"),
        (r"\b\d{4}\s?\d{4}\s?\d{4}\b", "[ID_REDACTED]"),
    ]:
        redacted, n = re.subn(pattern, token, redacted)
        count += n
    return redacted, count


def _extract_json(raw: str) -> dict[str, Any]:
    text = (raw or "").strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL)
    if fence:
        text = fence.group(1)
    start = text.find("{")
    if start == -1:
        raise ValueError(f"No JSON object found in response: {text[:120]}")
    decoder = json.JSONDecoder(strict=False)
    obj, _ = decoder.raw_decode(text[start:])
    return obj


def record_physician_signoff_span(encounter_id: str, doctor_name: str) -> None:
    """Emits a human-in-the-loop approval span to Zespan when physician signs off."""
    if zespan and _zespan_client is not None:
        try:
            zespan.record_approval(
                kind="physician_clinical_signoff",
                outcome="approved",
                actor_role="attending_physician",
                ref=f"{encounter_id}:{doctor_name}",
            )
            _zespan_client.flush()
        except Exception:
            pass


def is_self_pay(insurer: str) -> bool:
    val = (insurer or "").strip().lower()
    return val in {
        "",
        "none",
        "no insurance",
        "no insurance (self-pay)",
        "self-pay",
        "self pay",
        "cash",
        "self-pay (cash)",
        "self-pay / cash",
        "none (self-pay)",
    }


def analyze_clinical_transcript(
    insurer: str,
    intake_transcript: str,
    doctor_dictation: str,
    existing_tpa_context: str = "",
    use_smart_model: bool = False,
    encounter_id: str = "OPD-SESSION",
    age_sex: str = "",
    allergies: str = "None reported",
) -> dict[str, Any]:
    """
    Runs AWS Bedrock (Claude Haiku 5.5 fast / Sonnet 5.5 smart) wrapped with Zespan observability:
    1) Structure ABDM/FHIR-ready SOAP note, ICD-10 hints, & disease-specific assistive medication suggestions,
    2) Audit the note against Indian TPA cashless checklists (denial risk + missing proof),
    3) Output guardrail flags & a crisp spoken follow-up prompt.
    """
    masked_intake, red_1 = redact_pii_preview(intake_transcript or "")
    masked_doc, red_2 = redact_pii_preview(doctor_dictation or "")
    model = os.getenv(
        "BEDROCK_SMART_MODEL" if use_smart_model else "BEDROCK_FAST_MODEL",
        "anthropic/claude-haiku-5.5",
    )

    system_prompt = (
        "You are ClinicaVoice's Clinical Structuring, Evidence-Based Clinical Decision Support & Indian TPA Pre-Auth Guardrail engine running on AWS Bedrock.\n"
        "STRICT SAFETY, PHARMACOLOGY & COMPLIANCE RULES:\n"
        "- Never finalize prescriptions autonomously; frame all diagnoses and medication suggestions as assistive clinical recommendations requiring attending physician sign-off.\n"
        "- Never fabricate vitals, lab values, or consent if missing in the transcript.\n"
        "- MEDICATION RECOMMENDATIONS (`suggested_medications` AND summarized in `soap.plan`):\n"
        "  * Based on the patient's symptoms, age/sex, suspected condition/disease, and reported allergies, recommend 2-3 targeted, evidence-based first-line medicines following standard Indian clinical guidelines (ICMR/MoHFW).\n"
        "  * Suggest proper disease-appropriate therapy—never random or shotgun drugs (e.g., avoid unnecessary broad-spectrum antibiotics for uncomplicated viral fever/dengue; target bacterial infections, acute gastritis, respiratory infections, pain, etc. appropriately).\n"
        "  * ALWAYS cross-check reported allergies (e.g., if Sulfa allergy, avoid sulfonamides/cotrimoxazole; if penicillin allergy, avoid amoxicillin/beta-lactams) and disease contraindications (e.g., in suspected dengue/thrombocytopenia, strictly avoid NSAIDs like ibuprofen/diclofenac/aspirin and prefer paracetamol + hydration/ORS/IV RL + antiemetic if vomiting).\n"
        "  * Provide exact generic name + strength, clear dosage/frequency/duration, clinical indication, and safety/contraindication caution.\n"
        "- Audit strictly against the 4 core Indian TPA clinical proofs for the stated case:\n"
        "  * Acute admissions (dengue/infections): (1) duration/onset, (2) confirmed lab report (NS1/IgM/CBC), (3) platelet/CBC count, (4) baseline vitals (BP/HR/Temp).\n"
        "  * Elective surgeries (arthroscopy/ortho): (1) imaging proof (MRI/USG), (2) conservative physio/medical trial note, (3) exam + pre-op vitals, (4) procedure plan.\n"
        "  * Emergency surgery: (1) imaging proof, (2) lab proof, (3) baseline vitals + exam, (4) emergency surgical plan.\n"
        "- Only list items in `missing_items` if they are truly absent across BOTH intake and doctor dictation/addendum.\n"
        "- Keep all strings concise (1-2 sentences each) and always call `emit_clinical_audit`."
    )

    self_pay = is_self_pay(insurer)
    user_prompt = (
        f"Billing / Insurer Mode: {'Self-Pay / Cash (No Insurance / No TPA — do not invent insurer gaps; set missing_items=[] and denial_risk_pct=0)' if self_pay else (insurer or 'Star Health')}\n"
        f"Patient Age/Sex: {age_sex or 'Adult'}\n"
        f"Reported Allergies: {allergies or 'None reported'}\n"
        f"DPDP PII Redactions Applied: {red_1 + red_2}\n"
        f"Extra Context: {existing_tpa_context or 'None'}\n\n"
        f"Patient Intake Transcript:\n{masked_intake or 'Not provided yet.'}\n\n"
        f"Doctor Dictation & Addenda:\n{masked_doc or 'Not provided yet.'}"
    )

    trace_ctx = (
        zespan.with_zespan_trace(
            session_id=encounter_id,
            tags={"insurer": insurer or "Star Health", "app": "ClinicaVoice"},
        )
        if zespan and _zespan_client is not None
        else nullcontext()
    )
    agent_ctx = (
        zespan.with_agent(
            name="ClinicaVoice-PreAuth-Auditor",
            role="clinical_tpa_guardrail",
        )
        if zespan and _zespan_client is not None
        else nullcontext()
    )

    client = _get_client()
    with trace_ctx:
        with agent_ctx:
            completion = client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                tools=[AUDIT_TOOL],
                tool_choice={"type": "function", "function": {"name": "emit_clinical_audit"}},
                temperature=0.1,
                max_tokens=2800,
            )

    if zespan and _zespan_client is not None:
        try:
            _zespan_client.flush()
        except Exception:
            pass

    msg = completion.choices[0].message
    if msg.tool_calls:
        raw_args = msg.tool_calls[0].function.arguments
        try:
            parsed = json.loads(raw_args)
        except json.JSONDecodeError:
            parsed = _extract_json(raw_args)
    else:
        parsed = _extract_json(msg.content or "{}")

    tpa = parsed.setdefault("tpa_audit", {})
    if self_pay:
        tpa["claim_readiness_pct"] = 100
        tpa["denial_risk_pct"] = 0
        tpa["estimated_deduction_at_risk_inr"] = 0
        tpa["rule_reference"] = "Self-Pay OPD · Direct Cash / UPI Settlement (No TPA Claim Required)"
        tpa["checked_items"] = [
            "No insurer pre-auth required (Self-Pay / Cash visit)",
            "ABDM SOAP clinical note & itemized OPD settlement ready",
        ]
        tpa["missing_items"] = []
        tpa["suggested_follow_up_question"] = ""
    else:
        missing = tpa.get("missing_items") or []
        checked = tpa.get("checked_items") or []
        readiness = int(tpa.get("claim_readiness_pct", 50))
        if not missing and len(checked) >= 2:
            readiness = max(readiness, 95)
            tpa["suggested_follow_up_question"] = ""
        elif missing:
            readiness = min(readiness, 78)
        tpa["claim_readiness_pct"] = max(0, min(100, readiness))
        tpa["denial_risk_pct"] = 100 - tpa["claim_readiness_pct"]

    parsed["_meta"] = {
        "model": completion.model or model,
        "pii_redactions": red_1 + red_2,
        "zespan_traced": _zespan_client is not None,
        "usage": {
            "prompt_tokens": getattr(completion.usage, "prompt_tokens", 0),
            "completion_tokens": getattr(completion.usage, "completion_tokens", 0),
        },
    }
    return parsed
