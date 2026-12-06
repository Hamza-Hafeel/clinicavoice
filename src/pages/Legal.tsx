import { Icon, LinkButton, Logo, Pill } from '../components/ui'

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const isPrivacy = kind === 'privacy'
  const effectiveDate = 'December 5, 2026'

  return (
    <div className="min-h-screen bg-[#f2f7f7] text-teal-950">
      <header className="border-b border-teal-100 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-5 lg:px-8">
          <a href="/" aria-label="ClinicaVoice Home">
            <Logo />
          </a>
          <div className="flex items-center gap-2">
            <a href="/privacy" className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${isPrivacy ? 'bg-teal-50 text-teal-900' : 'text-muted hover:text-teal-900'}`}>
              Privacy Policy
            </a>
            <a href="/terms" className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${!isPrivacy ? 'bg-teal-50 text-teal-900' : 'text-muted hover:text-teal-900'}`}>
              Terms of Service
            </a>
            <LinkButton href="/#/app" size="sm" variant="primary">
              Open workspace <Icon name="arrow" className="size-3.5" />
            </LinkButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-10 lg:px-8">
        <div className="rounded-2xl border border-teal-100 bg-white p-8 shadow-sm sm:p-10">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="teal">{isPrivacy ? 'DPDP Act 2023 Aligned' : 'Clinical SaaS Agreement'}</Pill>
            <span className="text-xs text-muted">Effective: {effectiveDate} · clinicavoice.nexusmod.works</span>
          </div>

          <h1 className="mt-4 font-display text-4xl text-teal-950">
            {isPrivacy ? 'ClinicaVoice Privacy Policy' : 'ClinicaVoice Terms of Service'}
          </h1>

          {isPrivacy ? (
            <div className="mt-6 space-y-6 text-sm leading-relaxed text-slate-700">
              <section>
                <h2 className="text-base font-semibold text-teal-950">1. Overview &amp; Data Controller</h2>
                <p className="mt-1.5">
                  ClinicaVoice (&ldquo;we&rdquo;, &ldquo;our&rdquo;) provides voice-first hospital admission scribing,
                  ABDM/NHCX clinical structuring, and cashless insurance pre-authorization readiness workflows for nursing homes and hospitals across India.
                  Each participating hospital acts as the Data Fiduciary under the Digital Personal Data Protection (DPDP) Act, 2023.
                </p>
              </section>

              <section>
                <h2 className="text-base font-semibold text-teal-950">2. Information We Process</h2>
                <ul className="mt-1.5 list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Staff Account Data (Google Sign-In / Clinic Onboarding):</strong> When clinic staff authenticate, we process
                    name, verified work email address, clinic workspace ID, and role (Doctor, Billing/TPA Officer, or Reception).
                  </li>
                  <li>
                    <strong>Standing Consent &amp; Admission Voice Capture:</strong> Captured under hospital DPDP Act 2023 standing
                    notice strictly for inpatient clinical documentation, ABDM SOAP structuring, and cashless TPA pre-auths.
                  </li>
                  <li>
                    <strong>Clinical Audio &amp; Transcripts:</strong> Real-time WebRTC audio (via Hey Koala) and doctor dictation are
                    structured into ABDM/FHIR-ready SOAP notes and ICD-10 hints.
                  </li>
                </ul>
              </section>

              <section>
                <h2 className="text-base font-semibold text-teal-950">3. PII Redaction &amp; AI Safeguards</h2>
                <p className="mt-1.5">
                  Phone numbers and Aadhaar-like government identifiers detected in speech or dictation are masked
                  (<code className="rounded bg-teal-50 px-1 py-0.5">[PHONE_REDACTED]</code>,{' '}
                  <code className="rounded bg-teal-50 px-1 py-0.5">[ID_REDACTED]</code>) prior to LLM clinical structuring on AWS Bedrock
                  (via OpenRouter). Observability and guardrail spans are logged via Zespan without storing raw private keys client-side.
                </p>
              </section>

              <section>
                <h2 className="text-base font-semibold text-teal-950">4. Multi-Clinic Data Isolation &amp; Storage</h2>
                <p className="mt-1.5">
                  Hospital workspaces, IPD encounters, and audit trails are stored in PostgreSQL partitioned strictly by{' '}
                  <code className="rounded bg-teal-50 px-1 py-0.5">clinic_id</code>. Cross-clinic requests are blocked at the API layer,
                  and we do not sell or share clinic or patient data for advertising.
                </p>
              </section>

              <section>
                <h2 className="text-base font-semibold text-teal-950">5. Your Rights &amp; Contact</h2>
                <p className="mt-1.5">
                  Patients and clinic administrators may request access, correction, export (FHIR R4 JSON), or deletion of encounter
                  records through their attending clinic desk or by contacting the ClinicaVoice team at{' '}
                  <a href="mailto:support@clinicavoice.nexusmod.works" className="font-semibold text-teal-700 underline">
                    support@clinicavoice.nexusmod.works
                  </a>.
                </p>
              </section>
            </div>
          ) : (
            <div className="mt-6 space-y-6 text-sm leading-relaxed text-slate-700">
              <section>
                <h2 className="text-base font-semibold text-teal-950">1. Acceptance of Terms</h2>
                <p className="mt-1.5">
                  By accessing or operating a ClinicaVoice clinic workspace at{' '}
                  <code className="rounded bg-teal-50 px-1 py-0.5">clinicavoice.nexusmod.works</code>, you agree to these Terms of
                  Service on behalf of yourself and your healthcare facility.
                </p>
              </section>

              <section>
                <h2 className="text-base font-semibold text-teal-950">2. Clinical Decision-Support Only (No Autonomous Rx/Dx)</h2>
                <p className="mt-1.5">
                  ClinicaVoice is an administrative and clinical documentation copilot. It is <strong>strictly assistive</strong>: it
                  does not autonomously diagnose, prescribe medications, or submit binding medical decisions. Every SOAP note,
                  diagnostic code, and TPA pre-authorization packet requires explicit review and sign-off by a licensed attending
                  physician.
                </p>
              </section>

              <section>
                <h2 className="text-base font-semibold text-teal-950">3. Clinic Accounts &amp; Role-Based Access</h2>
                <p className="mt-1.5">
                  Hospital administrators are responsible for managing staff access across Doctor, Billing/TPA Desk, and Reception
                  roles within their workspace and obtaining patient DPDP consent prior to voice recording.
                </p>
              </section>

              <section>
                <h2 className="text-base font-semibold text-teal-950">4. TPA Pre-Auth Readiness Disclaimer</h2>
                <p className="mt-1.5">
                  Claim readiness scores and checklist flags are informational audits designed to reduce documentation omissions prior
                  to submission. Final cashless authorization or claim settlement remains solely with the patient&apos;s insurer or TPA.
                </p>
              </section>

              <section>
                <h2 className="text-base font-semibold text-teal-950">5. Governing Law &amp; Support</h2>
                <p className="mt-1.5">
                  These terms are governed by the laws of India. Questions or compliance inquiries can be directed to{' '}
                  <a href="mailto:support@clinicavoice.nexusmod.works" className="font-semibold text-teal-700 underline">
                    support@clinicavoice.nexusmod.works
                  </a>.
                </p>
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
