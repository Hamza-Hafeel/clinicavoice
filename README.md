# ClinicaVoice — Voice-First OPD Intake, Ambient Scribe & TPA Pre-Auth Guardrail

Built by **Team ForkNMerge (Team 18)** — Mohammed Hamza Hafeel & Anas Shareef — at **ForgeX 2026 (Mangaluru)**.

## What It Does
1. **Patient Pre-Triage Call (`Hey Koala` + Sarvam STT/TTS + `krisp_viva`):** Captures verbal DPDP Act 2023 consent, chief complaints, allergies, and red-flag symptoms via real-time WebRTC audio with zero patient app fatigue.
2. **Doctor 20-Second Ambient Dictation (`Hey Koala` + `AWS Bedrock`):** Converts voice dictation into ABDM/FHIR-ready SOAP notes and ICD-10-CM codes with mandatory physician sign-off lock.
3. **TPA Cashless Pre-Auth Blocker (`AWS Bedrock` Guardrail):** Audits clinical notes against Indian insurer/TPA rules (Star Health, HDFC Ergo, New India Assurance) before billing/discharge to catch missing vitals, lab attachments, or clinical justification that trigger claim deductions.

## Architecture
- **Voice Transport & Agent:** Hey Koala `POST /webCall` + LiveKit WebRTC + Sarvam `saaras:v4` STT + `ishita_en_medical` TTS + custom mid-call HTTP `tools` (`/api/tools/intake`, `/api/tools/clinical-audit`, `/api/tools/confirm-proof`).
- **Reasoning & Guardrails:** AWS Bedrock (Claude models) for SOAP structuring, TPA denial scoring, PII redaction, and non-autonomous safety gates.
- **Stack:** FastAPI (Python 3.12) + Vite / React / Tailwind CSS + Nginx / Let's Encrypt SSL.
