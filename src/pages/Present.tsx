import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Icon, LinkButton, Logo, Pill, Rings, cx } from '../components/ui'

type SlideMeta = {
  n: string
  kicker: string
  headline: ReactNode
  dark?: boolean
  render: () => ReactNode
}

const SLIDES: SlideMeta[] = [
  {
    n: '01',
    kicker: 'The Silent Cashless Leak',
    dark: true,
    headline: (
      <>
        Indian hospitals don’t lose cashless claims in the ICU<span className="font-sans">.</span>{' '}
        <span className="text-teal-100">They lose them at the paperwork desk</span>
        <span className="font-sans">.</span>
      </>
    ),
    render: () => (
      <div className="mt-7 space-y-5">
        <div className="grid gap-5 sm:grid-cols-3">
          {[
            {
              stat: '10–18%',
              label: 'Insured revenue lost',
              sub: 'Short-settled or deducted when baseline vitals & lab proofs are missing on submission.',
            },
            {
              stat: '₹1–2 Lakh',
              label: 'Monthly bleed / 50-bed hospital',
              sub: 'Post-discharge write-offs and rejected inpatient medical-necessity claims.',
            },
            {
              stat: '30+ Insurers',
              label: 'Across ~20 TPAs',
              sub: 'Different portals, shifting IRDAI/GIPSA rules, and manual document checklists.',
            },
          ].map((card) => (
            <div key={card.stat} className="rounded-3xl bg-white/10 p-6 ring-1 ring-white/20 backdrop-blur-sm">
              <div className="text-4xl font-bold tracking-tight text-white sm:text-5xl tabular-nums">{card.stat}</div>
              <div className="mt-2.5 text-sm font-semibold text-teal-100">{card.label}</div>
              <p className="mt-2 text-sm leading-relaxed text-teal-50/85">{card.sub}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-2xl bg-black/20 p-4 ring-1 ring-white/15 sm:grid-cols-4">
          {[
            ['01', '2-line RMO slip scribbled between rounds'],
            ['02', 'Billing clerk guesses portal fields'],
            ['03', 'Submitted with missing labs / vitals'],
            ['04', 'TPA query hits on discharge day'],
          ].map(([step, text]) => (
            <div key={step} className="flex items-start gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/15 font-mono text-[11px] font-bold text-teal-100">
                {step}
              </span>
              <span className="text-xs leading-snug text-teal-50/90">{text}</span>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    n: '02',
    kicker: 'Problem 1 · The Ward-to-TPA Disconnect',
    headline: (
      <>
        Doctors carry phones<span className="font-sans">,</span> not laptops<span className="font-sans">.</span>{' '}
        <span className="text-gradient">Billing clerks chase 2-line slips</span>
        <span className="font-sans">.</span>
      </>
    ),
    render: () => (
      <div className="mt-7 grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col justify-between rounded-3xl bg-white p-6 shadow-card ring-1 ring-teal-100">
          <div>
            <Pill tone="teal">Hospital Floor · RMO &amp; Consultant (20 Seconds)</Pill>
            <h3 className="mt-3 font-display text-2xl text-teal-950">No time for desktop insurer portals</h3>
            <div className="mt-4 rounded-2xl border border-dashed border-teal-200 bg-[#f7fbfb] p-4 font-mono text-xs leading-relaxed text-teal-950">
              “Ramesh Shetty, 52M. Fever x 4d, headache, ?Dengue. Admit Semi-Pvt Ward. Star Health.”
            </div>
          </div>
          <ul className="mt-5 space-y-2.5 text-sm text-teal-950">
            <li className="flex items-start gap-2.5">
              <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={2.8} />
              <span>Doctors move from casualty to OT — they never sit at billing PCs</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={2.8} />
              <span>6-page TPA pre-auth justifications get skipped or abbreviated</span>
            </li>
          </ul>
        </div>

        <div className="flex flex-col justify-between rounded-3xl bg-white p-6 shadow-card ring-1 ring-teal-100">
          <div>
            <Pill tone="alert">TPA Desk · Billing Coordinator (25–45 Mins / File)</Pill>
            <h3 className="mt-3 font-display text-2xl text-teal-950">Manual deciphering &amp; intercom tag</h3>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm text-teal-950">
            {[
              'Decodes rushed handwritten slips & scans paper indoor case sheets',
              'Re-keys data across Star Health, Medi Assist, Vidal & MDIndia portals',
              'Finds out baseline BP, onset duration, or NS1/CBC report is missing too late',
              'Calls the RMO 3–4 times while the doctor is scrubbed in OT / ICU',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5 rounded-xl bg-alert-soft px-3.5 py-2.5 font-medium">
                <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={3} />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    ),
  },
  {
    n: '03',
    kicker: 'Problem 2 · Query Traps & Proportionate Deductions',
    headline: (
      <>
        One missing proof triggers{' '}
        <span className="text-gradient">cascading cashless deductions</span>
        <span className="font-sans">.</span>
      </>
    ),
    render: () => (
      <div className="mt-7 grid gap-5 sm:grid-cols-2">
        {[
          {
            badge: 'Star Health · Acute Fever / Dengue',
            impact: '₹26,500 at risk',
            title: 'No baseline BP or NS1/CBC attached',
            body: 'Inpatient medical necessity gets rejected or downgraded to OPD/short-stay rates.',
          },
          {
            badge: 'HDFC ERGO · Planned Ortho Surgery',
            impact: 'Pre-auth rejected',
            title: 'MRI attached, physio trial missing',
            body: 'Surgical approval fails without documented 4–6 weeks of conservative physiotherapy.',
          },
          {
            badge: 'All TPAs · Room-Rent Cap Trap',
            impact: '33% proportionate cut',
            title: '₹7,500/day bed chosen on ₹5,000 cap',
            body: 'Exceeding room cap silently slashes surgeon fees, anesthesia, labs & OT charges across the entire bill.',
          },
          {
            badge: '30–200 Bed Nursing Homes',
            impact: 'Zero pre-submit check',
            title: 'No compliance or hallucination guardrail',
            body: 'Unverified submissions either miss mandatory rules or invite post-discharge TPA short-payments.',
          },
        ].map((item) => (
          <div key={item.title} className="rounded-3xl bg-white p-6 shadow-card ring-1 ring-teal-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Pill tone="alert">{item.badge}</Pill>
              <span className="font-mono text-xs font-bold text-[#b9402f]">{item.impact}</span>
            </div>
            <h3 className="mt-3 font-display text-xl text-teal-950">{item.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{item.body}</p>
          </div>
        ))}
      </div>
    ),
  },
  {
    n: '04',
    kicker: 'Problem 3 · Blocked Beds & Angry Families',
    headline: (
      <>
        When a TPA query hits on discharge day<span className="font-sans">,</span>{' '}
        <span className="text-gradient">both hospital and patient lose</span>
        <span className="font-sans">.</span>
      </>
    ),
    render: () => (
      <div className="mt-7 grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl bg-teal-banner p-7 text-white shadow-soft">
          <div className="text-xs font-semibold uppercase tracking-widest text-teal-200">Impact on the Hospital</div>
          <div className="mt-3 text-5xl font-bold tracking-tight tabular-nums">4–6 Hours</div>
          <div className="mt-1.5 text-base font-medium text-teal-100">Average discharge bed stall per TPA query</div>
          <ul className="mt-6 space-y-3 text-sm text-teal-50/95">
            <li className="flex items-start gap-2.5">
              <Icon name="check" className="mt-0.5 size-4 shrink-0 text-teal-200" strokeWidth={3} />
              <span>Occupied bed blocks the next paying casualty or surgical admission</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="check" className="mt-0.5 size-4 shrink-0 text-teal-200" strokeWidth={3} />
              <span>Working capital sits locked in insurer receivables for 45–90 days</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="check" className="mt-0.5 size-4 shrink-0 text-teal-200" strokeWidth={3} />
              <span>Billing &amp; nursing teams burn hours scanning old case papers</span>
            </li>
          </ul>
        </div>

        <div className="rounded-3xl bg-white p-7 shadow-card ring-1 ring-teal-100">
          <div className="text-xs font-semibold uppercase tracking-widest text-alert">Impact on the Patient &amp; Family</div>
          <div className="mt-3 text-5xl font-bold tracking-tight text-teal-950 tabular-nums">₹0 Fee</div>
          <div className="mt-1.5 text-base font-medium text-muted">Patients pay nothing — yet suffer the discharge delay</div>
          <ul className="mt-6 space-y-3 text-sm text-teal-950">
            <li className="flex items-start gap-2.5">
              <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={3} />
              <span>Wait 5+ hours in the lobby on discharge day after full recovery</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={3} />
              <span>Hit with surprise out-of-pocket deductions on “cashless” policies</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={3} />
              <span>Frustrated families blame the hospital billing counter</span>
            </li>
          </ul>
        </div>
      </div>
    ),
  },
  {
    n: '05',
    kicker: 'The Fix · Catch Gaps Before Clicking Submit',
    dark: true,
    headline: (
      <>
        80% of insurer rejections are predictable<span className="font-sans">.</span>{' '}
        <span className="text-teal-100">Hospitals just audit 6 hours too late</span>
        <span className="font-sans">.</span>
      </>
    ),
    render: () => (
      <div className="mt-7 space-y-5">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-3xl bg-white/10 p-6 ring-1 ring-white/20">
            <div className="text-xs font-semibold uppercase tracking-widest text-teal-200">Status Quo (Broken)</div>
            <p className="mt-2 text-lg font-semibold text-white">
              2-line slip → Clerk guesses → Portal submit → 6h query
            </p>
            <p className="mt-2 text-sm leading-relaxed text-teal-50/85">
              Missing clinical proofs are discovered by the TPA only <em>after</em> the doctor has left the ward.
            </p>
          </div>
          <div className="rounded-3xl bg-white/10 p-6 ring-1 ring-white/20">
            <div className="text-xs font-semibold uppercase tracking-widest text-teal-200">With ClinicaVoice Copilot</div>
            <p className="mt-2 text-lg font-semibold text-white">
              20s Voice / Slip OCR → Pre-Auth Audit → 1-Tap Mobile Sign-Off
            </p>
            <p className="mt-2 text-sm leading-relaxed text-teal-50/85">
              Catches missing vitals, NS1/CBC/MRI proofs &amp; room caps before submission — with Zespan guardrails &amp; A4 PDF / FHIR R4 export.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-white p-6 text-teal-950 shadow-soft lg:flex-nowrap">
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-widest text-teal-700">Live Product Walkthrough</div>
            <div className="mt-1 font-display text-2xl">
              Watch Ramesh Shetty’s ₹26,500 cashless claim go 45% → 95% Ready live
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            <LinkButton href="/#/app">
              <Icon name="mic" className="size-4" /> Open Live Workspace <Icon name="arrow" className="size-4" />
            </LinkButton>
            <LinkButton href="/rulebooks" variant="outline">
              Rulebooks
            </LinkButton>
          </div>
        </div>
      </div>
    ),
  },
]

export default function PresentPage() {
  const [idx, setIdx] = useState(0)

  const prev = useCallback(() => setIdx((i) => Math.max(0, i - 1)), [])
  const next = useCallback(() => setIdx((i) => Math.min(SLIDES.length - 1, i + 1)), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        prev()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, prev])

  const slide = SLIDES[idx]
  const isDark = Boolean(slide.dark)

  return (
    <div
      className={cx(
        'relative flex min-h-screen flex-col overflow-hidden transition-colors duration-300',
        isDark ? 'bg-teal-banner text-white' : 'bg-[#f5fbfb] text-teal-950',
      )}
    >
      {isDark && <Rings className="pointer-events-none fixed -right-40 -top-40 size-[720px] opacity-55" />}

      {/* Clean Top Bar: Brand + Slide Selector + Demo CTA */}
      <header className="relative z-10 flex items-center justify-between px-6 py-4 lg:px-12">
        <Logo light={isDark} />
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            {SLIDES.map((s, i) => (
              <button
                key={s.n}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setIdx(i)}
                className={cx(
                  'h-8 rounded-full px-3 text-xs font-semibold transition outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/50',
                  i === idx
                    ? isDark
                      ? 'bg-white text-teal-900'
                      : 'bg-teal-700 text-white'
                    : isDark
                    ? 'bg-white/15 text-white hover:bg-white/25'
                    : 'bg-white text-muted ring-1 ring-teal-100 hover:text-teal-950',
                )}
              >
                {s.n}
              </button>
            ))}
          </div>
          <a
            href="/#/app"
            className={cx(
              'rounded-full px-4 py-1.5 text-xs font-semibold transition outline-none focus:outline-none',
              isDark ? 'bg-white text-teal-900 hover:bg-teal-50' : 'bg-teal-700 text-white hover:bg-teal-800',
            )}
          >
            Open Demo
          </a>
        </div>
      </header>

      {/* Main Slide Canvas */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 pb-10 pt-2 lg:px-12">
        <div className="flex items-center gap-3">
          <span
            className={cx(
              'rounded-full px-3 py-1 text-xs font-bold tracking-wider',
              isDark ? 'bg-white/15 text-teal-100' : 'bg-teal-100/80 text-teal-800',
            )}
          >
            SLIDE {slide.n} / 05
          </span>
          <span className={cx('text-xs font-semibold uppercase tracking-[0.18em]', isDark ? 'text-teal-100' : 'text-teal-700')}>
            {slide.kicker}
          </span>
        </div>

        <h1
          className="mt-3 max-w-5xl font-display leading-[1.03] tracking-tight"
          style={{ fontSize: 'clamp(30px, 3.8vw, 50px)' }}
        >
          {slide.headline}
        </h1>

        {slide.render()}
      </main>
    </div>
  )
}
