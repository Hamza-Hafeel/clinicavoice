<div align="center">

![ClinicaVoice — Voice AI for Hospital TPA & Cashless Desks](frontend/public/images/og-preview.png)

# ClinicaVoice

**Voice AI & Cashless Pre-Auth Guardrail for Indian Hospital TPA Desks**

*20-second voice dictation or paper-slip/lab PDF OCR → ABDM SOAP notes + ICD-10-CM codes → Pre-submission insurer audit → 1-tap mobile RMO sign-off → Printable A4 PDF & NHCX FHIR R4 packet.*

[![Live App](https://img.shields.io/badge/Live%20Demo-clinicavoice.nexusmod.works-0d7f86?style=for-the-badge)](https://clinicavoice.nexusmod.works/#/app)
[![5-Slide Deck](https://img.shields.io/badge/Presentation-5%20Slide%20Deck-074448?style=for-the-badge)](https://clinicavoice.nexusmod.works/Present)
[![Plans](https://img.shields.io/badge/Pricing-%E2%82%B91%2C999%20%2F%20%E2%82%B94%2C999-13a27d?style=for-the-badge)](https://clinicavoice.nexusmod.works/plans)

</div>

---

## Live Demo Links

| Experience | URL | Purpose |
| :--- | :--- | :--- |
| **Main Landing Page** | https://clinicavoice.nexusmod.works | Overview, interactive **From Risky to Ready** simulator (`45% → 95%`), safety guardrails & FAQ |
| **5-Slide Problem Deck** | https://clinicavoice.nexusmod.works/Present | Presenter deck explaining the hospital ward-to-TPA leak before switching into the live demo |
| **Live TPA Workspace** | https://clinicavoice.nexusmod.works/#/app | Full multi-tenant dashboard (`CoastalCare Multispecialty` & `Yenepoya Ortho & Spine`) with live voice, slip/PDF OCR & A4 PDF export |
| **Hospital Plans & Features** | https://clinicavoice.nexusmod.works/plans | Side-by-side plan comparison (**Nursing Home Starter `₹1,999`** vs **Hospital TPA Pro `₹4,999`**) |
| **Insurer Rulebooks (80/20)** | https://clinicavoice.nexusmod.works/rulebooks | Weighted clinical proof checklists for Star Health, HDFC ERGO, New India Assurance & IRDAI IPD rules |
| **Google Workspace Sign-In** | https://clinicavoice.nexusmod.works/#/login | Multi-tenant hospital onboarding, team invites & role-based sign-off (`doctor`, `billing`, `reception`) |

> **1-Tap Mobile RMO Link (`Zero Laptop Needed`):** Inside the Workspace Top Header or Steps 1 & 3, click **`Share Doctor Link`** to generate a signed, time-limited mobile URL (`/#/doctor-signoff?token=...`) and WhatsApp share message so ward doctors can dictate missing vitals and lock sign-off directly from their phone.

---

## The Real-World Hospital Problem

Indian hospitals (30–200 beds) and cashless nursing homes lose **10–18% of insured revenue (`₹1–2 Lakh/month`)** not inside the ICU, but at the admission-to-TPA paperwork gap:

1. **Doctors carry phones, not laptops:** Busy RMOs and consultants scribble 2-line admission slips (`"Ramesh Shetty, 52M, fever x 4d, ?Dengue, Admit Semi-Pvt, Star Health"`).
2. **TPA coordinators chase incomplete files:** Billing clerks spend 25–45 minutes deciphering handwriting, typing into Star Health / Medi Assist / Vidal portals, and calling RMOs on intercom while doctors are in OT/casualty.
3. **One missing proof = cascading deductions:** Submitting without baseline BP/Temp, NS1/CBC counts, MRI + physiotherapy trial notes, or room-rent cap checks triggers 4–6 hour discharge bed stalls and post-discharge write-offs.

---

## How ClinicaVoice Works (Mobile-First for Doctors, Desktop-Ready for TPAs)

1. **Capture (Voice OR Paper OCR — Zero Extra Typing):**
   - **20-Second Voice Dictation:** Speak in English (`Deepgram Nova-3`), Hindi, Kannada, or Malayalam (`Sarvam saaras:v3`) via **Hey Koala WebRTC** (`Cartesia sonic-3` TTS, VAD noise filtering, phantom-silence cleanup).
   - **Paper Slip & Lab PDF OCR:** Upload a photo of a handwritten admission slip or an NS1/CBC/MRI PDF directly in the Workspace; **Claude Haiku Vision / `pypdf`** extracts verified vitals and lab values automatically.
2. **Clinical Structuring & Zero-Hallucination Audit (`AWS Bedrock`):**
   - Redacts phone and Aadhaar identifiers (DPDP Act 2023 standing consent notice + PII masking).
   - Generates ABDM SOAP notes and ICD-10-CM codes (`A97.1`, `M23.2`, `K35.80`) — strictly flagging unstated vitals or labs as **`MISSING`** without inventing values.
   - Evaluates cases against insurer checklists (**80% IRDAI + NHA Standard Treatment Guidelines**, **20% insurer/GIPSA SOPs & hospital custom query rulebooks**) and calculates **Rupee Value at Risk** (`₹26,500`).
3. **1-Tap Mobile Physician Clarification & Sign-Off (`Zespan` HITL Lock):**
   - TPA coordinator clicks **`Share Doctor Link`** → sends WhatsApp/mobile URL to the doctor’s phone.
   - Attending doctor dictates missing proof for 5 seconds on mobile and taps **`Approve & Lock`** (RBAC enforced + logged as a `physician_clinical_signoff` span in **Zespan**).
4. **Export Rejection-Proof Pre-Auth Packet:**
   - Downloads a hospital-letterhead **A4 PDF Pre-Auth Dossier** (`ReportLab`, including Section 3 extracted proofs & DPDP consent timestamp) + **ABDM / NHCX FHIR R4 JSON Bundle**.

---

## Architecture & Tech Stack

| Layer | Technology | Role in ClinicaVoice |
| :--- | :--- | :--- |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS | Marketing site, `/Present` deck, `/plans`, `/rulebooks`, Desktop TPA Workspace & `/doctor-signoff` mobile view |
| **Voice Transport** | **Hey Koala** (`/webCall`, webhooks, tools) + LiveKit WebRTC | Real-time low-latency browser mic streaming & mid-call tool webhooks (`/api/tools/*`) |
| **Speech & TTS** | **Deepgram Nova-3** (EN), **Sarvam `saaras:v3`** (HI/KN/ML), **Cartesia `sonic-3`** | Accurate multi-language dictation + crisp 1-second cue & phantom-silence filtering |
| **Clinical AI & OCR** | **AWS Bedrock** (via OpenRouter Claude Haiku/Sonnet) + `pypdf` + Pillow | Structured SOAP/ICD-10 tool calling, PDF/handwritten slip extraction & deterministic TPA auditing |
| **Observability & HITL** | **Zespan** (`zespan` SDK + `patch_openai` pre/post guardrails) | PII-redacted LLM trace spans + formal physician human-in-the-loop approval spans |
| **Backend & DB** | **FastAPI** (Python 3.12), **PostgreSQL**, ReportLab, `systemd` + Nginx | Multi-tenant hospital data isolation, Google OAuth + HMAC signed mobile tokens, server-side A4 PDFs |

---

## Hospital Pricing

> **ROI Rule:** Saving even **one** `₹26,500` cashless claim deduction covers **13+ months of Starter** or **5+ months of Hospital TPA Pro**. Patients pay `₹0`.

| Plan | Price | Target Facility | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **Nursing Home Starter** | **`₹1,999` / hospital / mo** | Nursing homes & day-care centers (**up to 30 beds**) | 3 staff logins, 20s 4-language dictation, Lab PDF & slip OCR, 1-tap mobile RMO link, Star/HDFC/New India checklists, DPDP + A4 PDF export |
| **Hospital TPA Pro** | **`₹4,999` / hospital / mo** | Multi-specialty hospitals (**30–200 beds**) | Unlimited RMOs & TPA coordinators, live **Room-Rent Cap Alerts**, **Custom Hospital Query Rulebooks**, **ABDM / NHCX FHIR R4 bundle export** |

---

## Local Development & Environment Setup

### 1. Backend (`FastAPI` + `PostgreSQL`)
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # Fill OPENROUTER_API_KEY, HEYKOALA_API_KEY, ZESPAN_API_KEY, DATABASE_URL, etc.
uvicorn main:app --host 127.0.0.1 --port 8066
```

### 2. Frontend (`React` + `Vite`)
```bash
cd frontend
npm install
npm run dev       # Local dev server (proxies /api to backend)
npm run build     # Production build served by Nginx
```

---

<div align="center">
Built by <strong>Team ForkNMerge (Team 18)</strong> — Mohammed Hamza Hafeel &amp; Anas Shareef · <strong>ForgeX 2026 (Mangaluru)</strong>
</div>
