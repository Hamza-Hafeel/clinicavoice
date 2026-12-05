import { Fragment } from 'react'
import { Icon, LinkButton, Logo, Pill, cx } from '../components/ui'

type CellValue = boolean | string

type FeatureGroup = {
  group: string
  rows: Array<{
    name: string
    detail: string
    starter: CellValue
    pro: CellValue
  }>
}

const FEATURE_GROUPS: FeatureGroup[] = [
  {
    group: 'Hospital Capacity & Team Access',
    rows: [
      {
        name: 'Licensed Hospital Bed Capacity',
        detail: 'Designed for nursing homes up to large multi-specialty hospitals',
        starter: 'Up to 30 beds',
        pro: '30 – 200 beds',
      },
      {
        name: 'RMOs & TPA Desk Coordinators',
        detail: 'Active duty doctors, billing clerks, and admission staff accounts',
        starter: 'Up to 3 staff logins',
        pro: 'Unlimited RMOs & TPA coordinators',
      },
      {
        name: 'Google Workspace Tenant Isolation',
        detail: 'Private PostgreSQL hospital workspace with encrypted sessions',
        starter: true,
        pro: true,
      },
      {
        name: 'Role-Based Access Lock (RBAC)',
        detail: 'Only Attending Doctors can sign off clinical notes & cashless pre-auth packets',
        starter: true,
        pro: true,
      },
    ],
  },
  {
    group: 'Voice Dictation & Clinical Structuring',
    rows: [
      {
        name: '20-Second Admission Voice Dictation',
        detail: 'Hey Koala WebRTC voice capture with ward background-noise filter',
        starter: true,
        pro: true,
      },
      {
        name: 'Multi-Language Clinical Dictation',
        detail: 'English, Hindi, Kannada, and Malayalam speech recognition',
        starter: '4 languages',
        pro: '4 languages + custom accent bias',
      },
      {
        name: 'ABDM SOAP Note & ICD-10-CM Mapping',
        detail: 'Structured Subjective, Objective, Assessment, Plan + diagnosis codes',
        starter: true,
        pro: true,
      },
      {
        name: 'Zero-Hallucination MISSING Flagging',
        detail: 'Flags unstated vitals or labs strictly as MISSING — never invents values',
        starter: true,
        pro: true,
      },
      {
        name: 'Lab PDF & Handwritten Slip OCR',
        detail: 'Upload NS1/CBC lab PDFs or admission slip photos; Bedrock extracts vitals & labs automatically',
        starter: true,
        pro: true,
      },
      {
        name: '1-Tap Mobile RMO Quick-Fix & Sign-Off',
        detail: 'TPA desk pings the doctor’s phone via WhatsApp link — zero laptop needed on rounds',
        starter: true,
        pro: true,
      },
    ],
  },
  {
    group: 'Cashless TPA Pre-Auth & Revenue Protection',
    rows: [
      {
        name: 'Major Insurer Checklists',
        detail: 'Star Health, HDFC ERGO, New India Assurance & ICICI Lombard SOP rules',
        starter: true,
        pro: true,
      },
      {
        name: 'Claim Readiness Score & Value-at-Risk',
        detail: 'Catches missing lab reports or clinical justifications before submission',
        starter: true,
        pro: true,
      },
      {
        name: 'Room-Rent Cap Alerts',
        detail: 'Flags when selected ward exceeds policy daily cap (prevents proportionate deductions)',
        starter: false,
        pro: true,
      },
      {
        name: 'Custom Hospital Query Rulebooks',
        detail: 'Encode your hospital’s recurring historical TPA query triggers',
        starter: false,
        pro: true,
      },
      {
        name: 'Self-Pay / Cash Settlement Bypass',
        detail: 'Automatically skips TPA rules for walk-in cash or UPI admissions',
        starter: true,
        pro: true,
      },
    ],
  },
  {
    group: 'Compliance, Audit & Exports',
    rows: [
      {
        name: 'DPDP Act 2023 Consent & PII Masking',
        detail: 'Logs verbal consent & masks phone / Aadhaar numbers prior to LLM inference',
        starter: true,
        pro: true,
      },
      {
        name: 'A4 Printable Pre-Auth & Clinical Proofs PDF',
        detail: 'Hospital letterhead A4 PDF ready for Star Health / Medi Assist upload',
        starter: true,
        pro: true,
      },
      {
        name: 'ABDM / NHCX FHIR R4 Bundle Export',
        detail: 'Standardized NRCES FHIR R4 JSON packet for National Health Claims Exchange',
        starter: false,
        pro: true,
      },
      {
        name: 'Zespan Compliance Audit Trail',
        detail: 'Timestamped human-in-the-loop physician approval spans',
        starter: true,
        pro: true,
      },
    ],
  },
]

