<div align="center">

![ClinicaVoice — Voice AI for Hospital TPA & Cashless Desks](public/images/og-preview.png)

# ClinicaVoice

**Voice AI & Cashless Pre-Auth Guardrail for Indian Hospital TPA Desks**

*20-second multilingual voice dictation or lab PDF / slip OCR → ABDM SOAP notes + ICD-10-CM codes → Pre-submission insurer audit → 1-tap mobile RMO sign-off → Printable A4 PDF & NHCX FHIR R4 packet.*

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
| **Live TPA Workspace** | https://clinicavoice.nexusmod.works/#/app | Unified **TPA Desk** & **Doctor Sign-Off** workspace (`CoastalCare Multispecialty` & `Yenepoya Ortho & Spine`) with Hey Koala live voice, lab/slip OCR & A4 PDF export |
| **Hospital Plans & Features** | https://clinicavoice.nexusmod.works/plans | Side-by-side plan comparison (**Nursing Home Starter `₹1,999`** vs **Hospital TPA Pro `₹4,999`**) |
| **Insurer Rulebooks (80/20)** | https://clinicavoice.nexusmod.works/rulebooks | Weighted clinical proof checklists for Star Health, HDFC ERGO, New India Assurance & IRDAI IPD rules |
| **Google Workspace Sign-In** | https://clinicavoice.nexusmod.works/#/login | Multi-tenant hospital onboarding, team invites & role-based sign-off (`doctor`, `billing`) |

> **1-Tap Mobile RMO Link (`Zero Laptop Needed`):** Inside the **TPA Desk** (`3. Mandatory Physician Sign-Off`), click **`Send 1-Tap Mobile Link`** to generate a signed, time-limited mobile URL (`/#/doctor-signoff?token=...`) and WhatsApp share message so attending doctors can dictate missing vitals and lock sign-off directly from their phone.

---

## The Real-World Hospital Problem

Indian hospitals (30–200 beds) and cashless nursing homes lose **10–18% of insured revenue (`₹1–2 Lakh/month`)** not inside the ICU, but at the admission-to-TPA paperwork gap:

1. **Doctors carry phones, not laptops:** Busy RMOs and consultants scribble 2-line admission slips (`"Ramesh Shetty, 52M, fever x 4d, ?Dengue, Admit Semi-Pvt, Star Health"`).
2. **TPA coordinators chase incomplete files:** Billing clerks spend 25–45 minutes deciphering handwriting, typing into Star Health / Medi Assist / Vidal portals, and calling RMOs on intercom while doctors are in OT/casualty.
3. **One missing proof = cascading deductions:** Submitting without baseline BP/Temp, NS1/CBC counts, MRI + physiotherapy trial notes, or room-rent cap checks triggers 4–6 hour discharge bed stalls and post-discharge write-offs.

---

## How ClinicaVoice Works (Two Role-Separated Views)

1. **Doctor Sign-Off View (`Zero Billing Screens`):**
   - Doctor dictates symptoms, vitals, and treatment plan for 20 seconds (`EN` / `HI` / `KN` / `ML` via **Hey Koala WebRTC** `@heykoalaai/client`) or uploads a Lab PDF / handwritten slip.
   - Reviews the structured ABDM SOAP note + ICD-10-CM codes (`A97.1`, `M23.2`, `K35.80`) and taps **`Approve & Lock Note`** — no rupee estimates, insurer checklists, or TPA clutter.
2. **TPA Desk View (`Pre-Submission Claim Guardrail`):**
   - **Capture (`1. Clinical Dictation & Lab Upload`):** Dictate at the desk or upload lab PDFs/slips with DPDP Act 2023 consent logging and Indian Phone / Aadhaar PII redaction (`redactPii`).
   - **Pre-Auth Audit (`2. Insurer Checklist`):** Deterministic clinical engine ([clinicalEngine.ts](src/lib/clinicalEngine.ts)) + AI extraction ([server.ts](server.ts)) scores readiness (`45% → 95%`), computes **Est. Value at Risk**, checks **Room-Rent Caps**, and highlights missing proofs (`+ Add Vitals`, `+ Attach NS1 Lab`). Unstated vitals/labs are flagged as missing — never hallucinated.
   - **1-Tap Mobile Lock & Export (`3. Physician Sign-Off & Export`):** Sends missing-item prompts to the attending doctor's phone (`/#/doctor-signoff?token=...`), then exports a hospital-letterhead **A4 Pre-Auth PDF (`pdf-lib`)** + **ABDM / NHCX FHIR R4 `ClaimBundle` JSON**.

---

## Architecture & Tech Stack

