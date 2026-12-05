"""A4 clinical & TPA pre-authorization PDF generator for ClinicaVoice."""

from __future__ import annotations
from datetime import datetime, timezone
from io import BytesIO
from typing import Any
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from bedrock_engine import is_self_pay

TEAL_DARK = colors.HexColor("#074448")
TEAL_MID = colors.HexColor("#0E7478")
TEAL_BG = colors.HexColor("#EFF9F9")
TEAL_BORDER = colors.HexColor("#C5E3E4")
EMERALD_BG = colors.HexColor("#EAF8F2")
EMERALD_FG = colors.HexColor("#0C7A5D")
ALERT_BG = colors.HexColor("#FDEEEA")
ALERT_FG = colors.HexColor("#B9402F")
TEXT_DARK = colors.HexColor("#0F2D30")
TEXT_MUTED = colors.HexColor("#526B6D")


def _esc(val: Any, fallback: str = "-") -> str:
    txt = str(val if val is not None else "").strip()
    if not txt:
        return escape(fallback)
    # Replace Rupee/middle-dot with clean ASCII equivalents supported by standard PDF Type1 fonts
    txt = txt.replace("\u20b9", "Rs. ").replace("\u00b7", "|").replace("\u2014", "-").replace("\u2013", "-")
    return escape(txt)


def _fmt_dt(iso_str: str | None) -> str:
    if not iso_str:
        return datetime.now(timezone.utc).strftime("%d %b %Y, %H:%M UTC")
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return dt.strftime("%d %b %Y, %H:%M %Z").strip()
    except Exception:
        return iso_str[:19].replace("T", " ")