function CellBadge({ value, highlight }: { value: CellValue; highlight?: boolean }) {
  if (typeof value === 'string') {
    return <span className={cx('text-xs font-semibold', highlight ? 'text-teal-900' : 'text-teal-950')}>{value}</span>
  }
  return value ? (
    <span className="inline-flex size-6 items-center justify-center rounded-full bg-emerald-600 text-white" aria-label="Included">
      <Icon name="check" className="size-3.5" strokeWidth={3} />
    </span>
  ) : (
    <span className="text-xs font-semibold text-slate-400" aria-label="Not included">
      —
    </span>
  )
}

export default function PlansPage() {
  return (
    <div className="min-h-screen bg-[#f2f7f7] text-teal-950">
      <header className="sticky top-0 z-30 border-b border-teal-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-4 px-5 lg:px-8">
          <a href="/" aria-label="ClinicaVoice Home">
            <Logo />
          </a>
          <nav className="hidden items-center gap-6 text-sm font-medium text-muted md:flex">
            <a href="/" className="hover:text-teal-900">
              Overview
            </a>
            <a href="/#how" className="hover:text-teal-900">
              How it works
            </a>
            <a href="/#claim-check" className="hover:text-teal-900">
              Live Demo
            </a>
            <span className="font-semibold text-teal-800">Plans &amp; Features</span>
          </nav>
          <div className="flex items-center gap-2">
            <a href="/#/login" className="hidden sm:inline-flex rounded-full px-3.5 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50">
              Sign in
            </a>
            <LinkButton href="/#/app" size="sm" variant="primary">
              Open workspace <Icon name="arrow" className="size-3.5" />
            </LinkButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-14 lg:px-8">
        {/* Top Hero */}
        <div className="mx-auto max-w-3xl text-center">
          <Pill tone="teal">14-Day Free Hospital Trial · Patients Pay ₹0</Pill>
          <h1 className="mt-4 font-display text-4xl leading-tight tracking-tight text-teal-950 sm:text-5xl">
            Built for Indian Nursing Homes &amp; Hospital TPA Desks
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted">
            One prevented ₹26,500 claim deduction pays for months of ClinicaVoice. Choose the tier that matches your inpatient bed count and TPA team size.
          </p>
        </div>

        {/* Plan Summary Cards */}
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          {/* Nursing Home Starter */}
          <div className="flex flex-col rounded-[28px] border border-teal-100 bg-white p-8 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">Tier 1 · Small Hospitals</span>
                <h2 className="mt-1 font-display text-3xl text-teal-950">Nursing Home Starter</h2>
              </div>
              <Pill tone="teal">Up to 30 beds</Pill>
            </div>
            <p className="mt-2 text-sm text-muted">Built for cashless nursing homes and specialty surgical centers starting their first TPA automation.</p>
            <div className="mt-6 flex items-baseline gap-2 border-b border-teal-100 pb-6">
              <span className="text-5xl font-bold tracking-tight text-teal-950">₹4,999</span>
              <span className="text-sm text-muted">per hospital / month</span>
            </div>
            <ul className="mt-6 space-y-3 text-sm text-teal-950">
              {[
                'Up to 30 inpatient beds & 3 staff logins (RMOs / TPA)',
                '20-sec voice-to-pre-auth dictation (EN · HI · KN · ML)',
                'ABDM SOAP notes, ICD-10-CM codes & Lab PDF / Slip OCR',
                'Star Health, HDFC ERGO & New India pre-auth checklists',
                'DPDP Act 2023 consent log, PII redaction & printable A4 PDF',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-teal-50 text-teal-700">
                    <Icon name="check" className="size-3.5" strokeWidth={3} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <LinkButton href="/#/login?plan=starter" variant="primary" className="mt-8 w-full">
              Start with Nursing Home Starter
            </LinkButton>
          </div>

          {/* Hospital TPA Pro */}
          <div className="relative flex flex-col overflow-hidden rounded-[28px] bg-teal-banner p-8 text-white shadow-soft">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-200">Tier 2 · Multi-Specialty</span>
                <h2 className="mt-1 font-display text-3xl text-white">Hospital TPA Pro</h2>
              </div>
              <Pill tone="white">Most popular</Pill>
            </div>
            <p className="mt-2 text-sm text-teal-50/90">Full multi-desk RMO &amp; cashless TPA suite for 30–200 bed hospitals protecting high-volume claims.</p>
            <div className="mt-6 flex items-baseline gap-2 border-b border-white/20 pb-6">
              <span className="text-5xl font-bold tracking-tight text-white">₹9,999</span>
              <span className="text-sm text-teal-100">per hospital / month</span>
            </div>
            <ul className="mt-6 space-y-3 text-sm text-white">
              {[
                '30–200 beds with unlimited RMOs & TPA coordinators',
                'Everything in Nursing Home Starter included',
                'Live Room-Rent Cap Alerts (flags proportionate deduction risk)',
                'Custom hospital query rulebooks from your past TPA letters',
                'ABDM / NHCX FHIR R4 packet export + A4 PDF pre-auth dossier',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-white text-teal-800">
                    <Icon name="check" className="size-3.5" strokeWidth={3} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <LinkButton href="/#/login?plan=pro" variant="white" className="mt-8 w-full">
              Start with Hospital TPA Pro
            </LinkButton>
          </div>
        </div>

        {/* Full Feature Matrix */}
        <section className="mt-16 overflow-hidden rounded-[28px] border border-teal-100 bg-white shadow-sm">
          <div className="border-b border-teal-100 bg-[#f8fbfb] px-6 py-5 sm:px-8">
            <h2 className="font-display text-2xl text-teal-950">Complete Feature Breakdown</h2>
            <p className="mt-1 text-sm text-muted">Everything included in your hospital workspace from Day 1.</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-teal-100 bg-white text-xs font-semibold uppercase tracking-wider text-muted">
                  <th className="px-6 py-4 sm:px-8">Capability</th>
                  <th className="w-48 px-4 py-4 text-center">Nursing Home Starter</th>
                  <th className="w-48 bg-teal-50/50 px-4 py-4 text-center text-teal-900">Hospital TPA Pro</th>
                </tr>
              </thead>
              <tbody>
                {FEATURE_GROUPS.map((grp) => (
                  <Fragment key={grp.group}>
                    <tr className="border-y border-teal-100 bg-teal-50/60">
                      <td colSpan={3} className="px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-teal-800 sm:px-8">
                        {grp.group}
                      </td>
                    </tr>
                    {grp.rows.map((row) => (
                      <tr key={row.name} className="border-b border-teal-100/70 last:border-b-0">
                        <td className="px-6 py-4 sm:px-8">
                          <div className="text-sm font-semibold text-teal-950">{row.name}</div>
                          <div className="mt-0.5 text-xs text-muted">{row.detail}</div>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <CellBadge value={row.starter} />
                        </td>
                        <td className="bg-teal-50/35 px-4 py-4 text-center">
                          <CellBadge value={row.pro} highlight />
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom ROI Strip */}
        <section className="mt-12 rounded-[26px] border border-teal-100 bg-white p-7 sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-wider text-teal-700">Hospital Economics</div>
              <h3 className="mt-1 font-display text-2xl text-teal-950">Zero rip-and-replace. Pays for itself on Claim #1.</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                No existing HIS migration required. RMOs dictate in 20 seconds, and your TPA desk downloads a clean A4 PDF + NHCX FHIR R4 packet ready to upload to Star Health, Medi Assist, or HDFC ERGO portals.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <LinkButton href="/#/app" variant="outline">
                Try Live Demo First
              </LinkButton>
              <LinkButton href="/#/login?plan=pro" variant="primary">
                Start 14-Day Trial
              </LinkButton>
            </div>
          </div>
        </section>
      </main>

      <footer className="mt-12 bg-teal-950 px-5 py-10 text-teal-100 lg:px-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 text-sm">
          <Logo light />
          <div className="flex flex-wrap items-center gap-5">
            <a href="/" className="hover:text-white hover:underline">
              Home
            </a>
            <a href="/privacy" className="hover:text-white hover:underline">
              Privacy Policy
            </a>
            <a href="/terms" className="hover:text-white hover:underline">
              Terms of Service
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