| Layer | Technology | Role in ClinicaVoice |
| :--- | :--- | :--- |
| **Frontend** | **React 19**, TypeScript, Vite 6, Tailwind CSS v4 | Modular Workspace (`Sidebar`, `CapturePanel`, `AuditPanel`, `DoctorView`, `Modals`), `/Present` deck, `/plans`, `/rulebooks`, `/doctor-signoff` |
| **Voice Transport** | **Hey Koala** (`@heykoalaai/client`, `/api/voice/start-call`, `/api/voice/webhook`) | LiveKit WebRTC (`India South`) streaming for `EN`/`HI`/`KN`/`ML` with filler cleanup (`cleanVoiceText`) & browser SpeechRecognition fallback |
| **Clinical Engine** | TypeScript Rules Engine ([clinicalEngine.ts](src/lib/clinicalEngine.ts)) + Node tests (`tsx --test`) | DPDP Phone/Aadhaar PII masking, deterministic room-rent cap checks, insurer gap detection & NHCX FHIR R4 bundle builder |
| **AI Extraction & OCR** | AWS Bedrock / OpenRouter (`server.ts`) | Structured SOAP/ICD-10 tool extraction and lab PDF / clinical slip parsing |
| **PDF & Backend Server** | **Express** (`server.ts` via `tsx`), **`pdf-lib`**, Nginx + `systemd` | Unified API & SPA static serving, HMAC-signed mobile doctor ping tokens, server-side A4 PDF dossier generation |
| **Observability** | Audit Trace Feed & **Zespan** hooks | Masked clinical audit trail (`BEDROCK_AUDIT`, `PROOF_UPLOAD`, `EASE_COMPLIANCE`) |

---

## Project Layout

```text
├── server.ts                          # Express server, API routes, Hey Koala call/webhook, pdf-lib A4 PDF generator
├── index.html                         # Vite entry HTML & OG meta tags
├── package.json                       # Unified Node + React scripts (dev, build, lint, test)
├── public/images/og-preview.png       # OpenGraph preview card & hero visual
├── src/
│   ├── App.tsx                        # Hash/path router (/, /app, /Present, /plans, /rulebooks, /login, /doctor-signoff)
│   ├── pages/
│   │   ├── Workspace.tsx              # TPA Desk & Doctor Sign-Off coordinator + Hey Koala WebRTC lifecycle
│   │   ├── DoctorSignOff.tsx          # Zero-laptop 1-tap mobile physician sign-off flow
│   │   ├── Home.tsx / Present.tsx     # Landing simulator & 5-slide problem deck
│   │   └── Plans.tsx / Rulebooks.tsx  # Pricing & weighted 80/20 insurer rulebooks
│   ├── components/workspace/
│   │   ├── Sidebar.tsx                # Multi-tenant hospital queue & total desk value at risk
│   │   ├── CapturePanel.tsx           # 20s voice dictation, lab upload & DPDP consent log
│   │   ├── AuditPanel.tsx             # Readiness ring, room-rent cap check, insurer gaps & export
│   │   ├── DoctorView.tsx             # Clutter-free physician dictation, SOAP review & sign-off
│   │   └── Modals.tsx                 # Admit patient, WhatsApp mobile doctor link & packet preview
│   └── lib/
│       ├── api.ts                     # Typed API client
│       ├── clinicalEngine.ts          # PII redaction, deterministic TPA audit & NHCX FHIR R4 export
│       └── clinicalEngine.test.ts     # Automated unit tests (`npm test`)
```

---

## Hospital Pricing

> **ROI Rule:** Saving even **one** `₹26,500` cashless claim deduction covers **13+ months of Starter** or **5+ months of Hospital TPA Pro**. Patients pay `₹0`.

| Plan | Price | Target Facility | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **Nursing Home Starter** | **`₹1,999` / hospital / mo** | Nursing homes & day-care centers (**up to 30 beds**) | 3 staff logins, 20s 4-language Hey Koala dictation, Lab PDF & slip OCR, 1-tap mobile RMO link, Star/HDFC/New India checklists, DPDP + A4 PDF export |
| **Hospital TPA Pro** | **`₹4,999` / hospital / mo** | Multi-specialty hospitals (**30–200 beds**) | Unlimited RMOs & TPA coordinators, live **Room-Rent Cap Alerts**, **Custom Hospital Query Rulebooks**, **ABDM / NHCX FHIR R4 bundle export** |

---

## Local Development & Verification

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env   # Fill HEYKOALA_API_KEY, OPENROUTER_API_KEY, ZESPAN_API_KEY, PUBLIC_BASE_URL, etc.

# 3. Typecheck, run clinical engine unit tests, and start dev server
npm run lint
npm test
npm run dev            # Runs Express API + Vite HMR middleware on PORT (default 3000)

# 4. Production build & run
npm run build
PORT=8066 NODE_ENV=production npm start
```

---

<div align="center">
Built by <strong>Team ForkNMerge (Team 18)</strong> — Mohammed Hamza Hafeel &amp; Anas Shareef · <strong>ForgeX 2026 (Mangaluru)</strong>
</div>
