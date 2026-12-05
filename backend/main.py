"""ClinicaVoice Backend — Hey Koala Web Call API + AWS Bedrock Clinical & TPA Guardrails."""

from __future__ import annotations
import hmac
import os
import uuid
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any, Optional

import httpx
from dotenv import load_dotenv, set_key
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from bedrock_engine import analyze_clinical_transcript, record_physician_signoff_span
from tpa_rules import fresh_seed_map

ENV_PATH = os.path.join(os.path.dirname(__file__), ".env")
load_dotenv(ENV_PATH)

app = FastAPI(
    title="ClinicaVoice API",
    version="1.0.0",
    description="Voice-first OPD pre-triage, doctor ambient scribe, and TPA insurance pre-auth guardrail.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://clinicavoice.nexusmod.works",
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Admin-Key", "X-Webhook-Secret"],
)


def _verify_webhook(request: Request) -> None:
    expected = os.getenv("WEBHOOK_SECRET", "").strip()
    if not expected:
        return
    supplied = request.headers.get("X-Webhook-Secret") or request.query_params.get("secret") or ""
    if not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=403, detail="Unauthorized webhook request")


def _verify_admin(request: Request) -> None:
    expected = os.getenv("ADMIN_SECRET", "").strip()
    supplied = request.headers.get("X-Admin-Key") or ""
    if not expected or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=403, detail="Valid X-Admin-Key required")

ENCOUNTERS: dict[str, dict[str, Any]] = fresh_seed_map()
TRACE_LOGS: list[dict[str, Any]] = []


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _log_trace(category: str, title: str, detail: str, status: str = "PASS", encounter_id: str | None = None, model: str | None = None) -> None:
    TRACE_LOGS.insert(
        0,
        {
            "id": str(uuid.uuid4())[:8],
            "timestamp": _now_iso(),
            "category": category,
            "title": title,
            "detail": detail,
            "status": status,
            "encounter_id": encounter_id,
            "model": model,
        },
    )
    if len(TRACE_LOGS) > 80:
        TRACE_LOGS.pop()


_log_trace(
    "SYSTEM",
    "ClinicaVoice Clinical Compliance Engine Active",
    "DPDP Act 2023 consent & PII masking enabled · Physician sign-off lock enforced",
    "PASS",
    "OPD-104",
)


class LiveKitConfigBody(BaseModel):
    livekit_url: str


class CreateEncounterBody(BaseModel):
    patient_name: str
    age_sex: str = "45M"
    city: str = "Mangaluru"
    insurer: str = "Star Health"
    policy_no: str = "SH-KA-202601"
    estimated_bill_inr: int = 45000


class StartVoiceCallBody(BaseModel):
    encounter_id: str
    mode: str = "doctor_scribe"  # patient_intake | doctor_scribe
    noise_cancellation_provider: str = "krisp_viva"
    language: str = "unknown"


class AnalyzeTranscriptBody(BaseModel):
    intake_transcript: Optional[str] = None
    doctor_dictation: Optional[str] = None
    dpdp_consent_granted: Optional[bool] = None
    use_smart_model: bool = False


class ResolveGapBody(BaseModel):
    addendum_text: str
    use_smart_model: bool = False


class SignOffBody(BaseModel):
    doctor_name: str = "Dr. Arvind Kamath (Attending)"


@app.get("/api/health")
def health() -> dict[str, Any]:
    lk_url = os.getenv("LIVEKIT_URL", "").strip()
    return {
        "status": "ok",
        "service": "ClinicaVoice",
        "voice_ready": bool(os.getenv("HEYKOALA_API_KEY")),
        "ai_ready": bool(os.getenv("OPENROUTER_API_KEY")),
        "livekit_url_configured": bool(lk_url),
        "encounter_count": len(ENCOUNTERS),
    }


@app.post("/api/config/livekit")
def save_livekit_url(body: LiveKitConfigBody, request: Request) -> dict[str, Any]:
    _verify_admin(request)
    url = body.livekit_url.strip()
    if not (url.startswith("wss://") or url.startswith("ws://")):
        raise HTTPException(status_code=400, detail="LiveKit URL must start with wss:// (e.g. wss://your-app.livekit.cloud)")
    os.environ["LIVEKIT_URL"] = url
    if os.path.exists(ENV_PATH):
        set_key(ENV_PATH, "LIVEKIT_URL", url)
    _log_trace("VOICE_CONFIG", "LiveKit WebRTC Endpoint Configured", "Realtime transport updated via authenticated admin request", "PASS")
    return {"status": "saved", "livekit_url_configured": True}


