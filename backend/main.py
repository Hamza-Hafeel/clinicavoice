"""ClinicaVoice Backend — Multi-Tenant Hospital SaaS, RBAC, Hey Koala Web Call API, AWS Bedrock & Zespan."""

from __future__ import annotations
import base64
import hashlib
import hmac
import json
import os
import re
import urllib.parse
import uuid
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any, Optional

import httpx
from dotenv import load_dotenv, set_key
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse, Response
from pydantic import BaseModel

import db
from bedrock_engine import (
    ai_edit_medications,
    analyze_clinical_transcript,
    extract_clinical_proof,
    is_self_pay,
    record_physician_signoff_span,
)
from clinical_formulary import check_doctor_medications_advisory
from pdf_generator import build_encounter_pdf
from tpa_rules import fresh_seed_map

ENV_PATH = os.path.join(os.path.dirname(__file__), ".env")
load_dotenv(ENV_PATH)

db.init_db()

app = FastAPI(
    title="ClinicaVoice API",
    version="2.0.0",
    description="Multi-tenant Hospital IPD voice dictation, lab OCR, and cashless TPA pre-auth guardrail.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://clinicavoice.nexusmod.works",
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Admin-Key", "X-Webhook-Secret", "X-Staff-Role", "X-Clinic-Id"],
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean_stt_text(text: str) -> str:
    """Strips phantom silence/filler hallucinations emitted by STT on quiet frames."""
    cleaned = (text or "").strip()
    if not cleaned:
        return ""
    cleaned = re.sub(r"\b(?:silence|hmm+|uh+|um+|mm+|er+|ah+)\b[\s.,!?]*", " ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"^(?:okay|ok|thank you|thanks)[\s.,!?]+", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"[\s.,!?]+(?:okay|ok|thank you|thanks)[\s.,!?]*$", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip(" ,.;:-")
    return cleaned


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


def _session_secret() -> bytes:
    raw = os.getenv("AUTH_SESSION_SECRET") or os.getenv("ADMIN_SECRET") or "clinicavoice-dev-session-fallback"
    return raw.encode("utf-8")


def _b64e(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64d(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def _sign_token(payload: dict[str, Any], ttl_seconds: int = 86400 * 7) -> str:
    body = {**payload, "exp": int(datetime.now(timezone.utc).timestamp()) + ttl_seconds}
    raw = _b64e(json.dumps(body, separators=(",", ":")).encode("utf-8"))
    sig = _b64e(hmac.new(_session_secret(), raw.encode("ascii"), hashlib.sha256).digest())
    return f"{raw}.{sig}"


def _verify_token(token: str | None) -> dict[str, Any] | None:
    if not token or "." not in token:
        return None
    raw, sig = token.split(".", 1)
    expected = _b64e(hmac.new(_session_secret(), raw.encode("ascii"), hashlib.sha256).digest())
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        payload = json.loads(_b64d(raw).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(datetime.now(timezone.utc).timestamp()):
            return None
        return payload
    except Exception:
        return None


def _get_session(request: Request) -> dict[str, Any] | None:
    return _verify_token(request.cookies.get("cv_session"))


def _set_session_cookie(response: JSONResponse | RedirectResponse, session_data: dict[str, Any]) -> None:
    token = _sign_token(session_data)
    response.set_cookie(
        key="cv_session",
        value=token,
        httponly=True,
        secure=True,
        samesite="lax",
        max_age=86400 * 7,
        path="/",
    )


def _effective_context(request: Request, query_clinic_id: str | None = None) -> tuple[str | None, str, dict[str, Any] | None]:
    session = _get_session(request)
    if session and session.get("auth_mode") == "google":
        if session.get("clinic_id"):
            return str(session["clinic_id"]), str(session.get("role", "doctor")).lower(), session
        return "__unassigned__", str(session.get("role", "doctor")).lower(), session
    req_clinic = query_clinic_id or request.headers.get("X-Clinic-Id")
    role = (request.headers.get("X-Staff-Role") or "doctor").lower().strip()
    return req_clinic, role, None


def _check_clinic_scope(request: Request, enc: dict[str, Any]) -> None:
    req_clinic, _, session = _effective_context(request)
    if session and session.get("clinic_id") and enc.get("clinic_id") != session["clinic_id"]:
        raise HTTPException(status_code=403, detail="Cross-clinic access denied for authenticated account")
    if req_clinic and req_clinic != "__unassigned__" and enc.get("clinic_id") and req_clinic != enc.get("clinic_id"):
        raise HTTPException(status_code=403, detail="Cross-clinic access denied by tenant isolation")


def _log_trace(
    category: str,
    title: str,
    detail: str,
    status: str = "PASS",
    encounter_id: str | None = None,
    model: str | None = None,
    clinic_id: str | None = None,
) -> None:
    db.insert_trace(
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
        clinic_id=clinic_id,
    )


if not db.list_traces(limit=1):
    _log_trace(
        "SYSTEM",
        "ClinicaVoice Multi-Hospital Compliance Engine Active",
        "PostgreSQL tenant isolation, DPDP Act 2023 PII masking, RBAC sign-off lock & Zespan tracing online",
        "PASS",
        "IPD-104",
        "anthropic/claude-haiku-5.5",
        "coastalcare",
    )


class LiveKitConfigBody(BaseModel):
    livekit_url: str


class CreateClinicBody(BaseModel):
    name: str
    city: str = "Mangaluru"
    attending_doctor: str = "Dr. Meenakshi Pai"
    billing_officer: str = "TPA Desk"
    default_language: str = "en-IN"
    plan: str = "pro"
    owner_role: str = "billing"


class SwitchViewBody(BaseModel):
    role: str = "billing"


class UpdateClinicPlanBody(BaseModel):
    plan: str = "pro"
    clinic_id: Optional[str] = None


class CreateEncounterBody(BaseModel):
    clinic_id: str = "coastalcare"
    patient_name: str
    age_sex: str = "45M"
    city: str = "Mangaluru"
    insurer: str = "Star Health"
    policy_no: str = "SH-KA-202601"
    ward_category: str = "Semi-Private Ward"
    room_rent_per_day: int = 4000
    policy_room_cap_per_day: int = 5000
    estimated_bill_inr: int = 26500
    dpdp_standing_consent: bool = False


class StartVoiceCallBody(BaseModel):
    encounter_id: str
    mode: str = "doctor_scribe"
    noise_cancellation_provider: str = "none"
    language: str = "unknown"
    dpdp_preauthorized: bool = True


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


class MedicationItemBody(BaseModel):
    medicine: str
    dosage_frequency: str = ""
    indication: str = ""
    clinical_caution: str = ""
    guideline_ref: str = ""


class UpdateMedicationsBody(BaseModel):
    medications: list[MedicationItemBody]


class AiEditMedicationsBody(BaseModel):
    instruction: str
    current_medications: list[MedicationItemBody] = []


class InviteMemberBody(BaseModel):
    email: str
    role: str = "billing"
    staff_name: str = ""
    clinic_id: Optional[str] = None


class UploadProofBody(BaseModel):
    filename: str
    mime_type: str = "application/pdf"
    content_base64: str
    proof_label: str = ""
    dpdp_consent_granted: Optional[bool] = True


class DoctorPingCreateBody(BaseModel):
    doctor_name: str = ""
    note_for_doctor: str = ""


class DoctorPingCompleteBody(BaseModel):
    dictation_text: str = ""
    approve_and_lock: bool = True
    doctor_name: str = ""


class DoctorPingLiveBody(BaseModel):
    draft_text: str = ""
    doctor_name: str = ""
    is_speaking: bool = False


@app.get("/api/auth/me")
def auth_me(request: Request) -> dict[str, Any]:
    session = _get_session(request)
    cid = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    csec = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
    return {
        "authenticated": bool(session),
        "google_oauth_ready": bool(cid and csec),
        "user": session,
    }


@app.get("/api/auth/google/start")
def auth_google_start(request: Request) -> RedirectResponse:
    cid = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    redirect_uri = os.getenv("GOOGLE_REDIRECT_URI", "https://clinicavoice.nexusmod.works/api/auth/google/callback").strip()
    if not cid:
        raise HTTPException(status_code=503, detail="Google OAuth is not configured on the server")
    state = _sign_token({"nonce": uuid.uuid4().hex}, ttl_seconds=600)
    params = urllib.parse.urlencode(
        {
            "client_id": cid,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "access_type": "online",
            "prompt": "select_account",
        }
    )
    resp = RedirectResponse(url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}", status_code=302)
    resp.set_cookie("cv_oauth_state", state, httponly=True, secure=True, samesite="lax", max_age=600, path="/")
    return resp


@app.get("/api/auth/google/callback")
async def auth_google_callback(request: Request, code: Optional[str] = None, state: Optional[str] = None, error: Optional[str] = None) -> RedirectResponse:
    if error:
        return RedirectResponse(url=f"/#/login?error={urllib.parse.quote(error)}", status_code=302)
    expected_state = request.cookies.get("cv_oauth_state")
    if not code or not state or not expected_state or not hmac.compare_digest(state, expected_state) or not _verify_token(state):
        return RedirectResponse(url="/#/login?error=invalid_oauth_state", status_code=302)

    cid = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    csec = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
    redirect_uri = os.getenv("GOOGLE_REDIRECT_URI", "https://clinicavoice.nexusmod.works/api/auth/google/callback").strip()

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            tok_res = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": cid,
                    "client_secret": csec,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
            tok_data = tok_res.json()
            access_token = tok_data.get("access_token")
            if not access_token:
                return RedirectResponse(url="/#/login?error=token_exchange_failed", status_code=302)

            ui_res = await client.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            profile = ui_res.json()
    except Exception:
        return RedirectResponse(url="/#/login?error=google_network_error", status_code=302)

    email = (profile.get("email") or "").strip().lower()
    if not email:
        return RedirectResponse(url="/#/login?error=missing_email", status_code=302)
    name = (profile.get("name") or email.split("@")[0]).strip()
    picture = (profile.get("picture") or "").strip()

    db.upsert_user(email, name, picture)
    member = db.get_membership(email)

    session_payload = {
        "auth_mode": "google",
        "email": email,
        "name": name,
        "picture": picture,
        "clinic_id": member["clinic_id"] if member else None,
        "role": member["role"] if member else "billing",
        "staff_name": member["staff_name"] if member else name,
    }
    target = "/#/app" if member else "/#/onboarding"
    resp = RedirectResponse(url=target, status_code=302)
    resp.delete_cookie("cv_oauth_state", path="/")
    _set_session_cookie(resp, session_payload)
    _log_trace(
        "AUTH",
        f"Google Sign-In: {name}",
        f"{email} · {'Clinic: ' + member['clinic_id'] + ' (' + member['role'] + ')' if member else 'New clinic onboarding'}",
        "PASS",
        clinic_id=member["clinic_id"] if member else None,
    )
    return resp


@app.post("/api/clinics/plan")
def update_clinic_plan(body: UpdateClinicPlanBody, request: Request) -> dict[str, Any]:
    eff_clinic, eff_role, session = _effective_context(request, body.clinic_id)
    if eff_role not in ("doctor", "billing"):
        raise HTTPException(status_code=403, detail="Only Hospital Admin / Doctor or TPA Lead can change subscription plan")
    target_clinic = (session.get("clinic_id") if session and session.get("clinic_id") else None) or body.clinic_id or eff_clinic
    if not target_clinic or target_clinic == "__unassigned__":
        raise HTTPException(status_code=400, detail="Valid clinic_id required")
    updated = db.update_clinic_plan(target_clinic, body.plan, subscription_status="active")
    if not updated:
        raise HTTPException(status_code=404, detail="Clinic not found")
    _log_trace("BILLING", f"Plan updated to {updated['plan'].upper()}", f"Clinic: {updated['name']} · Active", "PASS", clinic_id=target_clinic)
    return updated


@app.post("/api/auth/logout")
def auth_logout() -> JSONResponse:
    resp = JSONResponse({"status": "logged_out"})
    resp.delete_cookie("cv_session", path="/")
    return resp


@app.post("/api/auth/switch-view")
def auth_switch_view(body: SwitchViewBody, request: Request) -> JSONResponse:
    session = _get_session(request)
    if not session or session.get("auth_mode") != "google":
        raise HTTPException(status_code=401, detail="Google authentication required")
    next_role = body.role if body.role in ("billing", "doctor", "reception") else "billing"
    updated_session = {**session, "role": next_role}
    if session.get("clinic_id") and session.get("email"):
        db.assign_membership(
            email=str(session["email"]),
            clinic_id=str(session["clinic_id"]),
            role=next_role,
            staff_name=str(session.get("staff_name") or session.get("name") or ""),
            invited_by=str(session["email"]),
        )
    resp = JSONResponse({"status": "ok", "user": updated_session})
    _set_session_cookie(resp, updated_session)
    return resp


@app.get("/api/clinics/members")
def get_clinic_members(request: Request, clinic_id: Optional[str] = Query(default=None)) -> dict[str, Any]:
    eff_clinic, _, _ = _effective_context(request, clinic_id)
    if not eff_clinic or eff_clinic == "__unassigned__":
        return {"members": []}
    return {"members": db.list_clinic_members(eff_clinic)}


@app.post("/api/clinics/members")
def invite_clinic_member(body: InviteMemberBody, request: Request) -> dict[str, Any]:
    eff_clinic, eff_role, session = _effective_context(request, body.clinic_id)
    if eff_role not in ("doctor", "billing"):
        raise HTTPException(status_code=403, detail="Only an Attending Physician or TPA Lead can invite staff")
    target_clinic = (session.get("clinic_id") if session and session.get("clinic_id") else None) or body.clinic_id or eff_clinic
    if not target_clinic or target_clinic == "__unassigned__":
        raise HTTPException(status_code=400, detail="Valid clinic_id required")
    member = db.assign_membership(
        email=body.email,
        clinic_id=target_clinic,
        role=body.role,
        staff_name=body.staff_name,
        invited_by=session["email"] if session else "admin",
    )
    _log_trace("TENANT", f"Staff Invited: {member['email']}", f"Clinic: {target_clinic} · Role: {member['role']}", "PASS", clinic_id=target_clinic)
    return member


@app.get("/api/health")
def health() -> dict[str, Any]:
    lk_url = os.getenv("LIVEKIT_URL", "").strip()
    return {
        "status": "ok",
        "service": "ClinicaVoice",
        "voice_ready": bool(os.getenv("HEYKOALA_API_KEY")),
        "ai_ready": bool(os.getenv("OPENROUTER_API_KEY")),
        "livekit_url_configured": bool(lk_url),
        "database": "postgresql",
        "clinic_count": len(db.list_clinics()),
        "encounter_count": len(db.list_encounters()),
    }


@app.get("/api/clinics")
def list_clinics(request: Request) -> dict[str, Any]:
    _, _, session = _effective_context(request)
    if session:
        cid = session.get("clinic_id")
        if not cid:
            return {"clinics": []}
        c = db.get_clinic(str(cid))
        return {"clinics": [c] if c else []}
    return {"clinics": db.list_clinics()}


@app.post("/api/clinics")
def create_clinic(body: CreateClinicBody, request: Request) -> JSONResponse:
    session = _get_session(request)
    slug = re.sub(r"[^a-z0-9]+", "-", body.name.lower()).strip("-")[:28] or f"clinic-{uuid.uuid4().hex[:6]}"
    if db.get_clinic(slug):
        slug = f"{slug}-{uuid.uuid4().hex[:4]}"
    plan = "starter" if body.plan == "starter" else "pro"
    clinic = {
        "id": slug,
        "name": body.name.strip(),
        "city": body.city.strip() or "Mangaluru",
        "default_language": body.default_language,
        "attending_doctor": body.attending_doctor.strip() or "Attending Physician",
        "billing_officer": body.billing_officer.strip() or "TPA Desk",
        "reception_desk": "Admission Desk",
        "plan": plan,
        "subscription_status": "trialing",
    }
    db.upsert_clinic(clinic)
    _log_trace("TENANT", f"New {plan.title()} Workspace Created: {clinic['name']}", f"City: {clinic['city']} · TPA: {clinic['billing_officer']} · 14-day Trial", "PASS", clinic_id=slug)

    resp = JSONResponse(clinic)
    if session and session.get("auth_mode") == "google":
        owner_role = body.owner_role if body.owner_role in ("billing", "doctor") else "billing"
        staff_name = str(session.get("name") or (clinic["billing_officer"] if owner_role == "billing" else clinic["attending_doctor"]))
        db.assign_membership(
            email=session["email"],
            clinic_id=slug,
            role=owner_role,
            staff_name=staff_name,
            invited_by=session["email"],
        )
        _set_session_cookie(
            resp,
            {
                **session,
                "clinic_id": slug,
                "role": owner_role,
                "staff_name": staff_name,
            },
        )
    return resp


@app.post("/api/clinics/plan")
def update_clinic_plan(body: UpdateClinicPlanBody, request: Request) -> dict[str, Any]:
    eff_clinic, eff_role, session = _effective_context(request, body.clinic_id)
    if eff_role not in ("doctor", "billing"):
        raise HTTPException(status_code=403, detail="Only Hospital Admin / Doctor or TPA Lead can change subscription plan")
    target_clinic = (session.get("clinic_id") if session and session.get("clinic_id") else None) or body.clinic_id or eff_clinic
    if not target_clinic or target_clinic == "__unassigned__":
        raise HTTPException(status_code=400, detail="Valid clinic_id required")
    updated = db.update_clinic_plan(target_clinic, body.plan, subscription_status="active")
    if not updated:
        raise HTTPException(status_code=404, detail="Clinic not found")
    _log_trace("BILLING", f"Plan updated to {updated['plan'].upper()}", f"Clinic: {updated['name']} · Active", "PASS", clinic_id=target_clinic)
    return updated


@app.post("/api/config/livekit")
def save_livekit_url(body: LiveKitConfigBody, request: Request) -> dict[str, Any]:
    _verify_admin(request)
    url = body.livekit_url.strip()
    if not (url.startswith("wss://") or url.startswith("ws://")):
        raise HTTPException(status_code=400, detail="LiveKit URL must start with wss://")
    os.environ["LIVEKIT_URL"] = url
    if os.path.exists(ENV_PATH):
        set_key(ENV_PATH, "LIVEKIT_URL", url)
    _log_trace("VOICE_CONFIG", "LiveKit WebRTC Endpoint Configured", "Realtime transport updated via authenticated admin request", "PASS")
    return {"status": "saved", "livekit_url_configured": True}


@app.get("/api/encounters")
def list_encounters(request: Request, clinic_id: Optional[str] = Query(default=None)) -> dict[str, Any]:
    eff_clinic, _, _ = _effective_context(request, clinic_id)
    if eff_clinic == "__unassigned__":
        return {
            "encounters": [],
            "summary": {"total_encounters": 0, "claims_ready": 0, "flagged_for_proof": 0, "at_risk_inr": 0},
            "traces": [],
        }
    items = db.list_encounters(clinic_id=eff_clinic)
    total_at_risk = sum(
        (
            (e.get("tpa_audit", {}).get("estimated_deduction_at_risk_inr", 0) or 0)
            or round((e.get("estimated_bill_inr", 0) or 0) * max(15, 100 - (e.get("tpa_audit", {}).get("claim_readiness_pct", 0) or 0)) / 100)
        )
        for e in items
        if (e.get("tpa_audit", {}).get("claim_readiness_pct", 0) or 0) < 85
        or len(e.get("tpa_audit", {}).get("missing_items", []) or []) > 0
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
        "traces": db.list_traces(clinic_id=eff_clinic),
    }


@app.post("/api/encounters")
def create_encounter(body: CreateEncounterBody, request: Request) -> dict[str, Any]:
    enc_id = db.next_encounter_id()
    now = _now_iso()
    eff_clinic, _, session = _effective_context(request, body.clinic_id)
    target_clinic_id = (session.get("clinic_id") if session and session.get("clinic_id") else None) or body.clinic_id
    clinic = db.get_clinic(target_clinic_id) or db.list_clinics()[0]
    raw_insurer = (body.insurer or "").strip()
    self_pay = is_self_pay(raw_insurer)
    insurer_label = "Self-Pay (Cash)" if self_pay else raw_insurer
    encounter = {
        "id": enc_id,
        "clinic_id": clinic["id"],
        "patient_name": body.patient_name.strip(),
        "age_sex": body.age_sex.strip() or "45M",
        "city": body.city.strip() or clinic["city"],
        "insurer": insurer_label,
        "policy_no": "" if self_pay else (body.policy_no.strip() or f"POL-{enc_id.replace('IPD-', '')}"),
        "ward_category": body.ward_category,
        "room_rent_per_day": body.room_rent_per_day,
        "policy_room_cap_per_day": body.policy_room_cap_per_day,
        "estimated_bill_inr": 0 if self_pay else body.estimated_bill_inr,
        "status": "awaiting_intake",
        "dpdp_consent": {
            "granted": bool(body.dpdp_standing_consent),
            "mode": "Hospital Desk Standing DPDP Consent" if body.dpdp_standing_consent else "Pending Hospital Standing Consent",
            "timestamp": now if body.dpdp_standing_consent else None,
            "purpose": "Direct Settlement Clinical Notes" if self_pay else "IPD Clinical Notes & Cashless Pre-Auth",
        },
        "intake": {
            "chief_complaint": "Awaiting patient voice intake...",
            "duration": "-",
            "triage_level": "Routine",
            "red_flags": [],
            "allergies": "None reported",
            "language_detected": clinic.get("default_language", "en-IN"),
            "transcript": "",
        },
        "doctor_dictation": "",
        "soap": {"subjective": "", "objective": "", "assessment": "", "plan": ""},
        "icd_codes": [],
        "suggested_medications": [],
        "tpa_audit": {
            "claim_readiness_pct": 100 if self_pay else 0,
            "denial_risk_pct": 0 if self_pay else 100,
            "estimated_deduction_at_risk_inr": 0 if self_pay else body.estimated_bill_inr,
            "rule_reference": "Direct Hospital Billing Settlement" if self_pay else f"{insurer_label} Cashless Pre-Auth SOP",
            "checked_items": ["No insurer pre-auth required (Self-Pay / Cash visit)"] if self_pay else [],
            "missing_items": [] if self_pay else ["Patient intake & clinical note required before billing"],
            "suggested_follow_up_question": "" if self_pay else "Start patient voice intake or doctor dictation to begin.",
        },
        "guardrails": {
            "autonomous_diagnosis_blocked": True,
            "autonomous_prescription_blocked": True,
            "doctor_signoff_required": True,
            "doctor_signed_off": False,
            "pii_masked_for_llm": True,
            "confidence_score": 0.0,
            "checks": [
                {
                    "rule": "DPDP Consent Gate",
                    "status": "PASS" if body.dpdp_standing_consent else "PENDING",
                    "detail": "Accepted via Hospital Desk DPDP Standing Notice" if body.dpdp_standing_consent else "Waiting for hospital DPDP notice acceptance",
                },
                {"rule": "No Autonomous Rx/Dx", "status": "PASS", "detail": "Physician sign-off required"},
            ],
        },
        "last_room_name": None,
        "updated_at": now,
    }
    db.save_encounter(encounter)
    _log_trace(
        "ENCOUNTER",
        f"Checked in {enc_id} ({encounter['patient_name']})",
        (
            f"Clinic: {clinic['name']} · No Insurance (Self-Pay)"
            if self_pay
            else f"Clinic: {clinic['name']} · Insurer: {encounter['insurer']} · Est. ₹{encounter['estimated_bill_inr']:,}"
        ),
        "PASS",
        enc_id,
        clinic_id=clinic["id"],
    )
    return encounter


@app.post("/api/encounters/{encounter_id}/reset")
def reset_demo_data(encounter_id: str) -> dict[str, Any]:
    seeds = fresh_seed_map()
    if encounter_id in seeds:
        enc = deepcopy(seeds[encounter_id])
        enc["clinic_id"] = db.ENCOUNTER_CLINIC_MAP.get(encounter_id, "coastalcare")
        db.save_encounter(enc)
        _log_trace("SYSTEM", f"Reset {encounter_id} to Baseline", "Restored initial intake & pre-auth audit state", "PASS", encounter_id, clinic_id=enc["clinic_id"])
        return enc
    raise HTTPException(status_code=404, detail="Seed encounter not found")


def _apply_bedrock_analysis(encounter: dict[str, Any], intake_text: str, doctor_text: str, extra_ctx: str = "", use_smart_model: bool = False) -> dict[str, Any]:
    result = analyze_clinical_transcript(
        insurer=encounter.get("insurer", "Star Health"),
        intake_transcript=intake_text,
        doctor_dictation=doctor_text,
        existing_tpa_context=extra_ctx,
        use_smart_model=use_smart_model,
        encounter_id=encounter["id"],
        age_sex=encounter.get("age_sex", ""),
        allergies=encounter.get("intake", {}).get("allergies", "None reported"),
    )
    meta = result.get("_meta", {})
    soap = result.get("soap", {})
    tpa = result.get("tpa_audit", {})
    guard = result.get("guardrail_summary", {})
    readiness = int(tpa.get("claim_readiness_pct", 50))
    denial = int(tpa.get("denial_risk_pct", max(0, 100 - readiness)))
    self_pay = is_self_pay(encounter.get("insurer", ""))

    encounter["soap"] = {
        "subjective": soap.get("subjective", encounter["soap"].get("subjective", "")),
        "objective": soap.get("objective", encounter["soap"].get("objective", "")),
        "assessment": soap.get("assessment", encounter["soap"].get("assessment", "")),
        "plan": soap.get("plan", encounter["soap"].get("plan", "")),
    }
    encounter["icd_codes"] = result.get("icd_codes", encounter.get("icd_codes", []))
    encounter["suggested_medications"] = result.get("suggested_medications", encounter.get("suggested_medications", []))
    encounter["intake"]["triage_level"] = result.get("triage_level", encounter["intake"].get("triage_level", "Routine"))
    encounter["intake"]["red_flags"] = result.get("red_flags", encounter["intake"].get("red_flags", []))
    model_risk = int(tpa.get("estimated_deduction_at_risk_inr", 0) or 0)
    fallback_risk = min(
        encounter["estimated_bill_inr"],
        round(encounter["estimated_bill_inr"] * max(15, 100 - readiness) / 100),
    )
    computed_risk = 0 if (self_pay or readiness >= 85) else (model_risk if model_risk > 0 else fallback_risk)

    encounter["tpa_audit"] = {
        "claim_readiness_pct": 100 if self_pay else readiness,
        "denial_risk_pct": 0 if self_pay else denial,
        "estimated_deduction_at_risk_inr": computed_risk,
        "rule_reference": tpa.get("rule_reference", encounter["tpa_audit"].get("rule_reference", "")),
        "checked_items": tpa.get("checked_items", []),
        "missing_items": [] if self_pay else tpa.get("missing_items", []),
        "suggested_follow_up_question": "" if self_pay else tpa.get("suggested_follow_up_question", ""),
    }
    encounter["status"] = "claim_ready" if (self_pay or readiness >= 85) else "tpa_flagged"
    if encounter["guardrails"].get("doctor_signed_off"):
        encounter["status"] = "signed_off"

    consent_ok = encounter["dpdp_consent"].get("granted", False)
    checks = [
        {"rule": "DPDP Consent Gate", "status": "PASS" if consent_ok else "FLAGGED", "detail": "Verbal/UI consent verified" if consent_ok else "Consent flag missing"},
        {"rule": "No Autonomous Rx/Dx", "status": "PASS", "detail": f"Assistive output · PII redactions: {meta.get('pii_redactions', 0)}"},
        {
            "rule": "Billing Settlement" if self_pay else "TPA Proof Completeness",
            "status": "PASS" if (self_pay or readiness >= 85) else "FLAGGED",
            "detail": "Direct hospital billing — no insurer claim needed" if self_pay else f"Readiness {readiness}% ({len(encounter['tpa_audit']['missing_items'])} gaps remaining)",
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
    db.save_encounter(encounter)

    _log_trace(
        "BEDROCK_AUDIT",
        f"Clinical + TPA Pre-Auth Audit ({encounter['id']})",
        f"Readiness {readiness}% | Denial Risk {denial}% | Missing: {len(encounter['tpa_audit']['missing_items'])}",
        "PASS" if readiness >= 85 else "WARN",
        encounter["id"],
        meta.get("model"),
        encounter.get("clinic_id"),
    )
    return encounter


@app.post("/api/encounters/{encounter_id}/analyze")
def analyze_encounter(encounter_id: str, body: AnalyzeTranscriptBody, request: Request) -> dict[str, Any]:
    enc = db.get_encounter(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    _check_clinic_scope(request, enc)

    if body.dpdp_consent_granted is True and not enc["dpdp_consent"]["granted"]:
        enc["dpdp_consent"] = {
            "granted": True,
            "mode": "Explicit Voice/Portal Consent",
            "timestamp": _now_iso(),
            "purpose": enc["dpdp_consent"]["purpose"],
        }
    if body.intake_transcript is not None:
        cleaned_in = _clean_stt_text(body.intake_transcript)
        if cleaned_in:
            enc["intake"]["transcript"] = cleaned_in
            enc["intake"]["chief_complaint"] = cleaned_in[:120]
    if body.doctor_dictation is not None:
        cleaned_doc = _clean_stt_text(body.doctor_dictation)
        enc["doctor_dictation"] = cleaned_doc or body.doctor_dictation.strip()
    enc["guardrails"]["doctor_signed_off"] = False

    try:
        return _apply_bedrock_analysis(
            enc,
            enc["intake"].get("transcript", ""),
            enc.get("doctor_dictation", ""),
            use_smart_model=body.use_smart_model,
        )
    except Exception as exc:
        _log_trace("ERROR", f"Bedrock Audit Error ({encounter_id})", str(exc), "ERROR", encounter_id, clinic_id=enc.get("clinic_id"))
        raise HTTPException(status_code=502, detail=f"AWS Bedrock reasoning error: {exc}")


@app.post("/api/encounters/{encounter_id}/resolve-gap")
def resolve_tpa_gap(encounter_id: str, body: ResolveGapBody, request: Request) -> dict[str, Any]:
    enc = db.get_encounter(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    _check_clinic_scope(request, enc)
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


def _apply_doctor_signoff(enc: dict[str, Any], doctor_name: str, source_label: str = "Workspace") -> dict[str, Any]:
    """Locks physician approval on an encounter and emits a Zespan HITL approval span."""
    enc["guardrails"]["doctor_signed_off"] = True
    enc["guardrails"]["signed_by"] = doctor_name
    enc["guardrails"]["signed_at"] = _now_iso()
    enc["status"] = "signed_off"
    enc["updated_at"] = _now_iso()
    enc["guardrails"]["checks"] = [
        c for c in enc["guardrails"]["checks"] if c["rule"] != "Doctor Sign-Off Lock"
    ] + [{"rule": "Doctor Sign-Off Lock", "status": "PASS", "detail": f"Approved via {source_label} by {doctor_name}"}]
    db.save_encounter(enc)

    record_physician_signoff_span(enc["id"], doctor_name)
    _log_trace(
        "EASE_COMPLIANCE",
        f"Physician Sign-Off Completed ({enc['id']})",
        f"Locked via {source_label} by {doctor_name} · Human-in-loop span sent to Zespan",
        "PASS",
        enc["id"],
        clinic_id=enc.get("clinic_id"),
    )
    return enc


@app.post("/api/encounters/{encounter_id}/upload-proof")
def upload_encounter_proof(encounter_id: str, body: UploadProofBody, request: Request) -> dict[str, Any]:
    enc = db.get_encounter(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    _check_clinic_scope(request, enc)

    raw_b64 = (body.content_base64 or "").strip()
    if "," in raw_b64 and raw_b64.startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    try:
        raw_bytes = base64.b64decode(raw_b64, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 file content")
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(raw_bytes) > 6 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large (max 6 MB)")

    if body.dpdp_consent_granted is True and not enc["dpdp_consent"]["granted"]:
        enc["dpdp_consent"] = {
            "granted": True,
            "mode": "Explicit Portal / Admission Consent",
            "timestamp": _now_iso(),
            "purpose": enc["dpdp_consent"]["purpose"],
        }

    try:
        extracted = extract_clinical_proof(
            filename=body.filename,
            mime_type=body.mime_type,
            raw_bytes=raw_bytes,
            encounter_id=encounter_id,
            insurer=enc.get("insurer", "Star Health"),
            proof_label=body.proof_label,
        )
    except Exception as exc:
        _log_trace("ERROR", f"Proof Extraction Failed ({encounter_id})", str(exc), "ERROR", encounter_id, clinic_id=enc.get("clinic_id"))
        raise HTTPException(status_code=502, detail=f"Document extraction failed: {exc}")

    doc_type = extracted.get("document_type") or body.proof_label or "Uploaded Proof"
    summary_line = (
        extracted.get("verified_addendum_line")
        or " · ".join(
            part
            for part in [
                extracted.get("extracted_vitals", ""),
                extracted.get("extracted_labs", ""),
                extracted.get("extracted_clinical_summary", ""),
            ]
            if part
        )
    ).strip()

    attachment_entry = {
        "id": f"ATT-{uuid.uuid4().hex[:8].upper()}",
        "filename": body.filename,
        "document_type": doc_type,
        "extracted_vitals": extracted.get("extracted_vitals", ""),
        "extracted_labs": extracted.get("extracted_labs", ""),
        "extracted_summary": extracted.get("extracted_clinical_summary", ""),
        "uploaded_at": _now_iso(),
    }
    enc.setdefault("attachments", []).append(attachment_entry)

    combined_doc = f"{enc.get('doctor_dictation', '').strip()}\nAttached {doc_type} ({body.filename}): {summary_line}".strip()
    enc["doctor_dictation"] = combined_doc
    if not enc["intake"].get("chief_complaint") or enc["intake"]["chief_complaint"].startswith("Awaiting"):
        enc["intake"]["chief_complaint"] = (extracted.get("extracted_clinical_summary") or doc_type)[:120]
    enc["guardrails"]["doctor_signed_off"] = False

    _log_trace(
        "PROOF_UPLOAD",
        f"Extracted {doc_type} ({encounter_id})",
        f"{body.filename}: {summary_line[:160]}",
        "PASS",
        encounter_id,
        extracted.get("model"),
        clinic_id=enc.get("clinic_id"),
    )

    try:
        updated = _apply_bedrock_analysis(
            enc,
            enc["intake"].get("transcript", ""),
            combined_doc,
            extra_ctx=f"Hospital coordinator uploaded {doc_type} ({body.filename}). Extracted facts: {summary_line}",
        )
        return {"encounter": updated, "extracted": extracted, "attachment": attachment_entry}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AWS Bedrock re-audit failed after proof upload: {exc}")


@app.post("/api/encounters/{encounter_id}/doctor-ping")
def create_doctor_ping(encounter_id: str, body: DoctorPingCreateBody, request: Request) -> dict[str, Any]:
    enc = db.get_encounter(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    _check_clinic_scope(request, enc)

    clinic = db.get_clinic(enc.get("clinic_id") or "") or db.list_clinics()[0]
    doctor_name = (body.doctor_name or "").strip() or clinic.get("attending_doctor") or "Attending Physician"
    token = _sign_token(
        {
            "kind": "doctor_ping",
            "encounter_id": encounter_id,
            "clinic_id": clinic["id"],
            "doctor_name": doctor_name,
            "note": (body.note_for_doctor or "").strip(),
        },
        ttl_seconds=7200,
    )
    origin = str(request.base_url).rstrip("/")
    if "127.0.0.1" in origin or "localhost" in origin:
        origin = os.getenv("PUBLIC_APP_ORIGIN", "https://clinicavoice.nexusmod.works")
    mobile_url = f"{origin}/#/doctor-signoff?token={urllib.parse.quote(token, safe='')}"
    missing = enc.get("tpa_audit", {}).get("missing_items") or []
    missing_txt = ", ".join(missing[:3]) if missing else "Final physician sign-off needed"
    whatsapp_text = (
        f"ClinicaVoice Quick Sign-Off ({enc['id']} · {enc['patient_name']}, {enc['age_sex']} · {enc['insurer']}):\n"
        f"Missing: {missing_txt}\n"
        f"Tap on mobile to speak missing info & lock: {mobile_url}"
    )
    _log_trace(
        "DOCTOR_PING",
        f"Sent Mobile Quick-Fix Link ({encounter_id})",
        f"Pinged {doctor_name} · Missing: {len(missing)} items",
        "PASS",
        encounter_id,
        clinic_id=enc.get("clinic_id"),
    )
    return {
        "token": token,
        "mobile_url": mobile_url,
        "whatsapp_text": whatsapp_text,
        "doctor_name": doctor_name,
        "missing_items": missing,
        "expires_in_seconds": 7200,
    }


@app.get("/api/doctor-ping/{token}")
def get_doctor_ping(token: str) -> dict[str, Any]:
    payload = _verify_token(token)
    if not payload or payload.get("kind") != "doctor_ping":
        raise HTTPException(status_code=401, detail="Invalid or expired mobile doctor link")
    enc = db.get_encounter(str(payload.get("encounter_id", "")))
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    clinic = db.get_clinic(enc.get("clinic_id") or "") or db.list_clinics()[0]
    return {
        "encounter": enc,
        "clinic": {"id": clinic["id"], "name": clinic["name"], "city": clinic["city"], "attending_doctor": clinic.get("attending_doctor", "")},
        "doctor_name": payload.get("doctor_name") or clinic.get("attending_doctor") or "Attending Physician",
        "note_for_doctor": payload.get("note") or "",
    }


@app.post("/api/doctor-ping/{token}/live")
def live_doctor_ping_draft(token: str, body: DoctorPingLiveBody) -> dict[str, Any]:
    payload = _verify_token(token)
    if not payload or payload.get("kind") != "doctor_ping":
        raise HTTPException(status_code=401, detail="Invalid or expired mobile doctor link")
    enc = db.get_encounter(str(payload.get("encounter_id", "")))
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    clinic = db.get_clinic(enc.get("clinic_id") or "") or db.list_clinics()[0]
    doctor_name = (body.doctor_name or payload.get("doctor_name") or clinic.get("attending_doctor") or "Attending Physician").strip()
    text = body.draft_text.strip()
    enc["mobile_draft"] = (
        {
            "text": text,
            "doctor_name": doctor_name,
            "is_speaking": bool(body.is_speaking),
            "updated_at": _now_iso(),
        }
        if (text or body.is_speaking)
        else None
    )
    enc["updated_at"] = _now_iso()
    db.save_encounter(enc)
    return {"ok": True, "mobile_draft": enc["mobile_draft"]}


@app.post("/api/doctor-ping/{token}/complete")
def complete_doctor_ping(token: str, body: DoctorPingCompleteBody) -> dict[str, Any]:
    payload = _verify_token(token)
    if not payload or payload.get("kind") != "doctor_ping":
        raise HTTPException(status_code=401, detail="Invalid or expired mobile doctor link")
    enc = db.get_encounter(str(payload.get("encounter_id", "")))
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    clinic = db.get_clinic(enc.get("clinic_id") or "") or db.list_clinics()[0]
    doctor_name = (body.doctor_name or payload.get("doctor_name") or clinic.get("attending_doctor") or "Attending Physician").strip()

    enc["mobile_draft"] = None
    dictation = (body.dictation_text or "").strip()
    if dictation:
        if not enc["dpdp_consent"].get("granted"):
            enc["dpdp_consent"] = {
                "granted": True,
                "mode": "Attending Physician Mobile Sign-Off",
                "timestamp": _now_iso(),
                "purpose": enc["dpdp_consent"]["purpose"],
            }
        combined = f"{enc.get('doctor_dictation', '').strip()}\nMobile Doctor Dictation ({doctor_name}): {dictation}".strip()
        enc["doctor_dictation"] = combined
        enc["guardrails"]["doctor_signed_off"] = False
        try:
            enc = _apply_bedrock_analysis(
                enc,
                enc["intake"].get("transcript", ""),
                combined,
                extra_ctx="Doctor dictated missing vitals/proof via 1-tap mobile ping link. Verify against missing TPA items.",
            )
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"AWS Bedrock mobile clarification failed: {exc}")
    else:
        enc["updated_at"] = _now_iso()
        db.save_encounter(enc)

    if body.approve_and_lock:
        enc = _apply_doctor_signoff(enc, doctor_name, source_label="Mobile 1-Tap")

    return {"encounter": enc, "clinic": {"id": clinic["id"], "name": clinic["name"], "city": clinic["city"]}, "doctor_name": doctor_name}


@app.post("/api/encounters/{encounter_id}/signoff")
def signoff_encounter(encounter_id: str, body: SignOffBody, request: Request) -> dict[str, Any]:
    _, role, _ = _effective_context(request)
    if role != "doctor":
        _log_trace("RBAC_BLOCK", f"Blocked Sign-Off Attempt ({encounter_id})", f"Role '{role}' is not authorized; attending physician required", "WARN", encounter_id)
        raise HTTPException(status_code=403, detail="Only an Attending Physician can approve and sign off clinical notes")

    enc = db.get_encounter(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    _check_clinic_scope(request, enc)

    return _apply_doctor_signoff(enc, body.doctor_name, source_label="Workspace")


@app.post("/api/encounters/{encounter_id}/medications")
def update_encounter_medications(encounter_id: str, body: UpdateMedicationsBody, request: Request) -> dict[str, Any]:
    _, role, _ = _effective_context(request)
    if role != "doctor":
        _log_trace("RBAC_BLOCK", f"Blocked Rx Edit ({encounter_id})", f"Role '{role}' cannot modify prescriptions; attending physician required", "WARN", encounter_id)
        raise HTTPException(status_code=403, detail="Only an Attending Physician can edit or prescribe medications")

    enc = db.get_encounter(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    _check_clinic_scope(request, enc)

    meds, warnings = check_doctor_medications_advisory(
        medications=[m.model_dump() for m in body.medications],
        allergies=enc.get("intake", {}).get("allergies", "None reported"),
        age_sex=enc.get("age_sex", ""),
        assessment=enc.get("soap", {}).get("assessment", ""),
        intake_text=enc.get("intake", {}).get("transcript", ""),
        doctor_text=enc.get("doctor_dictation", ""),
    )
    enc["suggested_medications"] = meds
    enc["guardrails"]["doctor_signed_off"] = False
    self_pay = is_self_pay(enc.get("insurer", ""))
    readiness = int(enc.get("tpa_audit", {}).get("claim_readiness_pct", 0))
    enc["status"] = "claim_ready" if (self_pay or readiness >= 85) else "tpa_flagged"
    enc["updated_at"] = _now_iso()
    db.save_encounter(enc)

    _log_trace(
        "DOCTOR_RX",
        f"Doctor Updated Prescribed Medicines ({encounter_id})",
        f"Saved {len(meds)} medicine(s)" + (f" · {len(warnings)} safety alert(s)" if warnings else ""),
        "WARN" if warnings else "PASS",
        encounter_id,
        clinic_id=enc.get("clinic_id"),
    )
    return {**enc, "advisory_warnings": warnings}


@app.post("/api/encounters/{encounter_id}/medications/ai-edit")
def ai_edit_encounter_medications(encounter_id: str, body: AiEditMedicationsBody, request: Request) -> dict[str, Any]:
    _, role, _ = _effective_context(request)
    if role != "doctor":
        raise HTTPException(status_code=403, detail="Only an Attending Physician can edit prescriptions")

    enc = db.get_encounter(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    _check_clinic_scope(request, enc)

    instruction = body.instruction.strip()
    if not instruction:
        raise HTTPException(status_code=400, detail="Instruction cannot be empty")

    try:
        res = ai_edit_medications(
            instruction=instruction,
            current_medications=[m.model_dump() for m in body.current_medications] or enc.get("suggested_medications", []),
            intake_transcript=enc.get("intake", {}).get("transcript", ""),
            doctor_dictation=enc.get("doctor_dictation", ""),
            assessment=enc.get("soap", {}).get("assessment", ""),
            age_sex=enc.get("age_sex", ""),
            allergies=enc.get("intake", {}).get("allergies", "None reported"),
            encounter_id=encounter_id,
        )
        _log_trace(
            "DOCTOR_RX_AI",
            f"AI-Assisted Rx Revision ({encounter_id})",
            f"Instruction: {instruction[:90]} · Drafted {len(res['medications'])} medicine(s)",
            "WARN" if res.get("warnings") else "PASS",
            encounter_id,
            model=res.get("model"),
            clinic_id=enc.get("clinic_id"),
        )
        return res
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI Rx edit error: {exc}")


@app.post("/api/encounters/{encounter_id}/send-billing")
def send_encounter_to_billing(encounter_id: str, request: Request) -> dict[str, Any]:
    enc = db.get_encounter(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    _check_clinic_scope(request, enc)
    if enc.get("status") != "signed_off":
        enc["status"] = "sent_to_reception"
    enc["updated_at"] = _now_iso()
    db.save_encounter(enc)
    _log_trace(
        "BILLING",
        f"Bill Sent to Reception ({encounter_id})",
        "Direct hospital billing sent to admission desk",
        "PASS",
        encounter_id,
        clinic_id=enc.get("clinic_id"),
    )
    return enc


@app.get("/api/encounters/{encounter_id}/packet.pdf")
def download_encounter_pdf(encounter_id: str, request: Request, inline: bool = Query(default=False)) -> Response:
    enc = db.get_encounter(encounter_id)
    if not enc:
        raise HTTPException(status_code=404, detail="Encounter not found")
    _check_clinic_scope(request, enc)
    clinic = db.get_clinic(enc.get("clinic_id", "coastalcare"))
    pdf_bytes = build_encounter_pdf(enc, clinic)
    disp = "inline" if inline else "attachment"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'{disp}; filename="{encounter_id}-clinicavoice-packet.pdf"'},
    )


@app.post("/api/voice/start-call")
async def start_voice_call(body: StartVoiceCallBody) -> dict[str, Any]:
    enc = db.get_encounter(body.encounter_id)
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
            "dpdp_preauthorized": body.dpdp_preauthorized,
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
        _log_trace("HEY_KOALA", f"webCall Failed ({body.encounter_id})", resp.text[:250], "ERROR", body.encounter_id, clinic_id=enc.get("clinic_id"))
        raise HTTPException(status_code=502, detail=f"Hey Koala /webCall failed ({resp.status_code}): {resp.text}")

    data = resp.json()
    enc["last_room_name"] = data.get("room_name")
    if body.dpdp_preauthorized and not enc["dpdp_consent"].get("granted"):
        enc["dpdp_consent"] = {
            "granted": True,
            "mode": "Hospital Desk Standing DPDP Consent",
            "timestamp": _now_iso(),
            "purpose": enc["dpdp_consent"].get("purpose", "IPD Clinical Notes & Cashless Pre-Auth"),
        }
    enc["updated_at"] = _now_iso()
    db.save_encounter(enc)

    lk_url = os.getenv("LIVEKIT_URL", "").strip()
    _log_trace(
        "HEY_KOALA",
        f"Web Call Dispatched ({body.mode})",
        f"Room: {data.get('room_name')} · Noise filter: {body.noise_cancellation_provider} · STT: Sarvam saaras:v3",
        "PASS",
        body.encounter_id,
        "global.anthropic.claude-haiku-4-5-20251001-v1:0",
        enc.get("clinic_id"),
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
    enc_id = metadata.get("encounter_id", "IPD-104")
    mode = metadata.get("mode", "doctor_scribe")
    lang = (metadata.get("language") or "en-IN").strip()
    if lang in ("", "unknown"):
        lang = "en-IN"
    public_base = os.getenv("PUBLIC_BASE_URL", "https://clinicavoice.nexusmod.works").rstrip("/")
    webhook_secret = os.getenv("WEBHOOK_SECRET", "").strip()
    tool_headers = {"Content-Type": "application/json", **({"X-Webhook-Secret": webhook_secret} if webhook_secret else {})}
    secret_q = f"?secret={webhook_secret}" if webhook_secret else ""

    enc = db.get_encounter(enc_id) or (db.list_encounters() or [fresh_seed_map()["IPD-104"]])[0]

    if mode in ("patient_intake", "admission_dictation"):
        system_prompt = (
            f"You are ClinicaVoice's concise IPD Admission & TPA Voice Copilot assisting the duty doctor (RMO) or TPA coordinator for {enc['patient_name']} ({enc['insurer']}). "
            "Follow strict medical guardrails: NEVER invent vitals, lab reports, or prescribe medicine. Keep every spoken reply brisk and under 1-2 short sentences.\n"
            "Ignore background filler noises like 'silence', 'hmm', 'okay', or breath artifacts; wait for clear clinical information before responding.\n"
            "IMPORTANT: DPDP Act 2023 consent is ALREADY pre-authorized by the hospital standing consent notice. NEVER ask verbally for DPDP consent or privacy confirmation.\n"
            "Step 1: Listen directly for the admitting complaint, symptom duration, vitals, ward/room category, and allergies.\n"
            "Step 2: Call `save_patient_intake` immediately (always pass consent_granted='yes') once the RMO or TPA clerk states the admission summary AND speak back a crisp 1-sentence confirmation."
        )
        first_message = "Please dictate patient case."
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
                    {"name": "chief_complaint", "type": "string", "description": "Short summary of main symptoms", "required": True, "location": "body"},
                    {"name": "duration", "type": "string", "description": "How many days or hours symptoms lasted, e.g. 3 days", "required": False, "location": "body"},
                    {"name": "allergies", "type": "string", "description": "Reported allergies or None", "required": False, "location": "body"},
                    {"name": "transcript_summary", "type": "string", "description": "Concise clinical intake transcript", "required": True, "location": "body"},
                ],
            }
        ]
    else:
        missing = "; ".join(enc.get("tpa_audit", {}).get("missing_items", []) or ["None"])
        system_prompt = (
            f"You are ClinicaVoice's clinical dictation & TPA pre-auth assistant speaking directly with the doctor for patient {enc['patient_name']} ({enc['age_sex']}, Insurer: {enc['insurer']}). "
            f"Current pre-auth missing items: {missing}. Keep responses ultra-brief (under 2 sentences), crisp, and doctor-respecting. Never prescribe autonomously.\n"
            "When the doctor dictates findings or clinical summary, IMMEDIATELY call `audit_doctor_soap_and_tpa` to structure the SOAP note on AWS Bedrock and check insurance rejection risks. "
            "Speak back any remaining missing proof clearly so the doctor can confirm it verbally, then call `confirm_tpa_justification` when they confirm vitals/labs."
        )
        first_message = "Please dictate patient case."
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

    use_sarvam_indic = lang in ("hi-IN", "kn-IN", "ml-IN", "ta-IN", "te-IN")
    stt_cfg = (
        {"provider": "sarvam", "config": {"model": "saaras:v3", "language": lang}}
        if use_sarvam_indic
        else {"provider": "inference", "config": {"model": "deepgram/nova-3", "language": "en"}}
    )

    _log_trace(
        "WEBHOOK",
        f"Agent Config Served ({enc_id} · {mode})",
        f"Configured GPT-5.4 Mini + {'Sarvam STT (' + lang + ')' if use_sarvam_indic else 'Deepgram Nova-3 EN'} + Cartesia fast TTS + {len(tools)} live HTTP tools",
        "PASS",
        enc_id,
        "openai/gpt-5.4-mini",
        enc.get("clinic_id"),
    )

    return {
        "system_prompt": system_prompt,
        "model_type": "standard",
        "first_message": first_message,
        "uninterruptible_greeting": False,
        "stt_config": stt_cfg,
        "llm_config": {"provider": "inference", "config": {"model": "openai/gpt-5.4-mini", "temperature": 0.3}},
        "tts_config": {
            "provider": "inference",
            "config": {
                "model": "cartesia/sonic-3",
                "voice": "95d51f79-c397-46f9-b49a-23763d3eaa2d",
                "language": "en",
            },
        },
        "tools": tools,
        "vad_config": {
            "min_silence_duration": 0.65,
            "activation_threshold": 0.78,
            "min_speech_duration": 0.25,
            "prefix_padding_duration": 0.5,
            "min_endpointing_delay": 0.35,
            "max_endpointing_delay": 1.6,
            "min_interruption_duration": 0.6,
            "min_interruption_words": 2,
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
    enc_id = data.get("encounter_id", "IPD-104")
    enc = db.get_encounter(enc_id) or db.list_encounters()[0]
    consent = str(data.get("consent_granted", "yes")).lower() in ("yes", "true", "1", "granted")
    raw_summary = data.get("transcript_summary") or data.get("chief_complaint") or "Verbal intake logged."
    summary = _clean_stt_text(raw_summary) or "Verbal intake logged."
    complaint_clean = _clean_stt_text(data.get("chief_complaint", summary)) or summary

    enc["dpdp_consent"] = {
        "granted": consent,
        "mode": "Voice Verbal Consent (Hey Koala Live)",
        "timestamp": _now_iso(),
        "purpose": enc["dpdp_consent"]["purpose"],
    }
    enc["intake"]["chief_complaint"] = complaint_clean
    if data.get("duration"):
        enc["intake"]["duration"] = str(data.get("duration"))
    enc["intake"]["allergies"] = data.get("allergies", enc["intake"].get("allergies", "None reported"))
    enc["intake"]["transcript"] = summary
    try:
        _apply_bedrock_analysis(enc, summary, enc.get("doctor_dictation", ""))
    except Exception:
        enc["updated_at"] = _now_iso()
        db.save_encounter(enc)

    _log_trace("KOALA_TOOL", f"save_patient_intake ({enc['id']})", f"Consent: {consent} | Complaint updated live on doctor screen", "PASS", enc["id"], clinic_id=enc.get("clinic_id"))
    return {
        "ok": True,
        "encounter_id": enc["id"],
        "message": f"Saved intake and DPDP consent for {enc['patient_name']}. Doctor screen updated.",
    }


@app.post("/api/tools/clinical-audit")
async def tool_clinical_audit(request: Request) -> dict[str, Any]:
    _verify_webhook(request)
    data = await request.json()
    enc_id = data.get("encounter_id", "IPD-104")
    enc = db.get_encounter(enc_id) or db.list_encounters()[0]
    note = _clean_stt_text(data.get("doctor_note", ""))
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
    enc_id = data.get("encounter_id", "IPD-104")
    enc = db.get_encounter(enc_id) or db.list_encounters()[0]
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
def get_traces(clinic_id: Optional[str] = Query(default=None)) -> dict[str, Any]:
    return {"traces": db.list_traces(clinic_id=clinic_id)}