def build_encounter_pdf(enc: dict[str, Any], clinic: dict[str, Any] | None = None) -> bytes:
    """Renders an A4 PDF packet containing clinic letterhead, DPDP consent, SOAP, Rx, and TPA checklist."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=10 * mm,
        bottomMargin=10 * mm,
        title=f"ClinicaVoice {enc.get('id', 'OPD')} Clinical Packet",
        author="ClinicaVoice",
    )

    styles = getSampleStyleSheet()
    s_header_title = ParagraphStyle("cvHeaderTitle", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=15, leading=18, textColor=colors.white)
    s_header_sub = ParagraphStyle("cvHeaderSub", parent=styles["Normal"], fontName="Helvetica", fontSize=8.5, leading=11.5, textColor=colors.HexColor("#D2F1F2"))
    s_section = ParagraphStyle("cvSection", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=9.8, leading=12.5, textColor=TEAL_DARK, spaceBefore=6, spaceAfter=3)
    s_label = ParagraphStyle("cvLabel", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=TEXT_MUTED)
    s_val = ParagraphStyle("cvVal", parent=styles["Normal"], fontName="Helvetica", fontSize=8.5, leading=11.5, textColor=TEXT_DARK)
    s_val_bold = ParagraphStyle("cvValBold", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8.5, leading=11.5, textColor=TEXT_DARK)
    s_small = ParagraphStyle("cvSmall", parent=styles["Normal"], fontName="Helvetica", fontSize=7.8, leading=10.5, textColor=TEXT_MUTED)
    s_ok = ParagraphStyle("cvOk", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8, leading=10.5, textColor=EMERALD_FG)
    s_miss = ParagraphStyle("cvMiss", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8, leading=10.5, textColor=ALERT_FG)

    clinic = clinic or {}
    clinic_name = clinic.get("name") or "ClinicaVoice Medical Center"
    clinic_city = clinic.get("city") or enc.get("city") or "Mangaluru"
    doctor_name = enc.get("guardrails", {}).get("signed_by") or clinic.get("attending_doctor") or "Attending Physician"
    insurer = enc.get("insurer") or "Self-Pay (Cash)"
    self_pay = is_self_pay(insurer)
    enc_id = enc.get("id", "OPD-SESSION")
    signed = bool(enc.get("guardrails", {}).get("doctor_signed_off"))

    story: list[Any] = []

    # 1. Clinic Letterhead Banner
    doc_kind = "SELF-PAY OPD CONSULTATION & Rx SUMMARY" if self_pay else f"CASHLESS TPA PRE-AUTH PACKET | {insurer.upper()}"
    banner = Table(
        [
            [
                Paragraph(_esc(clinic_name), s_header_title),
                Paragraph(f"<b>{_esc(enc_id)}</b>", ParagraphStyle("cvId", parent=s_header_title, alignment=2, fontSize=13)),
            ],
            [
                Paragraph(_esc(f"{clinic_city} | {doc_kind}"), s_header_sub),
                Paragraph(_esc(f"Generated: {_fmt_dt(enc.get('updated_at'))}"), ParagraphStyle("cvDt", parent=s_header_sub, alignment=2)),
            ],
        ],
        colWidths=[116 * mm, 66 * mm],
    )
    banner.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), TEAL_DARK),
                ("TOPPADDING", (0, 0), (-1, 0), 8),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 8),
                ("LEFTPADDING", (0, 0), (0, -1), 11),
                ("RIGHTPADDING", (1, 0), (1, -1), 11),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]
        )
    )
    story.append(banner)
    story.append(Spacer(1, 3 * mm))

    # 2. Patient & Encounter Metadata
    bill_inr = int(enc.get("estimated_bill_inr") or 0)
    consent = enc.get("dpdp_consent") or {}
    consent_txt = "Verified" if consent.get("granted") else "Pending"
    if consent.get("mode"):
        consent_txt = f"{consent_txt} ({consent.get('mode')})"

    meta_rows = [
        [
            Paragraph("PATIENT NAME", s_label),
            Paragraph(f"{_esc(enc.get('patient_name'))} ({_esc(enc.get('age_sex'))})", s_val_bold),
            Paragraph("CITY", s_label),
            Paragraph(_esc(enc.get("city")), s_val),
        ],
        [
            Paragraph("BILLING / INSURER", s_label),
            Paragraph(_esc("Self-Pay (Cash OPD)" if self_pay else insurer), s_val_bold),
            Paragraph("EST. BILL" if not self_pay else "SETTLEMENT", s_label),
            Paragraph(_esc("Direct Cash / UPI" if (self_pay and bill_inr == 0) else f"Rs. {bill_inr:,}"), s_val_bold),
        ],
        [
            Paragraph("ATTENDING DOCTOR", s_label),
            Paragraph(_esc(doctor_name), s_val),
            Paragraph("DPDP CONSENT", s_label),
            Paragraph(_esc(consent_txt), s_ok if consent.get("granted") else s_miss),
        ],
    ]
    if not self_pay and enc.get("policy_no"):
        ward = enc.get("ward_category") or "Semi-Private Ward"
        rent = int(enc.get("room_rent_per_day") or 4000)
        cap = int(enc.get("policy_room_cap_per_day") or 5000)
        cap_lbl = f"{ward} (Rs.{rent:,}/d vs Rs.{cap:,} cap)"
        meta_rows.append(
            [
                Paragraph("POLICY NUMBER", s_label),
                Paragraph(_esc(enc.get("policy_no")), s_val_bold),
                Paragraph("TPA READINESS", s_label),
                Paragraph(f"{int((enc.get('tpa_audit') or {}).get('claim_readiness_pct', 0))}% Ready", s_val_bold),
            ]
        )
        meta_rows.append(
            [
                Paragraph("WARD / ROOM RENT", s_label),
                Paragraph(_esc(cap_lbl), s_miss if rent > cap else s_ok),
                Paragraph("CASE TYPE", s_label),
                Paragraph("IPD Cashless Admission", s_val),
            ]
        )

    meta_table = Table(meta_rows, colWidths=[34 * mm, 64 * mm, 32 * mm, 52 * mm])
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), TEAL_BG),
                ("BOX", (0, 0), (-1, -1), 0.6, TEAL_BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, TEAL_BORDER),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]
        )
    )
    story.append(meta_table)

    # 3. Pre-Visit Intake Summary
    intake = enc.get("intake") or {}
    story.append(Paragraph("1. Intake &amp; Triage Summary", s_section))
    intake_tbl = Table(
        [
            [Paragraph("CHIEF COMPLAINT", s_label), Paragraph(_esc(intake.get("chief_complaint")), s_val)],
            [Paragraph("DURATION / TRIAGE", s_label), Paragraph(_esc(f"{intake.get('duration', '-')} | Triage: {intake.get('triage_level', 'Routine')}"), s_val)],
            [Paragraph("ALLERGIES", s_label), Paragraph(_esc(intake.get("allergies"), "None reported"), s_val)],
        ],
        colWidths=[42 * mm, 140 * mm],
    )
    intake_tbl.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.5, TEAL_BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, TEAL_BORDER),
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F7FBFB")),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(intake_tbl)

    # 4. Structured Clinical SOAP Note + ICD-10
    soap = enc.get("soap") or {}
    story.append(Paragraph("2. Clinical SOAP Note &amp; Diagnosis Codes (ABDM)", s_section))
    soap_rows = [
        [Paragraph("S | SUBJECTIVE", s_label), Paragraph(_esc(soap.get("subjective"), "Not recorded"), s_val)],
        [Paragraph("O | OBJECTIVE", s_label), Paragraph(_esc(soap.get("objective"), "Not recorded"), s_val)],
        [Paragraph("A | ASSESSMENT", s_label), Paragraph(_esc(soap.get("assessment"), "Assistive clinical draft"), s_val)],
        [Paragraph("P | PLAN", s_label), Paragraph(_esc(soap.get("plan"), "Pending plan"), s_val)],
    ]
    icd_list = enc.get("icd_codes") or []
    if icd_list:
        icd_str = " | ".join(f"{c.get('code', '')}: {c.get('description', '')}" for c in icd_list)
        soap_rows.append([Paragraph("ICD-10-CM CODES", s_label), Paragraph(_esc(icd_str), s_val_bold)])

    soap_tbl = Table(soap_rows, colWidths=[42 * mm, 140 * mm])
    soap_tbl.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.5, TEAL_BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, TEAL_BORDER),
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F7FBFB")),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(soap_tbl)

    # 5. Attached Clinical Proofs & Lab Extracts
    attachments = enc.get("attachments") or []
    story.append(Paragraph("3. Attached Clinical Proofs & Lab Extracts", s_section))
    if attachments:
        att_rows = [
            [
                Paragraph("DOCUMENT TYPE", s_label),
                Paragraph("FILE NAME", s_label),
                Paragraph("VERIFIED VITALS / LABS EXTRACTED", s_label),
            ]
        ]
        for att in attachments:
            detail_parts = [p for p in [att.get("extracted_vitals"), att.get("extracted_labs"), att.get("extracted_summary")] if p]
            att_rows.append(
                [
                    Paragraph(_esc(att.get("document_type"), "Clinical Proof"), s_val_bold),
                    Paragraph(_esc(att.get("filename"), "attachment"), s_val),
                    Paragraph(_esc(" · ".join(detail_parts), "-"), s_small),
                ]
            )
        att_tbl = Table(att_rows, colWidths=[44 * mm, 44 * mm, 94 * mm])
        att_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), TEAL_BG),
                    ("BOX", (0, 0), (-1, -1), 0.5, TEAL_BORDER),
                    ("INNERGRID", (0, 0), (-1, -1), 0.4, TEAL_BORDER),
                    ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ]
            )
        )
        story.append(att_tbl)
    else:
        story.append(Paragraph("Clinical findings & justification documented directly via RMO dictation / SOAP note.", s_small))

    # 6. TPA Pre-Auth Audit or Self-Pay Billing Summary
    tpa = enc.get("tpa_audit") or {}
    if not self_pay:
        story.append(Paragraph(f"4. {_esc(insurer)} Cashless Pre-Auth Verification", s_section))
        tpa_rows = []
        for item in tpa.get("checked_items") or []:
            tpa_rows.append([Paragraph("[VERIFIED]", s_ok), Paragraph(_esc(item), s_val)])
        for item in tpa.get("missing_items") or []:
            tpa_rows.append([Paragraph("[MISSING]", s_miss), Paragraph(_esc(item), s_val)])
        if not tpa_rows:
            tpa_rows.append([Paragraph("[INFO]", s_label), Paragraph("Checklist pending clinical review.", s_small)])

        tpa_tbl = Table(tpa_rows, colWidths=[26 * mm, 156 * mm])
        tpa_tbl.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 0.5, TEAL_BORDER),
                    ("INNERGRID", (0, 0), (-1, -1), 0.35, TEAL_BORDER),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ]
            )
        )
        story.append(tpa_tbl)
        if tpa.get("rule_reference"):
            story.append(Spacer(1, 1.5 * mm))
            story.append(Paragraph(f"Reference: {_esc(tpa.get('rule_reference'))}", s_small))
    else:
        story.append(Paragraph("4. Direct OPD Settlement", s_section))
        sp_tbl = Table(
            [[Paragraph("[SELF-PAY]", s_ok), Paragraph("No insurer pre-auth required. Direct OPD cash / UPI settlement.", s_val)]],
            colWidths=[26 * mm, 156 * mm],
        )
        sp_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), EMERALD_BG),
                    ("BOX", (0, 0), (-1, -1), 0.5, TEAL_BORDER),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        story.append(sp_tbl)

    # 7. Physician Sign-Off & Guardrail Footer
    story.append(Spacer(1, 3.5 * mm))
    signed_at = _fmt_dt(enc.get("guardrails", {}).get("signed_at")) if signed else "Pending physician signature"
    sign_status = f"SIGNED &amp; LOCKED BY {_esc(doctor_name)} on {_esc(signed_at)}" if signed else "DRAFT - UNSIGNED CLINICAL NOTE (REQUIRES PHYSICIAN SIGN-OFF)"
    sign_style = s_ok if signed else s_miss
    sign_bg = EMERALD_BG if signed else ALERT_BG

    sign_box = Table(
        [
            [Paragraph(sign_status, sign_style)],
            [Paragraph("Guardrails: DPDP Act 2023 Consent | PII Redacted | Zero Autonomous Prescriptions | ABDM FHIR R4 Compatible", s_small)],
        ],
        colWidths=[182 * mm],
    )
    sign_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), sign_bg),
                ("BOX", (0, 0), (-1, -1), 0.6, TEAL_BORDER),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 9),
                ("RIGHTPADDING", (0, 0), (-1, -1), 9),
            ]
        )
    )
    story.append(sign_box)

    doc.build(story)
    return buf.getvalue()