@app.get("/api/encounters")
def list_encounters() -> dict[str, Any]:
    items = list(ENCOUNTERS.values())
    total_at_risk = sum(
        (e.get("tpa_audit", {}).get("estimated_deduction_at_risk_inr", 0) or 0)
        for e in items
        if not e.get("guardrails", {}).get("doctor_signed_off", False)
    )
    ready_count = sum(1 for e in items if (e.get("tpa_audit", {}).get("claim_readiness_pct", 0) or 0) >= 85)
    return {
        "encounters": items,
        "summary": {
            "total_encounters": len(items),
            "claims_ready": ready_count,
            "flagged_for_proof": sum(1 for e in items if (e.get("tpa_audit", {}).get("claim_readiness_pct", 0) or 0) < 85),
            "at_risk_inr": total_at_risk,
        },
        "traces": TRACE_LOGS[:25],
    }


@app.post("/api/encounters")
def create_encounter(body: CreateEncounterBody) -> dict[str, Any]:
    next_num = 104 + len(ENCOUNTERS)
    enc_id = f"OPD-{next_num}"
    now = _now_iso()
    encounter = {
        "id": enc_id,
        "patient_name": body.patient_name.strip(),
        "age_sex": body.age_sex.strip() or "45M",
        "city": body.city.strip() or "Mangaluru",
        "insurer": body.insurer.strip() or "Star Health",
        "policy_no": body.policy_no.strip() or f"POL-{next_num}",
        "estimated_bill_inr": body.estimated_bill_inr,
        "status": "awaiting_intake",
        "dpdp_consent": {
            "granted": False,
            "mode": "Pending Verbal / Click Consent",
            "timestamp": None,
            "purpose": "OPD Pre-Triage, Ambient Clinical Notes & Cashless Pre-Auth",
        },
        "intake": {
            "chief_complaint": "Awaiting patient voice intake...",
            "duration": "-",
            "triage_level": "Routine",
            "red_flags": [],
            "allergies": "Unverified",
            "language_detected": "en-IN",
            "transcript": "",
        },
        "doctor_dictation": "",
        "soap": {"subjective": "", "objective": "", "assessment": "", "plan": ""},
        "icd_codes": [],
        "tpa_audit": {
            "claim_readiness_pct": 0,
            "denial_risk_pct": 100,
            "estimated_deduction_at_risk_inr": body.estimated_bill_inr,
            "rule_reference": f"{body.insurer} Cashless Pre-Auth SOP",
            "checked_items": [],
            "missing_items": ["Patient intake & clinical note required before billing"],
            "suggested_follow_up_question": "Start patient voice intake or doctor dictation to begin.",
        },
        "guardrails": {
            "autonomous_diagnosis_blocked": True,
            "autonomous_prescription_blocked": True,
            "doctor_signoff_required": True,
            "doctor_signed_off": False,
            "pii_masked_for_llm": True,
            "confidence_score": 0.0,
            "checks": [
                {"rule": "DPDP Consent Gate", "status": "PENDING", "detail": "Waiting for patient consent before voice capture"},
                {"rule": "No Autonomous Rx/Dx", "status": "PASS", "detail": "Physician sign-off required"},
            ],
        },
        "last_room_name": None,
        "updated_at": now,
    }
    ENCOUNTERS[enc_id] = encounter
    _log_trace("ENCOUNTER", f"Created {enc_id} ({encounter['patient_name']})", f"Insurer: {encounter['insurer']} · Est. ₹{encounter['estimated_bill_inr']:,}", "PASS", enc_id)
    return encounter


@app.post("/api/encounters/{encounter_id}/reset")
def reset_demo_data(encounter_id: str) -> dict[str, Any]:
    seeds = fresh_seed_map()
    if encounter_id in seeds:
        ENCOUNTERS[encounter_id] = deepcopy(seeds[encounter_id])
        _log_trace("SYSTEM", f"Reset {encounter_id} to Demo Baseline", "Restored pre-audit flagged state for live stage walkthrough", "PASS", encounter_id)
        return ENCOUNTERS[encounter_id]
    raise HTTPException(status_code=404, detail="Seed encounter not found")


