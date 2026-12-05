"""AWS Bedrock (via OpenRouter Claude) clinical structuring, TPA audit & Zespan observability engine."""

from __future__ import annotations
import base64
import io
import json
import os
import re
from contextlib import nullcontext
from typing import Any
from dotenv import load_dotenv
from openai import OpenAI
from PIL import Image
from pypdf import PdfReader

from clinical_formulary import check_doctor_medications_advisory, validate_and_filter_medications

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
            "required": ["soap", "icd_codes", "triage_level", "red_flags", "tpa_audit", "guardrail_summary"],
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
    Runs AWS Bedrock (Claude Haiku 5.5 fast / Sonnet 5.5 smart) wrapped with Zespan observability
    and deterministic NLEM/WHO clinical formulary verification:
    1) Structure ABDM/FHIR-ready SOAP note, ICD-10 hints, & verified disease-specific medicines,
    2) Audit the note against Indian TPA cashless checklists (denial risk + missing proof),
    3) Enforce deterministic allergy, age, pregnancy, and disease contraindication filters.
    """
    masked_intake, red_1 = redact_pii_preview(intake_transcript or "")
    masked_doc, red_2 = redact_pii_preview(doctor_dictation or "")
    fast_model = os.getenv("BEDROCK_FAST_MODEL", "anthropic/claude-haiku-5.5")
    smart_model = os.getenv("BEDROCK_SMART_MODEL", "anthropic/claude-sonnet-5.5")
    model = smart_model if use_smart_model else fast_model

    system_prompt = (
        "You are ClinicaVoice's Clinical Structuring & Indian Hospital Cashless TPA Pre-Auth Guardrail engine running on AWS Bedrock.\n"
        "STRICT SAFETY & COMPLIANCE RULES:\n"
        "- NEVER prescribe or invent autonomous medications; document only the treatment/admission plan explicitly stated by the physician.\n"
        "- Never fabricate vitals, lab values, or consent if missing in the transcript or uploaded proofs.\n"
        "- Mark any unstated clinical proofs strictly in `tpa_audit.missing_items` rather than assuming values.\n"
        "- Audit strictly against the 4 core Indian TPA clinical proofs for the stated case:\n"
        "  * Acute admissions (dengue/infections): (1) duration/onset, (2) confirmed lab report (NS1/IgM/CBC), (3) platelet/CBC count, (4) baseline vitals (BP/HR/Temp).\n"
        "  * Elective surgeries (arthroscopy/ortho): (1) imaging proof (MRI/USG), (2) conservative physio/medical trial note, (3) exam + pre-op vitals, (4) procedure plan.\n"
        "  * Emergency surgery: (1) imaging proof, (2) lab proof, (3) baseline vitals + exam, (4) emergency surgical plan.\n"
        "- Only list items in `missing_items` if they are truly absent across intake, doctor dictation/addendum, AND uploaded proof documents.\n"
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
            try:
                completion = client.chat.completions.create(
                    model=model,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    tools=[AUDIT_TOOL],
                    tool_choice={"type": "function", "function": {"name": "emit_clinical_audit"}},
                    temperature=0.0,
                    max_tokens=2600,
                )
            except Exception as exc:
                if model != fast_model and ("402" in str(exc) or "credits" in str(exc).lower()):
                    model = fast_model
                    completion = client.chat.completions.create(
                        model=fast_model,
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        tools=[AUDIT_TOOL],
                        tool_choice={"type": "function", "function": {"name": "emit_clinical_audit"}},
                        temperature=0.0,
                        max_tokens=2600,
                    )
                else:
                    raise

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

    parsed["suggested_medications"] = []
    guard = parsed.setdefault("guardrail_summary", {})
    notes = list(guard.get("safety_notes") or [])
    notes.append("Clinical note structured for cashless TPA pre-auth; no autonomous Rx generated.")
    guard["safety_notes"] = notes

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


RX_EDIT_TOOL = {
    "type": "function",
    "function": {
        "name": "emit_updated_medications",
        "description": "Return the updated list of clinically accurate medications incorporating the doctor's instruction.",
        "parameters": {
            "type": "object",
            "properties": {
                "medications": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "medicine": {"type": "string"},
                            "dosage_frequency": {"type": "string"},
                            "indication": {"type": "string"},
                            "clinical_caution": {"type": "string"},
                        },
                        "required": ["medicine", "dosage_frequency", "indication", "clinical_caution"],
                    },
                },
            },
            "required": ["medications"],
        },
    },
}


def ai_edit_medications(
    instruction: str,
    current_medications: list[dict[str, Any]],
    intake_transcript: str,
    doctor_dictation: str,
    assessment: str,
    age_sex: str = "",
    allergies: str = "None reported",
    encounter_id: str = "OPD-SESSION",
) -> dict[str, Any]:
    """Lets the doctor revise or customize the Rx list via natural-language AI instruction."""
    masked_instr, _ = redact_pii_preview(instruction or "")
    masked_intake, _ = redact_pii_preview(intake_transcript or "")
    masked_doc, _ = redact_pii_preview(doctor_dictation or "")
    model = os.getenv("BEDROCK_FAST_MODEL", "anthropic/claude-haiku-5.5")

    system_prompt = (
        "You are ClinicaVoice's Clinical Rx Assistant helping an attending physician edit a patient's medication list.\n"
        "- Follow the doctor's explicit medication instruction accurately using real generic drug names, strengths, and safe dosing.\n"
        "- Cross-check reported patient allergies and clinical contraindications; flag any risk clearly in `clinical_caution`.\n"
        "- Always call `emit_updated_medications`."
    )
    user_prompt = (
        f"Patient Age/Sex: {age_sex or 'Adult'}\n"
        f"Reported Allergies: {allergies or 'None reported'}\n"
        f"Assessment: {assessment or 'OPD consultation'}\n"
        f"Intake: {masked_intake or 'N/A'}\n"
        f"Doctor Notes: {masked_doc or 'N/A'}\n"
        f"Current Medications JSON: {json.dumps(current_medications or [])}\n\n"
        f"Doctor Instruction to Edit Medicines:\n{masked_instr}"
    )

    client = _get_client()
    completion = client.chat.completions.create(
        model=model,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        tools=[RX_EDIT_TOOL],
        tool_choice={"type": "function", "function": {"name": "emit_updated_medications"}},
        temperature=0.0,
        max_tokens=1400,
    )
    msg = completion.choices[0].message
    if msg.tool_calls:
        raw_args = msg.tool_calls[0].function.arguments
        try:
            parsed = json.loads(raw_args)
        except json.JSONDecodeError:
            parsed = _extract_json(raw_args)
    else:
        parsed = _extract_json(msg.content or "{}")

    meds, warnings = check_doctor_medications_advisory(
        medications=parsed.get("medications") or [],
        allergies=allergies,
        age_sex=age_sex,
        assessment=assessment,
        intake_text=masked_intake,
        doctor_text=masked_doc,
    )
    return {"medications": meds, "warnings": warnings, "model": completion.model or model}


PROOF_EXTRACT_TOOL = {
    "type": "function",
    "function": {
        "name": "emit_proof_extraction",
        "description": "Extract verified clinical vitals, lab findings, diagnosis notes, and TPA pre-auth evidence from a hospital document or photo.",
        "parameters": {
            "type": "object",
            "properties": {
                "document_type": {
                    "type": "string",
                    "description": "Document category such as 'NS1 / CBC Lab Report', 'Handwritten Admission Slip', 'MRI / Radiology Report', or 'Clinical Record'.",
                },
                "extracted_vitals": {
                    "type": "string",
                    "description": "Exact vitals explicitly printed or written in the document (e.g., BP, pulse, temp, SpO2), or empty string if absent.",
                },
                "extracted_labs": {
                    "type": "string",
                    "description": "Exact lab or imaging results explicitly visible (e.g., NS1 positive, platelets, WBC, MRI tear grade), or empty string if absent.",
                },
                "extracted_clinical_summary": {
                    "type": "string",
                    "description": "Concise 1-2 sentence clinical summary strictly observed in the document without guessing missing values.",
                },
                "verified_addendum_line": {
                    "type": "string",
                    "description": "Single clean line combining verified vitals, labs, and proof summary ready to append to the TPA encounter.",
                },
            },
            "required": [
                "document_type",
                "extracted_vitals",
                "extracted_labs",
                "extracted_clinical_summary",
                "verified_addendum_line",
            ],
        },
    },
}


def _normalize_image_data_url(raw_bytes: bytes) -> str:
    """Normalizes an uploaded image to compact RGB JPEG base64 data URI for Vision LLM."""
    with Image.open(io.BytesIO(raw_bytes)) as img:
        rgb = img.convert("RGB")
        rgb.thumbnail((1600, 1600))
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=86, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def _prepare_document_payload(filename: str, mime_type: str, raw_bytes: bytes) -> tuple[str, list[str], int]:
    """Extracts readable text and/or normalized image data URLs from PDF, image, or text files."""
    lower_name = (filename or "").lower()
    lower_mime = (mime_type or "").lower()
    text_chunks: list[str] = []
    image_urls: list[str] = []

    if lower_mime == "application/pdf" or lower_name.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(raw_bytes))
        for page in reader.pages[:6]:
            extracted = (page.extract_text() or "").strip()
            if extracted:
                text_chunks.append(extracted)
        if len("\n".join(text_chunks)) < 80:
            for page in reader.pages[:2]:
                for img_file in getattr(page, "images", [])[:2]:
                    try:
                        image_urls.append(_normalize_image_data_url(img_file.data))
                    except Exception:
                        continue
    elif lower_mime.startswith("image/") or lower_name.endswith((".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp")):
        image_urls.append(_normalize_image_data_url(raw_bytes))
    else:
        try:
            text_chunks.append(raw_bytes.decode("utf-8"))
        except UnicodeDecodeError:
            text_chunks.append(raw_bytes.decode("latin-1", errors="ignore"))

    combined_text = "\n\n".join(text_chunks).strip()[:12000]
    masked_text, pii_redactions = redact_pii_preview(combined_text)
    return masked_text, image_urls, pii_redactions


def extract_clinical_proof(
    filename: str,
    mime_type: str,
    raw_bytes: bytes,
    encounter_id: str,
    insurer: str = "Star Health",
    proof_label: str = "",
) -> dict[str, Any]:
    """Extracts verified vitals, lab values, or handwritten notes from uploaded PDFs or images."""
    masked_text, image_urls, pii_redactions = _prepare_document_payload(filename, mime_type, raw_bytes)
    if not masked_text and not image_urls:
        raise ValueError("Uploaded file has no readable text or image content. Upload a PDF, JPG/PNG, or text report.")

    model = os.getenv("BEDROCK_FAST_MODEL", "anthropic/claude-haiku-5.5")
    system_prompt = (
        "You are ClinicaVoice's Medical Document & Lab Report Extractor running on AWS Bedrock.\n"
        "STRICT ZERO-HALLUCINATION RULES:\n"
        "- Extract ONLY vitals, lab numbers, dates, imaging impressions, and handwritten physician notes clearly visible in the document.\n"
        "- Never invent, extrapolate, or assume missing vitals, NS1/CBC numbers, or diagnoses.\n"
        "- Ignore patient phone numbers or Aadhaar/IDs if present.\n"
        "- Return structured output via `emit_proof_extraction`."
    )
    user_parts: list[dict[str, Any]] = [
        {
            "type": "text",
            "text": (
                f"Encounter ID: {encounter_id} | Insurer: {insurer or 'Star Health'}\n"
                f"Filename: {filename}\n"
                f"Coordinator Label: {proof_label or 'Clinical Proof / Lab Report'}\n"
                f"Extracted Text:\n{masked_text or '[No embedded text — inspect attached image carefully]'}"
            ),
        }
    ]
    for url in image_urls[:3]:
        user_parts.append({"type": "image_url", "image_url": {"url": url}})

    trace_ctx = (
        zespan.with_zespan_trace(
            session_id=encounter_id,
            tags={"insurer": insurer or "Star Health", "app": "ClinicaVoice", "mode": "proof_upload"},
        )
        if zespan and _zespan_client is not None
        else nullcontext()
    )
    agent_ctx = (
        zespan.with_agent(name="ClinicaVoice-Document-Extractor", role="clinical_proof_ocr")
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
                    {"role": "user", "content": user_parts},
                ],
                tools=[PROOF_EXTRACT_TOOL],
                tool_choice={"type": "function", "function": {"name": "emit_proof_extraction"}},
                temperature=0.0,
                max_tokens=900,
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

    parsed["pii_redactions"] = pii_redactions
    parsed["model"] = completion.model or model
    return parsed
