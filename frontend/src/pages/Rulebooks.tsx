import { Icon, LinkButton, Logo, Pill } from '../components/ui'

type RuleItem = {
  label: string
  weight: string
}

type InsurerRulebook = {
  insurer: string
  category: string
  icdHint: string
  ruleRef: string
  items: RuleItem[]
}

const RULEBOOKS: InsurerRulebook[] = [
  {
    insurer: 'Star Health',
    category: 'Acute Febrile Illness / Dengue',
    icdHint: 'A97.1 (Dengue with warning signs)',
    ruleRef: 'Star Health Cashless Acute Febrile Illness SOP v4.2 + IRDAI Pre-Auth Format',
    items: [
      { label: 'Positive NS1 Antigen or IgM ELISA lab report attached', weight: '30%' },
      { label: 'Baseline + serial Platelet count (<1,00,000/cumm threshold or drop trend)', weight: '25%' },
      { label: 'Recorded vitals (BP, Pulse, Temp, SpO2) justifying inpatient IV care', weight: '25%' },
      { label: 'Explicit onset date / duration of fever (>=3 days or warning signs)', weight: '20%' },
    ],
  },
  {
    insurer: 'HDFC ERGO',
    category: 'Planned Orthopedic / Arthroscopy',
    icdHint: 'M23.2 (Meniscus tear / internal derangement)',
    ruleRef: 'HDFC ERGO Planned Orthopedic Surgery Pre-Auth Checklist',
    items: [
      { label: 'MRI knee report showing Grade II/III tear attached', weight: '35%' },
      { label: 'Documented 4–6 weeks conservative physiotherapy failure note', weight: '35%' },
      { label: 'Positive McMurray / joint-line tenderness + pre-op vitals', weight: '15%' },
      { label: 'Estimated implant / arthroscopy cost breakup for cashless lock', weight: '15%' },
    ],
  },
  {
    insurer: 'New India Assurance',
    category: 'GIPSA Emergency Surgery / Appendicitis',
    icdHint: 'K35.80 (Acute appendicitis)',
    ruleRef: 'GIPSA / New India Cashless Emergency Surgical Guidelines',
    items: [
      { label: 'USG Abdomen / CT confirming acute appendicitis', weight: '35%' },
      { label: 'CBC / Elevated WBC count supporting acute inflammation', weight: '25%' },
      { label: 'RIF tenderness / guarding exam + baseline vitals', weight: '25%' },
      { label: 'Emergency laparoscopic appendicectomy plan documented', weight: '15%' },
    ],
  },
  {
    insurer: 'All 30+ IRDAI Insurers & TPAs',
    category: 'Standard General IPD & Room-Rent Cap',
    icdHint: 'IRDAI Standardized Pre-Auth + NHA STGs',
    ruleRef: 'IRDAI Standardized Cashless Pre-Auth Guidelines + Room-Rent Proportionate Cap',
    items: [
      { label: 'Admission vitals (BP, HR, SpO2, Temp) documented', weight: '30%' },
      { label: 'Chief complaint duration & clinical severity justification', weight: '25%' },
      { label: 'Supporting lab / radiology evidence justifying inpatient admission', weight: '30%' },
      { label: 'IV medication / surgical intervention plan & estimated LOS + ward cap check', weight: '15%' },
    ],
  },
]

export default function RulebooksPage() {
  return (
    <div className="min-h-screen bg-[#f5fbfb] text-teal-950">
      <header className="border-b border-teal-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 lg:px-8">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm font-medium text-teal-950/75 md:flex">
            <a href="/" className="hover:text-teal-700">
              Home
            </a>
            <a href="/plans" className="hover:text-teal-700">
              Plans &amp; Features
            </a>
            <a href="/rulebooks" className="font-semibold text-teal-700">
              Rulebooks
            </a>
          </nav>
          <div className="flex items-center gap-2.5">
            <LinkButton href="/#/app" size="sm">
              Open workspace <Icon name="arrow" className="size-4" />
            </LinkButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-14 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <Pill tone="teal">IRDAI · NHA STGs · Hospital Query Rulebooks</Pill>
          <h1 className="mt-4 font-display text-4xl leading-tight tracking-tight text-teal-950 sm:text-5xl">
            How ClinicaVoice knows what each insurer requires
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted sm:text-lg">
            80% of cashless pre-auth rules are standardized across India by <strong>IRDAI</strong> and{' '}
            <strong>NHA Standard Treatment Guidelines</strong>. The remaining 20% comes from insurer SOPs and your hospital’s own historical TPA query letters.
          </p>
        </div>

        <div className="mt-10 grid gap-4 rounded-3xl bg-white p-6 shadow-card ring-1 ring-teal-100 md:grid-cols-3">
          {[
            {
              title: '80% IRDAI + NHA Standard',
              body: 'Every IRDAI-regulated insurer (~30+ insurers, ~20 TPAs) uses the same core cashless pre-auth format and diagnosis-level clinical proofs.',
            },
            {
              title: '20% Insurer & GIPSA SOPs',
              body: 'We encode insurer-specific triggers such as room-rent proportionate caps, MRI/physio duration rules, and implant cost breakups.',
            },
            {
              title: 'Custom Hospital Rulebooks',
              body: 'On Hospital TPA Pro, we ingest your hospital’s last 3–6 months of real TPA query emails so recurring rejections are blocked automatically.',
            },
          ].map((b) => (
            <div key={b.title} className="rounded-2xl bg-[#f7fbfb] p-5 ring-1 ring-teal-100">
              <div className="text-sm font-bold text-teal-950">{b.title}</div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">{b.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {RULEBOOKS.map((rb) => (
            <section key={rb.insurer} className="rounded-3xl bg-white p-7 shadow-card ring-1 ring-teal-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-2xl text-teal-950">{rb.insurer}</h2>
                <Pill tone="lav">{rb.category}</Pill>
              </div>
              <div className="mt-2 text-xs font-medium text-teal-800">{rb.icdHint}</div>
              <div className="mt-1 text-[11px] text-muted">{rb.ruleRef}</div>

              <ul className="mt-5 space-y-2.5">
                {rb.items.map((item) => (
                  <li key={item.label} className="flex items-start justify-between gap-3 rounded-xl bg-[#f8fbfb] px-4 py-2.5 text-sm ring-1 ring-teal-100">
                    <span className="flex items-start gap-2.5">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
                        <Icon name="check" className="size-3" strokeWidth={3} />
                      </span>
                      <span className="text-teal-950">{item.label}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800 ring-1 ring-teal-200">
                      {item.weight}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-center gap-4 rounded-3xl bg-teal-banner px-6 py-8 text-center text-white">
          <div className="max-w-xl">
            <h3 className="font-display text-2xl">See these checklists audit a live case</h3>
            <p className="mt-1 text-sm text-teal-50/90">
              Test IPD-104 (Star Health Dengue) in the TPA Workspace — upload an NS1 PDF or ping the RMO on mobile.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <LinkButton href="/#/app" variant="white">
              Open TPA Workspace <Icon name="arrow" className="size-4" />
            </LinkButton>
            <LinkButton href="/plans" variant="glass">
              View Hospital Plans
            </LinkButton>
          </div>
        </div>
      </main>
    </div>
  )
}