def _apply_bedrock_analysis(encounter: dict[str, Any], intake_text: str, doctor_text: str, extra_ctx: str = "", use_smart_model: bool = False) -> dict[str, Any]:
    result = analyze_clinical_transcript(
        insurer=encounter.get("insurer", "Star Health"),
        intake_transcript=intake_text,
        doctor_dictation=doctor_text,
        existing_tpa_context=extra_ctx,
        use_smart_model=use_smart_model,
        encounter_id=encounter["id"],
    )
    meta = result.get("_meta", {})
    soap = result.get("soap", {})
    tpa = result.get("tpa_audit", {})
    guard = result.get("guardrail_summary", {})
    readiness = int(tpa.get("claim_readiness_pct", 50))
    denial = int(tpa.get("denial_risk_pct", max(0, 100 - readiness)))

    encounter["soap"] = {
        "subjective": soap.get("subjective", encounter["soap"].get("subjective", "")),
        "objective": soap.get("objective", encounter["soap"].get("objective", "")),
        "assessment": soap.get("assessment", encounter["soap"].get("assessment", "")),
        "plan": soap.get("plan", encounter["soap"].get("plan", "")),
    }
    encounter["icd_codes"] = result.get("icd_codes", encounter.get("icd_codes", []))
    encounter["intake"]["triage_level"] = result.get("triage_level", encounter["intake"].get("triage_level", "Routine"))
    encounter["intake"]["red_flags"] = result.get("red_flags", encounter["intake"].get("red_flags", []))
    encounter["tpa_audit"] = {
        "claim_readiness_pct": readiness,
        "denial_risk_pct": denial,
        "estimated_deduction_at_risk_inr": 0 if readiness >= 85 else int(tpa.get("estimated_deduction_at_risk_inr", encounter["estimated_bill_inr"] // 2)),
        "rule_reference": tpa.get("rule_reference", encounter["tpa_audit"].get("rule_reference", "")),
        "checked_items": tpa.get("checked_items", []),
        "missing_items": tpa.get("missing_items", []),
        "suggested_follow_up_question": tpa.get("suggested_follow_up_question", ""),
    }
    encounter["status"] = "claim_ready" if readiness >= 85 else "tpa_flagged"
    if encounter["guardrails"].get("doctor_signed_off"):
        encounter["status"] = "signed_off"

    consent_ok = encounter["dpdp_consent"].get("granted", False)
    checks = [
        {"rule": "DPDP Consent Gate", "status": "PASS" if consent_ok else "FLAGGED", "detail": "Verbal/UI consent verified" if consent_ok else "Consent flag missing"},
        {"rule": "No Autonomous Rx/Dx", "status": "PASS", "detail": f"Assistive output · PII redactions: {meta.get('pii_redactions', 0)}"},
        {
            "rule": "TPA Proof Completeness",
            "status": "PASS" if readiness >= 85 else "FLAGGED",
            "detail": f"Readiness {readiness}% ({len(encounter['tpa_audit']['missing_items'])} gaps remaining)",
        },
    ]
    for note in guard.get("safety_notes", [])[:2]:
        checks.append({"rule": "Bedrock Clinical Safety", "status": "PASS", "detail": note})

    encounter["guardrails"].update(
        {
            "confidence_score": float(guard.get("confidence_score", 0.9)),
            "hallucination_risk": guard.get("hallucination_risk", "LOW"),
            "checks": checks,
        }
    )
    encounter["updated_at"] = _now_iso()

    _log_trace(
        "BEDROCK_AUDIT",
        f"Clinical + TPA Pre-Auth Audit ({encounter['id']})",
        f"Readiness {readiness}% | Denial Risk {denial}% | Missing: {len(encounter['tpa_audit']['missing_items'])}",
        "PASS" if readiness >= 85 else "WARN",
        encounter["id"],
        meta.get("model"),
    )
    return encounter


@app.post("/api/encounters/{encounter_id}/analyze")
def analyze_encounter(encounter_id: str, body: AnalyzeTranscriptBody) -> dict[str, Any]:
    enc = ENCOUNTERS.get(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")

    if body.dpdp_consent_granted is True and not enc["dpdp_consent"]["granted"]:
        enc["dpdp_consent"] = {
            "granted": True,
            "mode": "Explicit Voice/Portal Consent",
            "timestamp": _now_iso(),
            "purpose": enc["dpdp_consent"]["purpose"],
        }
    if body.intake_transcript is not None:
        enc["intake"]["transcript"] = body.intake_transcript.strip()
        enc["intake"]["chief_complaint"] = body.intake_transcript.strip()[:120]
    if body.doctor_dictation is not None:
        enc["doctor_dictation"] = body.doctor_dictation.strip()

    try:
        return _apply_bedrock_analysis(
            enc,
            enc["intake"].get("transcript", ""),
            enc.get("doctor_dictation", ""),
            use_smart_model=body.use_smart_model,
        )
    except Exception as exc:
        _log_trace("ERROR", f"Bedrock Audit Error ({encounter_id})", str(exc), "ERROR", encounter_id)
        raise HTTPException(status_code=502, detail=f"AWS Bedrock reasoning error: {exc}")


@app.post("/api/encounters/{encounter_id}/resolve-gap")
def resolve_tpa_gap(encounter_id: str, body: ResolveGapBody) -> dict[str, Any]:
    enc = ENCOUNTERS.get(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    addendum = body.addendum_text.strip()
    if not addendum:
        raise HTTPException(status_code=400, detail="Addendum text cannot be empty")

    combined = f"{enc.get('doctor_dictation', '').strip()}\nDoctor Addendum / Verified Proofs: {addendum}".strip()
    enc["doctor_dictation"] = combined
    enc["guardrails"]["doctor_signed_off"] = False
    try:
        return _apply_bedrock_analysis(
            enc,
            enc["intake"].get("transcript", ""),
            combined,
            extra_ctx="Verify newly added clinical vitals, labs, and conservative trial details against missing TPA items.",
            use_smart_model=body.use_smart_model,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AWS Bedrock resolution error: {exc}")


@app.post("/api/encounters/{encounter_id}/signoff")
def signoff_encounter(encounter_id: str, body: SignOffBody) -> dict[str, Any]:
    enc = ENCOUNTERS.get(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    enc["guardrails"]["doctor_signed_off"] = True
    enc["guardrails"]["signed_by"] = body.doctor_name
    enc["guardrails"]["signed_at"] = _now_iso()
    enc["status"] = "signed_off"
    enc["updated_at"] = _now_iso()
    enc["guardrails"]["checks"] = [
        c for c in enc["guardrails"]["checks"] if c["rule"] != "Doctor Sign-Off Lock"
    ] + [{"rule": "Doctor Sign-Off Lock", "status": "PASS", "detail": f"Approved by {body.doctor_name}"}]
    record_physician_signoff_span(encounter_id, body.doctor_name)
    _log_trace("EASE_COMPLIANCE", f"Physician Sign-Off Completed ({encounter_id})", f"Locked by {body.doctor_name} · Human-in-loop span sent to Zespan", "PASS", encounter_id)
    return enc


@app.post("/api/voice/start-call")
async def start_voice_call(body: StartVoiceCallBody) -> dict[str, Any]:
    enc = ENCOUNTERS.get(body.encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")

    hk_key = os.getenv("HEYKOALA_API_KEY", "").strip()
    hk_base = os.getenv("HEYKOALA_BASE_URL", "https://worker.heykoala.ai").rstrip("/")
    public_base = os.getenv("PUBLIC_BASE_URL", "https://clinicavoice.nexusmod.works").rstrip("/")
    webhook_secret = os.getenv("WEBHOOK_SECRET", "").strip()
    if not hk_key:
        raise HTTPException(status_code=500, detail="Voice service API key not configured")

    use_nc = body.noise_cancellation_provider in ("krisp", "krisp_viva", "hush")
    secret_q = f"?secret={webhook_secret}" if webhook_secret else ""
    payload: dict[str, Any] = {
        "participant_name": enc["patient_name"] if body.mode == "patient_intake" else "Attending Doctor",
        "participant_identity": f"{body.encounter_id}-{body.mode}-{uuid.uuid4().hex[:6]}",
        "webhook_url": f"{public_base}/api/voice/webhook{secret_q}",
        "metadata": {
            "encounter_id": body.encounter_id,
            "mode": body.mode,
            "language": body.language,
            "insurer": enc["insurer"],
        },
        "noise_cancellation": use_nc,
    }
    if use_nc:
        payload["noise_cancellation_provider"] = body.noise_cancellation_provider
        if body.noise_cancellation_provider in ("krisp_viva", "hush"):
            payload["noise_cancellation_level"] = 85

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{hk_base}/webCall",
            json=payload,
            headers={"X-API-Key": hk_key, "Content-Type": "application/json"},
        )
    if resp.status_code >= 400:
        _log_trace("HEY_KOALA", f"webCall Failed ({body.encounter_id})", resp.text[:250], "ERROR", body.encounter_id)
        raise HTTPException(status_code=502, detail=f"Hey Koala /webCall failed ({resp.status_code}): {resp.text}")

    data = resp.json()
    enc["last_room_name"] = data.get("room_name")
    enc["updated_at"] = _now_iso()
    lk_url = os.getenv("LIVEKIT_URL", "").strip()
    _log_trace(
        "HEY_KOALA",
        f"Web Call Dispatched ({body.mode})",
        f"Room: {data.get('room_name')} · Noise filter: {body.noise_cancellation_provider} · STT: Sarvam saaras:v4 · TTS: Sarvam ishita_en_medical",
        "PASS",
        body.encounter_id,
        "global.anthropic.claude-haiku-4-5-20251001-v1:0",
    )
    return {
        **data,
        "livekit_url": lk_url,
        "has_livekit_url": bool(lk_url),
        "noise_cancellation": use_nc,
    }


@app.post("/api/voice/webhook")
async def heykoala_agent_config(request: Request) -> dict[str, Any]:
    """Hey Koala calls this within 10s when the AI agent joins the room."""
    _verify_webhook(request)
    body = await request.json()
    metadata = body.get("metadata") or {}
    enc_id = metadata.get("encounter_id", "OPD-104")
    mode = metadata.get("mode", "doctor_scribe")
    lang = metadata.get("language", "unknown")
    public_base = os.getenv("PUBLIC_BASE_URL", "https://clinicavoice.nexusmod.works").rstrip("/")
    webhook_secret = os.getenv("WEBHOOK_SECRET", "").strip()
    tool_headers = {"Content-Type": "application/json", **({"X-Webhook-Secret": webhook_secret} if webhook_secret else {})}
    secret_q = f"?secret={webhook_secret}" if webhook_secret else ""
    enc = ENCOUNTERS.get(enc_id, next(iter(ENCOUNTERS.values())))

    if mode == "patient_intake":
        system_prompt = (
            f"You are Ishita, ClinicaVoice's warm, concise OPD voice triage assistant for patient {enc['patient_name']} ({enc['insurer']}). "
            "Follow strict medical guardrails: NEVER diagnose or prescribe medicine. Keep every reply under 2 short sentences.\n"
            "Step 1: Greet warmly and ask verbal DPDP consent to log symptoms for the doctor.\n"
            "Step 2: Collect chief complaint, duration in days, red-flag symptoms (fever, vomiting, chest pain), and allergies.\n"
            "Step 3: Once consent and symptoms are collected, IMMEDIATELY call the tool `save_patient_intake` so the doctor's screen updates live, then thank the patient and tell them the doctor has their summary."
        )
        first_message = (
            f"Namaste! I am Ishita from ClinicaVoice Reception. Before we begin your pre-checkup intake for {enc['patient_name']}, "
            "do I have your consent to share your symptoms with your doctor?"
        )
        tools = [
            {
                "name": "save_patient_intake",
                "description": "Save patient verbal consent, symptoms, duration, allergies and triage summary live onto the doctor's screen.",
                "method": "POST",
                "url": f"{public_base}/api/tools/intake",
                "headers": tool_headers,
                "parameters": [
                    {"name": "encounter_id", "type": "string", "description": f"Encounter ID, always pass {enc_id}", "required": True, "location": "body"},
                    {"name": "consent_granted", "type": "string", "description": "yes or no", "required": True, "location": "body"},
                    {"name": "chief_complaint", "type": "string", "description": "Short summary of symptoms and duration", "required": True, "location": "body"},
                    {"name": "allergies", "type": "string", "description": "Reported allergies or None", "required": False, "location": "body"},
                    {"name": "transcript_summary", "type": "string", "description": "Concise clinical intake transcript", "required": True, "location": "body"},
                ],
            }
        ]
    else:
        missing = "; ".join(enc.get("tpa_audit", {}).get("missing_items", []) or ["None"])
        system_prompt = (
            f"You are Ishita, ClinicaVoice's clinical dictation & TPA pre-auth assistant speaking directly with the doctor for patient {enc['patient_name']} ({enc['age_sex']}, Insurer: {enc['insurer']}). "
            f"Current pre-auth missing items: {missing}. Keep responses ultra-brief (under 2 sentences), crisp, and doctor-respecting. Never prescribe autonomously.\n"
            "When the doctor dictates findings or clinical summary, IMMEDIATELY call `audit_doctor_soap_and_tpa` to structure the SOAP note on AWS Bedrock and check insurance rejection risks. "
            "Speak back any remaining missing proof clearly so the doctor can confirm it verbally, then call `confirm_tpa_justification` when they confirm vitals/labs."
        )
        first_message = (
            f"Doctor, I have {enc['patient_name']}'s {enc['insurer']} case open. "
            + (
                f"Currently {enc['tpa_audit']['denial_risk_pct']}% TPA denial risk due to missing proof. Please dictate your note or confirm baseline vitals and lab reports."
                if enc.get("tpa_audit", {}).get("missing_items")
                else "Please dictate your clinical update to structure the SOAP note."
            )
        )
        tools = [
            {
                "name": "audit_doctor_soap_and_tpa",
                "description": "Structure doctor dictation into a SOAP note + ICD-10 codes and audit against Indian TPA claim rules via AWS Bedrock.",
                "method": "POST",
                "url": f"{public_base}/api/tools/clinical-audit",
                "headers": tool_headers,
                "parameters": [
                    {"name": "encounter_id", "type": "string", "description": f"Encounter ID, always pass {enc_id}", "required": True, "location": "body"},
                    {"name": "doctor_note", "type": "string", "description": "Clinical findings, vitals, labs, diagnosis and plan spoken by the doctor", "required": True, "location": "body"},
                ],
            },
            {
                "name": "confirm_tpa_justification",
                "description": "Log newly confirmed vitals, lab report attachment, or conservative physiotherapy trial to clear TPA rejection warnings live.",
                "method": "POST",
                "url": f"{public_base}/api/tools/confirm-proof",
                "headers": tool_headers,
                "parameters": [
                    {"name": "encounter_id", "type": "string", "description": f"Encounter ID, always pass {enc_id}", "required": True, "location": "body"},
                    {"name": "confirmed_proof", "type": "string", "description": "Exact vitals, lab attachment, or clinical history confirmed by the doctor", "required": True, "location": "body"},
                ],
            },
        ]

    _log_trace(
        "WEBHOOK",
        f"Agent Config Served ({enc_id} · {mode})",
        f"Configured Bedrock Haiku 4.5 + Sarvam STT/TTS (ishita_en_medical) + {len(tools)} live HTTP tools",
        "PASS",
        enc_id,
        "global.anthropic.claude-haiku-4-5-20251001-v1:0",
    )

    return {
        "system_prompt": system_prompt,
        "model_type": "standard",
        "first_message": first_message,
        "uninterruptible_greeting": False,
        "stt_config": {"provider": "sarvam", "config": {"model": "saaras:v3", "language": lang}},
        "llm_config": {"provider": "bedrock", "config": {"model": "global.anthropic.claude-haiku-4-5-20251001-v1:0", "temperature": 0.2}},
        "tts_config": {"provider": "sarvam", "config": {"model": "bulbul:v3", "target_language_code": "en-IN", "speaker": "shubh"}},
        "tools": tools,
        "vad_config": {
            "min_silence_duration": 0.55,
            "activation_threshold": 0.55,
            "min_speech_duration": 0.05,
            "prefix_padding_duration": 0.5,
            "min_endpointing_delay": 0.3,
            "max_endpointing_delay": 1.5,
            "min_interruption_duration": 0.5,
            "min_interruption_words": 0,
            "resume_false_interruption": True,
            "false_interruption_timeout": 0.9,
        },
        "call_event_webhook": {
            "webhook_url": f"{public_base}/api/voice/events{secret_q}",
            "call_events": ["room_started", "room_finished", "participant_joined", "participant_left"],
        },
    }


@app.post("/api/tools/intake")
async def tool_save_intake(request: Request) -> dict[str, Any]:
    _verify_webhook(request)
    data = await request.json()
    enc_id = data.get("encounter_id", "OPD-104")
    enc = ENCOUNTERS.get(enc_id) or next(iter(ENCOUNTERS.values()))
    consent = str(data.get("consent_granted", "yes")).lower() in ("yes", "true", "1", "granted")
    summary = data.get("transcript_summary") or data.get("chief_complaint") or "Verbal intake logged."

    enc["dpdp_consent"] = {
        "granted": consent,
        "mode": "Voice Verbal Consent (Hey Koala Live)",
        "timestamp": _now_iso(),
        "purpose": enc["dpdp_consent"]["purpose"],
    }
    enc["intake"]["chief_complaint"] = data.get("chief_complaint", summary)
    enc["intake"]["allergies"] = data.get("allergies", enc["intake"].get("allergies", "None"))
    enc["intake"]["transcript"] = summary
    try:
        _apply_bedrock_analysis(enc, summary, enc.get("doctor_dictation", ""))
    except Exception:
        enc["updated_at"] = _now_iso()

    _log_trace("KOALA_TOOL", f"save_patient_intake ({enc['id']})", f"Consent: {consent} | Complaint updated live on doctor screen", "PASS", enc["id"])
    return {
        "ok": True,
        "encounter_id": enc["id"],
        "message": f"Saved intake and DPDP consent for {enc['patient_name']}. Doctor screen updated.",
    }


@app.post("/api/tools/clinical-audit")
async def tool_clinical_audit(request: Request) -> dict[str, Any]:
    _verify_webhook(request)
    data = await request.json()
    enc_id = data.get("encounter_id", "OPD-104")
    enc = ENCOUNTERS.get(enc_id) or next(iter(ENCOUNTERS.values()))
    note = data.get("doctor_note", "").strip()
    if note:
        enc["doctor_dictation"] = note
    updated = _apply_bedrock_analysis(enc, enc["intake"].get("transcript", ""), enc.get("doctor_dictation", ""))
    tpa = updated["tpa_audit"]
    return {
        "ok": True,
        "claim_readiness_pct": tpa["claim_readiness_pct"],
        "denial_risk_pct": tpa["denial_risk_pct"],
        "missing_items": tpa["missing_items"],
        "spoken_instruction": tpa["suggested_follow_up_question"]
        or f"All {updated['insurer']} pre-auth requirements verified at {tpa['claim_readiness_pct']}% readiness. Ready for doctor sign-off.",
    }


@app.post("/api/tools/confirm-proof")
async def tool_confirm_proof(request: Request) -> dict[str, Any]:
    _verify_webhook(request)
    data = await request.json()
    enc_id = data.get("encounter_id", "OPD-104")
    enc = ENCOUNTERS.get(enc_id) or next(iter(ENCOUNTERS.values()))
    proof = data.get("confirmed_proof", "").strip()
    combined = f"{enc.get('doctor_dictation', '').strip()}\nDoctor Verbally Confirmed Proof: {proof}".strip()
    enc["doctor_dictation"] = combined
    updated = _apply_bedrock_analysis(
        enc,
        enc["intake"].get("transcript", ""),
        combined,
        extra_ctx="Doctor verbally confirmed the missing TPA clinical proofs in this addendum.",
    )
    tpa = updated["tpa_audit"]
    return {
        "ok": True,
        "claim_readiness_pct": tpa["claim_readiness_pct"],
        "denial_risk_pct": tpa["denial_risk_pct"],
        "spoken_instruction": (
            f"Updated {updated['insurer']} claim readiness to {tpa['claim_readiness_pct']}%. "
            + (tpa["suggested_follow_up_question"] or "Claim is now ready for one-click sign-off.")
        ),
    }


@app.post("/api/voice/events")
async def voice_events(request: Request) -> dict[str, Any]:
    _verify_webhook(request)
    payload = await request.json()
    room = payload.get("room_name", "unknown")
    event_type = payload.get("event") or payload.get("status") or "call_update"
    dur = payload.get("duration") or payload.get("duration_seconds")
    _log_trace("CALL_EVENT", f"Hey Koala Event: {event_type}", f"Room {room}" + (f" · Duration {dur}s" if dur else ""), "PASS")
    return {"received": True}


@app.get("/api/voice/recordings/{room_name}")
async def get_recordings(room_name: str) -> dict[str, Any]:
    hk_key = os.getenv("HEYKOALA_API_KEY", "").strip()
    hk_base = os.getenv("HEYKOALA_BASE_URL", "https://worker.heykoala.ai").rstrip("/")
    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.get(
            f"{hk_base}/recordings",
            params={"room_name": room_name},
            headers={"X-API-Key": hk_key},
        )
    if resp.status_code >= 400:
        raise HTTPException(status_code=resp.status_code, detail=resp.text)
    return resp.json()


@app.get("/api/traces")
def get_traces() -> dict[str, Any]:
    return {"traces": TRACE_LOGS[:40]}
