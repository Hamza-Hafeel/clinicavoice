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
      <div className="mt-6 grid gap-5 sm:grid-cols-3">
        {[
          {
            stat: '10–18%',
            label: 'Insured revenue lost',
            sub: 'Short-settled or deducted due to incomplete clinical proof at submission',
          },
          {
            stat: '₹1–2 Lakh',
            label: 'Monthly bleed / 50-bed hospital',
            sub: 'Post-discharge write-offs and rejected inpatient justifications',
          },
          {
            stat: '30+ Insurers',
            label: 'Across ~20 TPAs',
            sub: 'Different portals, changing circulars, and strict medical-necessity audits',
          },
        ].map((card) => (
          <div key={card.stat} className="rounded-3xl bg-white/10 p-6 ring-1 ring-white/20 backdrop-blur-sm">
            <div className="text-4xl font-bold tracking-tight text-white sm:text-5xl">{card.stat}</div>
            <div className="mt-2 text-sm font-semibold text-teal-100">{card.label}</div>
            <p className="mt-2 text-sm leading-relaxed text-teal-50/85">{card.sub}</p>
          </div>
        ))}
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
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-teal-100">
          <Pill tone="teal">On the Hospital Floor (RMO / Consultant)</Pill>
          <h3 className="mt-2.5 font-display text-xl text-teal-950">20 seconds between rounds &amp; casualty</h3>
          <div className="mt-3 rounded-2xl border border-dashed border-teal-200 bg-[#f7fbfb] p-4 font-mono text-xs leading-relaxed text-teal-950">
            “Ramesh Shetty, 52M. Fever x 4d, headache, ?Dengue. Admit Semi-Pvt Ward. Star Health.”
          </div>
          <ul className="mt-3.5 space-y-2 text-sm text-muted">
            <li className="flex items-start gap-2.5">
              <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={2.8} />
              <span>Senior consultants never open desktop portals during ward rounds</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={2.8} />
              <span>Duty doctors hate filling 6-page insurer pre-auth forms manually</span>
            </li>
          </ul>
        </div>

        <div className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-teal-100">
          <Pill tone="alert">At the TPA Desk (Billing Coordinator)</Pill>
          <h3 className="mt-2.5 font-display text-xl text-teal-950">25–45 minutes deciphering &amp; chasing</h3>
          <ul className="mt-3.5 space-y-2 text-xs leading-snug text-teal-950 sm:text-sm">
            {[
              'Reads rushed handwritten admission notes and scans paper indoor sheets',
              'Manually types into Star Health, Medi Assist, Vidal & MDIndia web portals',
              'Discovers baseline BP, fever onset, or NS1/CBC report is missing too late',
              'Calls the RMO 4 times on intercom while the doctor is inside OT / ICU',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5 rounded-xl bg-alert-soft px-3.5 py-2 font-medium">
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
        One missing clinical proof triggers{' '}
        <span className="text-gradient">cascading cashless deductions</span>
        <span className="font-sans">.</span>
      </>
    ),
    render: () => (
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {[
          {
            badge: 'Star Health · Acute Fever / Dengue',
            title: 'No baseline BP or NS1/CBC attached',
            body: 'Insurer rejects inpatient medical necessity or deducts supportive stay charges — ₹26,500 claim value at immediate risk.',
          },
          {
            badge: 'HDFC ERGO · Planned Surgery',
            title: 'MRI attached, physio history missing',
            body: 'Pre-auth rejected because 4–6 weeks of failed conservative physiotherapy trial was never documented alongside the scan.',
          },
          {
            badge: 'Every Policy · Room-Rent Cap Trap',
            title: 'Ward selected ₹7,500/day vs ₹5,000 cap',
            body: 'Exceeding daily room eligibility triggers proportionate deductions across surgeon fees, lab tests, and OT charges.',
          },
          {
            badge: 'Doctor-Less Clinics vs Nursing Homes',
            title: 'Zero compliance guardrails at submission',
            body: 'Rushed clerks either submit incomplete files or guess clinical justification, triggering audits, queries, and short-payments.',
          },
        ].map((item) => (
          <div key={item.title} className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-teal-100">
            <Pill tone="alert">{item.badge}</Pill>
            <h3 className="mt-2 font-display text-xl text-teal-950">{item.title}</h3>
            <p className="mt-1.5 text-sm leading-snug text-muted">{item.body}</p>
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
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="rounded-3xl bg-teal-banner p-6 text-white shadow-soft">
          <div className="text-xs font-semibold uppercase tracking-widest text-teal-200">Impact on the Hospital</div>
          <div className="mt-3 text-5xl font-bold tracking-tight">4–6 Hours</div>
          <div className="mt-1 text-base font-medium text-teal-100">Average discharge bed stall per TPA query</div>
          <ul className="mt-6 space-y-3 text-sm text-teal-50/95">
            <li className="flex items-start gap-2.5">
              <Icon name="check" className="mt-0.5 size-4 shrink-0 text-teal-200" strokeWidth={3} />
              <span>Occupied bed blocks the next paying casualty or surgical admission</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="check" className="mt-0.5 size-4 shrink-0 text-teal-200" strokeWidth={3} />
              <span>Working capital stays locked in disputed insurer receivables for 45–90 days</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="check" className="mt-0.5 size-4 shrink-0 text-teal-200" strokeWidth={3} />
              <span>Nursing &amp; billing staff burn hours re-scanning old files</span>
            </li>
          </ul>
        </div>

        <div className="rounded-3xl bg-white p-6 shadow-card ring-1 ring-teal-100">
          <div className="text-xs font-semibold uppercase tracking-widest text-alert">Impact on the Patient &amp; Family</div>
          <div className="mt-3 text-5xl font-bold tracking-tight text-teal-950">₹0 Paid</div>
          <div className="mt-1 text-base font-medium text-muted">Patients pay nothing for hospital software — yet pay the price</div>
          <ul className="mt-6 space-y-3 text-sm text-teal-950">
            <li className="flex items-start gap-2.5">
              <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={3} />
              <span>Wait 5+ hours in the lobby on discharge day after recovery</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={3} />
              <span>Hit with surprise out-of-pocket deductions despite having “cashless” insurance</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Icon name="x" className="mt-0.5 size-4 shrink-0 text-alert" strokeWidth={3} />
              <span>Blame the hospital billing desk, hurting hospital trust &amp; Google reviews</span>
            </li>
          </ul>
        </div>
      </div>
    ),
  },
  {
    n: '05',
    kicker: 'Why It Keeps Happening — And What Changes Today',
    dark: true,
    headline: (
      <>
        80% of insurer checklists are predictable<span className="font-sans">.</span>{' '}
        <span className="text-teal-100">Hospitals just check them 6 hours too late</span>
        <span className="font-sans">.</span>
      </>
    ),
    render: () => (
      <div className="mt-5 space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-3xl bg-white/10 p-5 ring-1 ring-white/20">
            <div className="text-xs font-semibold uppercase tracking-widest text-teal-200">Today’s Broken Loop</div>
            <p className="mt-1.5 text-base font-semibold text-white">
              2-line slip → Clerk guesses → Submit to portal → Wait 6 hrs → Query / Deduction
            </p>
            <p className="mt-1.5 text-sm text-teal-50/85">
              Proofs are audited by the insurer <em>after</em> the patient is already admitted and the doctor has left the floor.
            </p>
          </div>
          <div className="rounded-3xl bg-white/10 p-5 ring-1 ring-white/20">
            <div className="text-xs font-semibold uppercase tracking-widest text-teal-200">The Missing Guardrail</div>
            <p className="mt-1.5 text-base font-semibold text-white">
              Catch every missing proof <em>before</em> hitting Submit — without forcing doctors onto laptops.
            </p>
            <p className="mt-1.5 text-sm text-teal-50/85">
              20-second voice or lab-PDF OCR + deterministic IRDAI/NHA rulebooks + 1-tap mobile physician sign-off.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-white p-5 text-teal-950 shadow-soft lg:flex-nowrap">
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-widest text-teal-700">Live Product Walkthrough</div>
            <div className="mt-1 font-display text-xl sm:text-2xl">
              Let’s see how Ramesh Shetty’s ₹26,500 claim goes from 45% → 95% live
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            <LinkButton href="/#/app">
              <Icon name="mic" className="size-4" /> Launch Live Demo <Icon name="arrow" className="size-4" />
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
  const [fullscreen, setFullscreen] = useState(false)

  const prev = useCallback(() => setIdx((i) => Math.max(0, i - 1)), [])
  const next = useCallback(() => setIdx((i) => Math.min(SLIDES.length - 1, i + 1)), [])

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {})
    } else {
      document.exitFullscreen?.().catch(() => {})
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        prev()
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen()
      }
    }
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement))
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onFs)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', onFs)
    }
  }, [next, prev, toggleFullscreen])

  const slide = SLIDES[idx]
  const isDark = Boolean(slide.dark)

  return (
    <div
      className={cx(
        'relative flex min-h-screen flex-col justify-between overflow-hidden transition-colors duration-300',
        isDark ? 'bg-teal-banner text-white' : 'bg-[#f5fbfb] text-teal-950',
      )}
    >
      {isDark && <Rings className="pointer-events-none fixed -right-40 -top-40 size-[720px] opacity-55" />}

      {/* Minimal Presenter Top Bar */}
      <header className="relative z-10 flex items-center justify-between px-6 py-3.5 lg:px-12">
        <Logo light={isDark} />
        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1.5 sm:flex">
            {SLIDES.map((s, i) => (
              <button
                key={s.n}
                type="button"
                onClick={() => setIdx(i)}
                className={cx(
                  'h-8 rounded-full px-3 text-xs font-semibold transition',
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
          <button
            type="button"
            onClick={toggleFullscreen}
            className={cx(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
              isDark ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-white text-teal-900 ring-1 ring-teal-200 hover:bg-teal-50',
            )}
          >
            {fullscreen ? 'Exit Fullscreen' : 'Fullscreen (F)'}
          </button>
          <a
            href="/#/app"
            className={cx(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
              isDark ? 'bg-white text-teal-900 hover:bg-teal-50' : 'bg-teal-700 text-white hover:bg-teal-800',
            )}
          >
            Open Demo
          </a>
        </div>
      </header>

      {/* Main Slide Canvas */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-2 lg:px-12">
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
          className="mt-2.5 max-w-5xl font-display leading-[1.02] tracking-tight"
          style={{ fontSize: 'clamp(28px, 3.6vw, 48px)' }}
        >
          {slide.headline}
        </h1>

        {slide.render()}
      </main>

      {/* Bottom Slide Controls */}
      <footer className="relative z-10 flex items-center justify-between px-6 py-3.5 lg:px-12">
        <div className={cx('text-xs font-medium', isDark ? 'text-teal-100/80' : 'text-muted')}>
          Use ← / → or Spacebar to switch slides · {idx + 1} of {SLIDES.length}
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={prev}
            disabled={idx === 0}
            aria-label="Previous slide"
            className={cx(
              'inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition disabled:opacity-35',
              isDark ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-white text-teal-900 ring-1 ring-teal-200 hover:bg-teal-50',
            )}
          >
            <Icon name="left" className="size-4" /> Prev
          </button>
          <button
            type="button"
            onClick={next}
            disabled={idx === SLIDES.length - 1}
            aria-label="Next slide"
            className={cx(
              'inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-sm font-semibold transition disabled:opacity-35',
              isDark ? 'bg-white text-teal-900 hover:bg-teal-50' : 'bg-teal-700 text-white hover:bg-teal-800',
            )}
          >
            Next <Icon name="right" className="size-4" />
          </button>
        </div>
      </footer>
    </div>
  )
}
