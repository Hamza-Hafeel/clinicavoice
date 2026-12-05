import { useEffect, useState, type ReactNode } from 'react'
import { ClaimScene, KioskScene, ScribeScene } from '../components/scenes'
import { Button, Icon, Kicker, LinkButton, Logo, Pill, PlusMark, ReadinessRing, Rings, Seal, Swoosh, WaveBars, cx } from '../components/ui'
import { encounter, initialResolved, inr, proofs, readinessOf, type ProofId } from '../data/demo'
import { useReveal } from '../lib/hooks'

const nav = [
  { href: '#how', label: 'How it works' },
  { href: '#claim-check', label: 'Claim check' },
  { href: '#safety', label: 'Safety' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
]

function Header() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const solid = scrolled || open
  return (
    <header className={cx('fixed inset-x-0 top-0 z-50 transition-all duration-300', solid ? 'bg-white/90 shadow-[0_1px_0_rgba(6,79,86,.08)] backdrop-blur-xl' : 'bg-transparent')}>
      <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 lg:px-8">
        <Logo light={!solid} />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {nav.map((n) => (
            <a key={n.href} href={n.href} className={cx('rounded-full px-4 py-2 text-[15px] font-medium transition', solid ? 'text-muted hover:bg-teal-50 hover:text-teal-900' : 'text-white/85 hover:bg-white/10 hover:text-white')}>
              {n.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <a
            href="/#/login"
            className={cx(
              'hidden sm:inline-flex h-9 sm:h-10 items-center rounded-full px-3.5 text-xs sm:text-sm font-semibold transition',
              solid ? 'text-teal-900 hover:bg-teal-50' : 'text-white/90 hover:bg-white/15',
            )}
          >
            Sign in
          </a>
          <LinkButton href="#/app" variant={solid ? 'primary' : 'white'} size="sm" className="h-9 sm:h-10 px-3.5 sm:px-5 text-xs sm:text-sm whitespace-nowrap shrink-0">
            Open workspace <Icon name="arrow" className="size-3.5 sm:size-4" />
          </LinkButton>
          <button onClick={() => setOpen((o) => !o)} className={cx('grid size-10 place-items-center rounded-full lg:hidden', solid ? 'text-teal-900 hover:bg-teal-50' : 'text-white hover:bg-white/10')} aria-label="Toggle menu" aria-expanded={open}>
            <Icon name={open ? 'x' : 'menu'} />
          </button>
        </div>
      </div>
      {open && (
        <nav className="grid gap-1 border-t border-teal-100 bg-white px-5 py-3 lg:hidden">
          {nav.map((n) => (
            <a key={n.href} href={n.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 font-medium text-teal-900 hover:bg-teal-50">
              {n.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  )
}

/* ---------------------------------- Hero ---------------------------------- */

function SlideSpeak({ active }: { active: boolean }) {
  return (
    <div className="absolute inset-0 bg-teal-banner">
      <Rings className="absolute -left-56 top-1/2 size-[820px] -translate-y-1/2 animate-spin-slow" />
      <Rings className="absolute -right-32 -top-40 size-[560px] opacity-70" />
      <div className="relative mx-auto grid h-full max-w-7xl items-center gap-4 px-5 pt-10 lg:grid-cols-[1.08fr_0.92fr] lg:px-8">
        <div className="max-w-2xl text-white">
          <div className="animate-rise" style={{ animationDelay: '.1s' }}>
            <Pill tone="white" className="backdrop-blur">
              <span className="size-1.5 rounded-full bg-teal-200" /> Voice AI for Indian Hospital TPA &amp; Cashless Desks
            </Pill>
          </div>
          <h1 className="mt-5 font-display leading-[0.94] tracking-tight" style={{ fontSize: 'clamp(44px, 5.4vw, 76px)' }}>
            <span className="relative block animate-rise" style={{ animationDelay: '.2s' }}>
              Voice AI for Hospital
            </span>
            <span className="block animate-rise text-teal-100" style={{ animationDelay: '.32s' }}>
              TPA &amp; Cashless Desks
            </span>
          </h1>
          <div className="mt-5 animate-rise" style={{ animationDelay: '.42s' }}>
            <span className="inline-block rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-teal-900">20-sec dictation · ABDM SOAP · Cashless Pre-Auth</span>
          </div>
          <p className="mt-5 max-w-lg animate-rise text-lg leading-relaxed text-teal-50/90" style={{ animationDelay: '.5s' }}>
            Duty doctors or TPA coordinators dictate for 20 seconds. ClinicaVoice builds the ABDM-ready pre-auth packet and stops cashless claims from being deducted.
          </p>
          <div className="mt-8 flex animate-rise flex-wrap gap-3" style={{ animationDelay: '.6s' }}>
            <LinkButton href="#/app" variant="white" size="lg">
              <Icon name="mic" /> Open TPA workspace
            </LinkButton>
            <LinkButton href="#how" variant="glass" size="lg">
              How it works
            </LinkButton>
          </div>
        </div>
        <div className={cx('relative hidden h-[520px] lg:block', active && 'animate-rise')} style={{ animationDelay: '.3s' }}>
          <KioskScene />
        </div>
      </div>
    </div>
  )
}

function PacketBox() {
  return (
    <div className="relative animate-float-slow [perspective:1200px]">
      <div className="relative [transform:rotateY(-16deg)_rotateX(4deg)] [transform-style:preserve-3d]">
        {/* side face */}
        <div className="absolute left-full top-0 h-full w-14 origin-left rounded-r-[6px] bg-gradient-to-b from-teal-600 to-teal-900 [transform:rotateY(90deg)]" />
        <div className="relative w-[min(78vw,420px)] overflow-hidden rounded-[10px] bg-white shadow-[0_40px_60px_-20px_rgba(4,54,59,.7)]">
          <div className="absolute inset-y-0 left-0 w-9 bg-gradient-to-b from-teal-500 to-teal-800" />
          <div className="absolute inset-y-0 left-9 w-1.5 bg-teal-200" />
          <div className="py-6 pl-16 pr-6">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-teal-800">
              <PlusMark className="size-4" /> clinicavoice
            </div>
            <div className="mt-2 font-display text-[54px] leading-none tracking-tight text-teal-800">preauth</div>
            <div className="mt-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">Cashless pre-auth & DPDP audit packet</div>
            <div className="mt-1 text-[11px] text-muted">
              {encounter.id} · {encounter.insurer} Cashless Pre-Auth · FHIR R4 bundle
            </div>
            <div className="mt-6 flex items-end justify-between">
              <div className="space-y-1.5">
                {['Vitals', 'NS1 lab', 'Consent'].map((t) => (
                  <div key={t} className="flex items-center gap-1.5 text-xs font-medium text-teal-900">
                    <span className="grid size-4 place-items-center rounded-full bg-ok text-white">
                      <Icon name="check" className="size-2.5" strokeWidth={3.5} />
                    </span>
                    {t}
                  </div>
                ))}
              </div>
              <div className="rounded-xl bg-teal-700 px-3 py-2 text-center text-white">
                <div className="text-2xl font-bold leading-none">95%</div>
                <div className="text-[9px] font-semibold uppercase tracking-wider">ready</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function SlideClaims({ active }: { active: boolean }) {
  return (
    <div className="absolute inset-0 bg-teal-banner">
      <Rings className="absolute -right-40 -top-40 size-[700px] animate-spin-slow" />
      <svg viewBox="0 0 1440 820" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <path d="M-40 820C120 560 420 470 760 560s560 40 720-120v380Z" fill="#fff" fillOpacity=".1" />
        <path d="M-40 820C160 620 440 560 760 640s520 20 720-90v270Z" fill="#fff" />
      </svg>
      <div className="relative mx-auto grid h-full max-w-7xl items-center gap-8 px-5 pt-20 pb-28 lg:grid-cols-2 lg:px-8 lg:pb-24">
        <div className={cx('order-2 flex justify-center pb-6 lg:order-1 lg:pb-0 lg:pt-16', active && 'animate-rise')}>
          <PacketBox />
        </div>
        <div className="order-1 text-white lg:order-2 pb-4 lg:pb-8">
          <div className={active ? 'animate-rise' : ''} style={{ animationDelay: '.1s' }}>
            <Kicker light>Cashless pre-auth readiness</Kicker>
          </div>
          <h2 className={cx('mt-5 font-display leading-[0.92] tracking-tight', active && 'animate-rise')} style={{ fontSize: 'clamp(52px, 7.4vw, 104px)', animationDelay: '.2s' }}>
            Claims Clear<span className="font-sans font-bold">.</span>
            <br />
            Cash Flows<span className="font-sans font-bold">.</span>
          </h2>
          <p className={cx('mt-6 max-w-md text-lg leading-relaxed text-teal-50/90', active && 'animate-rise')} style={{ animationDelay: '.32s' }}>
            Every note is checked against Star Health, HDFC ERGO and New India Assurance checklists. Missing vitals or lab proofs are caught before submission, not weeks later.
          </p>
          <div className={cx('mt-8', active && 'animate-rise')} style={{ animationDelay: '.42s' }}>
            <LinkButton href="#claim-check" variant="white" size="lg">
              Try the claim check <Icon name="arrow" className="size-4" />
            </LinkButton>
          </div>
        </div>
      </div>
    </div>
  )
}

function SlidePrecision({ active }: { active: boolean }) {
  return (
    <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_55%,#27a8b0,#0e8790_45%,#0a6c74)]">
      <Rings className="absolute left-1/2 top-1/2 size-[900px] -translate-x-1/2 -translate-y-1/2 animate-spin-slow" />
      <img
        src="/images/capsule.webp"
        alt=""
        className={cx('absolute left-1/2 top-[56%] w-[min(92vw,640px)] -translate-x-1/2 -translate-y-1/2', active && 'animate-kenburns')}
        style={{ maskImage: 'radial-gradient(closest-side, #000 62%, transparent)', WebkitMaskImage: 'radial-gradient(closest-side, #000 62%, transparent)' }}
      />
      <div className="relative mx-auto h-full max-w-7xl px-5 pt-28 lg:px-8">
        <div className={cx('max-w-md text-white', active && 'animate-rise')}>
          <Kicker light>Assistive, never autonomous</Kicker>
          <h2 className="mt-4 font-display leading-[0.95] tracking-tight" style={{ fontSize: 'clamp(46px, 6vw, 84px)' }}>
            Clinical Precision
          </h2>
        </div>
        <div className={cx('glass absolute bottom-36 left-5 hidden max-w-[300px] rounded-[22px] p-5 text-white md:block lg:left-8', active && 'animate-rise')} style={{ animationDelay: '.25s' }}>
          <div className="flex items-start gap-4">
            <div>
              <div className="font-display text-2xl">Ambient Scribe</div>
              <p className="mt-2 text-sm leading-relaxed text-teal-50/90">Messy speech becomes a structured SOAP note with ICD-10-CM codes. Unstated vitals are flagged, never invented.</p>
            </div>
            <Seal value="20s" label="dictation" className="size-[72px]" />
          </div>
        </div>
        <div className={cx('glass absolute right-5 top-1/3 hidden max-w-[300px] rounded-[22px] p-5 text-white md:block lg:right-8', active && 'animate-rise')} style={{ animationDelay: '.4s' }}>
          <div className="flex items-start gap-4">
            <Seal value="95%" label="TPA ready" className="size-[72px]" />
            <div>
              <div className="font-display text-2xl">Doctor Locked</div>
              <p className="mt-2 text-sm leading-relaxed text-teal-50/90">No prescription or note is final until the attending physician approves and signs off.</p>
            </div>
          </div>
        </div>
        <div className="absolute bottom-36 right-8 hidden animate-float lg:block">
          <Seal value="4" label="languages" tone="white" className="size-24" />
        </div>
      </div>
    </div>
  )
}

const slides = [SlideSpeak, SlideClaims, SlidePrecision]
const SLIDE_MS = 7000

function Hero() {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused) return
    const t = setTimeout(() => setI((x) => (x + 1) % slides.length), SLIDE_MS)
    return () => clearTimeout(t)
  }, [i, paused])
  const go = (d: number) => setI((x) => (x + d + slides.length) % slides.length)

  return (
    <section
      className="relative h-[100svh] max-h-[860px] min-h-[680px] overflow-hidden bg-teal-900"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="ClinicaVoice highlights"
    >
      {slides.map((Slide, idx) => (
        <div key={idx} className={cx('absolute inset-0 transition-opacity duration-1000', idx === i ? 'z-10 opacity-100' : 'z-0 opacity-0')} aria-hidden={idx !== i}>
          <Slide key={idx === i ? `on-${i}` : 'off'} active={idx === i} />
        </div>
      ))}

      <button onClick={() => go(-1)} className="glass absolute left-4 top-1/2 z-20 hidden size-12 -translate-y-1/2 place-items-center rounded-full text-white transition hover:bg-white/25 md:grid" aria-label="Previous slide">
        <Icon name="left" />
      </button>
      <button onClick={() => go(1)} className="glass absolute right-4 top-1/2 z-20 hidden size-12 -translate-y-1/2 place-items-center rounded-full text-white transition hover:bg-white/25 md:grid" aria-label="Next slide">
        <Icon name="right" />
      </button>

      <div className="absolute inset-x-0 bottom-[88px] z-20 flex justify-center gap-2.5">
        {slides.map((_, idx) => (
          <button key={idx} onClick={() => setI(idx)} className={cx('relative h-2.5 overflow-hidden rounded-full transition-all duration-500', idx === i ? 'w-12 bg-white/35' : 'w-2.5 bg-white/50 hover:bg-white/80')} aria-label={`Go to slide ${idx + 1}`} aria-current={idx === i}>
            {idx === i && <span key={`${i}-${paused}`} className="absolute inset-y-0 left-0 bg-white" style={{ width: paused ? '100%' : undefined, animation: paused ? undefined : `progressbar ${SLIDE_MS}ms linear forwards` }} />}
          </button>
        ))}
      </div>
      <style>{'@keyframes progressbar{from{width:0}to{width:100%}}'}</style>
    </section>
  )
}

/* -------------------------------- Sections -------------------------------- */

function Stats() {
  const stats = [
    { v: '10–18%', l: 'of insured revenue lost to TPA deductions today' },
    { v: '20 sec', l: 'of RMO or TPA dictation per IPD admission' },
    { v: '45→95%', l: 'claim readiness once missing proofs are added' },
    { v: '4', l: 'languages: English, Hindi, Kannada, Malayalam' },
  ]
  return (
    <div className="relative z-20 mx-auto -mt-14 max-w-6xl px-5">
      <div className="reveal grid grid-cols-2 divide-teal-100 overflow-hidden rounded-[28px] bg-white shadow-card lg:grid-cols-4 lg:divide-x">
        {stats.map((s) => (
          <div key={s.v} className="p-6 lg:p-8">
            <div className="text-gradient text-4xl font-bold tracking-tight lg:text-[44px]">{s.v}</div>
            <div className="mt-2 text-sm leading-snug text-muted">{s.l}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Heading({ kicker, children, sub, center, light }: { kicker: string; children: ReactNode; sub?: string; center?: boolean; light?: boolean }) {
  return (
    <div className={cx('reveal max-w-2xl', center && 'mx-auto text-center')}>
      <Kicker light={light}>{kicker}</Kicker>
      <h2 className={cx('mt-4 font-display text-[44px] leading-[1] tracking-tight sm:text-[58px]', light ? 'text-white' : 'text-teal-950')}>{children}</h2>
      {sub && <p className={cx('mt-5 text-lg leading-relaxed', light ? 'text-teal-50/85' : 'text-muted')}>{sub}</p>}
    </div>
  )
}

function Problem() {
  return (
    <section className="bg-plus-pattern px-5 py-28 lg:px-8">
      <div className="mx-auto grid max-w-6xl gap-14 lg:grid-cols-[1fr_1.2fr] lg:items-center">
        <Heading kicker="The problem" sub="Nursing homes and hospitals lose revenue and discharge hours to the same two TPA bottlenecks every single day.">
          Two small gaps<span className="font-sans">.</span> <span className="text-gradient">One big leak</span>
          <span className="font-sans">.</span>
        </Heading>
        <div className="grid gap-5">
          {[
            {
              icon: 'doc',
              title: 'Doctors hate 6-page TPA forms',
              body: 'Busy duty doctors write 2-line admission slips, leaving TPA clerks to chase them for missing clinical justifications while discharges stall for hours.',
              tag: 'Discharges stalled',
            },
            {
              icon: 'card',
              title: 'One missing proof, one deducted claim',
              body: 'TPAs reject or deduct cashless claims weeks later when baseline vitals, an NS1 lab report or physiotherapy history is missing.',
              tag: '10–18% revenue lost',
            },
          ].map((p, i) => (
            <div key={p.title} className="reveal flex gap-5 rounded-[26px] bg-white p-6 shadow-card ring-1 ring-teal-100" style={{ transitionDelay: `${i * 120}ms` }}>
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-teal-500 to-teal-800 text-white shadow-glow">
                <Icon name={p.icon} className="size-6" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-2xl text-teal-950">{p.title}</h3>
                  <Pill tone="alert">{p.tag}</Pill>
                </div>
                <p className="mt-2 leading-relaxed text-muted">{p.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function HowItWorks() {
  const steps = [
    {
      n: '01',
      where: 'Admission / Ward · Doctor or TPA Desk',
      title: '20-second voice dictation',
      body: 'Duty doctor or TPA coordinator speaks case summary, vitals, and insurer name in English, Hindi, Kannada, or Malayalam.',
      points: ['English, Hindi, Kannada & Malayalam', 'Ward & casualty background noise filtered', 'Phone & Aadhaar numbers redacted'],
      scene: <KioskScene />,
    },
    {
      n: '02',
      where: 'AI Structuring · AWS Bedrock',
      title: 'ABDM / FHIR R4 & ICD-10-CM',
      body: 'Transcript converts into a structured clinical note; unstated vitals or labs are flagged MISSING, never guessed.',
      points: ['Live Hey Koala voice or browser mic', 'ICD-10-CM & NHCX-aligned JSON', 'Prescriptions locked until doctor sign-off'],
      scene: <ScribeScene />,
    },
    {
      n: '03',
      where: 'Billing · TPA Desk',
      title: 'Claim checked before submission',
      body: 'Audited against Star Health, HDFC ERGO, and New India checklists with rupee value at risk; add missing proof by voice/macro and export.',
      points: ['Readiness score & room-rent cap alert', 'Printable A4 Pre-Auth & DPDP PDF packet', 'ABDM / NHCX FHIR R4 bundle export'],
      scene: <ClaimScene />,
    },
  ]
  return (
    <section id="how" className="px-5 pb-28 lg:px-8">
      <Heading center kicker="How it works" sub="From the hospital admission desk to insurer pre-auth approval, built for RMOs and TPA coordinators.">
        Three steps<span className="font-sans">,</span> <span className="text-gradient">one cashless workflow</span>
      </Heading>
      <div className="mx-auto mt-16 max-w-7xl space-y-8">
        {steps.map((s, i) => {
          const flip = i % 2 === 1
          return (
            <article key={s.n} className="reveal relative grid overflow-hidden rounded-[36px] bg-teal-banner text-white shadow-soft lg:min-h-[480px] lg:grid-cols-2">
              <Rings className={cx('absolute -top-32 size-[520px] opacity-60', flip ? '-right-32' : '-left-32')} />
              <div className={cx('relative flex flex-col justify-center p-8 sm:p-12 lg:p-14', flip && 'lg:order-2')}>
                <div className="flex items-center gap-4">
                  <span className="text-6xl font-bold leading-none text-transparent [-webkit-text-stroke:1.5px_rgba(255,255,255,.6)]">{s.n}</span>
                  <Kicker light>{s.where}</Kicker>
                </div>
                <h3 className="mt-6 font-display text-[40px] leading-[1] tracking-tight sm:text-[52px]">{s.title}</h3>
                <p className="mt-5 max-w-md text-[17px] leading-relaxed text-teal-50/90">{s.body}</p>
                <ul className="mt-7 space-y-2.5">
                  {s.points.map((p) => (
                    <li key={p} className="flex items-center gap-3">
                      <span className="grid size-6 place-items-center rounded-full bg-white text-teal-700">
                        <Icon name="check" className="size-3.5" strokeWidth={3} />
                      </span>
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={cx('relative min-h-[380px] overflow-hidden', flip && 'lg:order-1')}>
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(255,255,255,.3),transparent_62%)]" />
                <Rings className="absolute left-1/2 top-1/2 size-[620px] -translate-x-1/2 -translate-y-1/2 animate-spin-slow" />
                <div className="absolute inset-0">{s.scene}</div>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

function Languages() {
  const words = ['English', 'Hindi', 'Kannada', 'Malayalam', '20-sec dictation', 'Zero 6-page TPA forms']
  return (
    <div className="overflow-hidden border-y border-teal-100 bg-teal-50 py-7">
      <div className="flex w-max animate-marquee items-center gap-10 whitespace-nowrap">
        {words.map((w, i) => (
          <span key={i} className="flex items-center gap-10 font-display text-4xl text-teal-800 sm:text-5xl">
            {w}
            <PlusMark className="size-8" />
          </span>
        ))}
      </div>
    </div>
  )
}

function ClaimCheck() {
  const [resolved, setResolved] = useState<Set<ProofId>>(() => new Set(initialResolved))
  const [signed, setSigned] = useState(false)
  const readiness = readinessOf(resolved) + (signed ? 5 : 0)
  const missing = proofs.filter((p) => !resolved.has(p.id))
  const resolve = (id: ProofId) => setResolved((s) => new Set(s).add(id))
  const reset = () => {
    setResolved(new Set(initialResolved))
    setSigned(false)
  }
  return (
    <section id="claim-check" className="bg-plus-pattern px-5 py-28 lg:px-8">
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
        <div>
          <Heading kicker="Try it live" sub="A real IPD admission scenario. The note is missing two proofs Star Health needs. Add them and watch the claim become ready.">
            From risky to <span className="text-gradient">ready</span>
          </Heading>
          <div className="reveal mt-8 flex items-center gap-4 rounded-[22px] bg-white p-5 shadow-card ring-1 ring-teal-100">
            <span className="grid size-12 place-items-center rounded-full bg-gradient-to-br from-teal-300 to-teal-700 text-lg font-semibold text-white">RS</span>
            <div className="flex-1">
              <div className="font-semibold text-teal-950">
                {encounter.patient}, {encounter.age}
                {encounter.sex}
              </div>
              <div className="text-sm text-muted">
                {encounter.id} · {encounter.insurer} Cashless Pre-Auth · suspected dengue
              </div>
            </div>
            <button onClick={reset} className="grid size-10 place-items-center rounded-full text-muted hover:bg-teal-50 hover:text-teal-900" aria-label="Reset example">
              <Icon name="refresh" className="size-4" />
            </button>
          </div>
        </div>

        <div className="reveal overflow-hidden rounded-[32px] bg-white shadow-card ring-1 ring-teal-100">
          <div className="grid sm:grid-cols-[240px_1fr]">
            <div className="flex flex-col items-center justify-center gap-5 bg-teal-banner p-8 text-white">
              <ReadinessRing value={readiness} size={170} light label={readiness >= 95 ? 'Ready for TPA' : 'Readiness'} />
              <div className="text-center">
                <div className="text-xs font-semibold uppercase tracking-wider text-teal-100">{missing.length ? 'Value at risk' : 'Protected'}</div>
                <div className="mt-1 text-3xl font-bold">{inr(encounter.bill)}</div>
                <div className="mt-1 text-xs text-teal-100">Denial risk {100 - readiness}%</div>
              </div>
            </div>
            <div className="p-6 sm:p-7">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">{encounter.insurer} checklist</div>
              <ul className="mt-4 space-y-2">
                {proofs.map((p) => {
                  const ok = resolved.has(p.id)
                  return (
                    <li key={p.id} className={cx('flex items-center gap-3 rounded-2xl px-3.5 py-3 transition-all duration-500', ok ? 'bg-teal-50/60' : 'bg-alert-soft')}>
                      <span className={cx('grid size-7 shrink-0 place-items-center rounded-full text-white transition-colors', ok ? 'bg-ok' : 'bg-alert')}>
                        <Icon name={ok ? 'check' : 'x'} className="size-3.5" strokeWidth={3} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[15px] font-semibold text-teal-950">{p.label}</div>
                        <div className="truncate text-[13px] text-muted">{ok && p.fix ? p.fix : p.detail}</div>
                      </div>
                      {!ok && (
                        <Button size="sm" variant="outline" onClick={() => resolve(p.id)}>
                          Add
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {missing.length ? (
                  <Button onClick={() => missing.forEach((p) => resolve(p.id))}>
                    <Icon name="spark" className="size-4" /> Apply quick macro
                  </Button>
                ) : (
                  <Button onClick={() => setSigned(true)} disabled={signed}>
                    <Icon name={signed ? 'lock' : 'check'} className="size-4" /> {signed ? 'Signed & locked' : 'Approve & sign off'}
                  </Button>
                )}
                {signed && <Pill tone="ok">Pre-auth packet & FHIR R4 ready</Pill>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function Safety() {
  const left = [
    { icon: 'shield', t: 'DPDP Act 2023', d: 'Explicit verbal consent captured and timestamped first.' },
    { icon: 'eye', t: 'PII redaction', d: 'Phone & Aadhaar-like numbers masked before inference.' },
    { icon: 'lock', t: 'Doctor sign-off', d: 'Zero autonomous prescriptions. The physician locks the note.' },
  ]
  const right = [
    { icon: 'doc', t: 'No invented vitals', d: 'Unstated vitals or tests are flagged, never inferred.' },
    { icon: 'globe', t: 'ABDM & FHIR R4', d: 'NRCES-aligned bundle export with ICD-10-CM codes.' },
    { icon: 'server', t: 'Hardened server', d: 'No hardcoded keys. Secret-checked webhooks, restricted CORS.' },
  ]
  const Item = ({ it, align }: { it: (typeof left)[number]; align: 'left' | 'right' }) => (
    <div className={cx('reveal glass flex gap-4 rounded-[22px] p-5', align === 'left' && 'lg:flex-row-reverse lg:text-right')}>
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white text-teal-700">
        <Icon name={it.icon} className="size-6" />
      </span>
      <div>
        <div className="font-display text-xl">{it.t}</div>
        <p className="mt-1 text-sm leading-relaxed text-teal-50/85">{it.d}</p>
      </div>
    </div>
  )
  return (
    <section id="safety" className="relative overflow-hidden bg-[radial-gradient(circle_at_50%_60%,#1a9aa2,#0a6c74_50%,#04363b)] px-5 py-28 text-white lg:px-8">
      <Rings className="absolute left-1/2 top-[58%] size-[1000px] -translate-x-1/2 -translate-y-1/2 animate-spin-slow" />
      <div className="relative mx-auto max-w-7xl">
        <Heading center light kicker="Clinical safety" sub="Every patient interaction, clinical summary and insurer submission passes the same safety checks.">
          Safety in every dose
        </Heading>
        <div className="mt-16 grid items-center gap-6 lg:grid-cols-[1fr_1.1fr_1fr]">
          <div className="space-y-5">
            {left.map((it) => (
              <Item key={it.t} it={it} align="left" />
            ))}
          </div>
          <div className="relative mx-auto my-4 aspect-square w-full max-w-[440px]">
            <img
              src="/images/capsule.webp"
              alt=""
              loading="lazy"
              className="h-full w-full animate-float-slow object-contain"
              style={{ maskImage: 'radial-gradient(closest-side, #000 58%, transparent)', WebkitMaskImage: 'radial-gradient(closest-side, #000 58%, transparent)' }}
            />
            <Seal value="0" label="Rx without sign-off" tone="white" className="absolute bottom-6 left-2 size-24 animate-float" />
            <Seal value="100%" label="Consent logged" className="absolute right-2 top-6 size-24 animate-float" />
          </div>
          <div className="space-y-5">
            {right.map((it) => (
              <Item key={it.t} it={it} align="right" />
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function Pricing() {
  const plans = [
    {
      slug: 'starter',
      name: 'Nursing Home Starter',
      price: '₹4,999',
      unit: 'per hospital / month',
      desc: 'Up to 30 beds · built for cashless nursing homes',
      features: [
        '20-sec voice-to-pre-auth dictation',
        'ICD-10-CM coding & SOAP notes',
        'Star Health, HDFC ERGO & New India checklists',
        'DPDP consent & physician sign-off log',
      ],
    },
    {
      slug: 'pro',
      name: 'Hospital TPA Pro',
      price: '₹9,999',
      unit: 'per hospital / month',
      desc: '30–200 beds · full RMO & cashless TPA suite',
      features: [
        'Unlimited RMOs & TPA coordinators',
        'Custom hospital query rulebooks',
        'ABDM / NHCX FHIR R4 packet & A4 PDF export',
        'Room-rent cap alerts',
      ],
      featured: true,
    },
  ]
  return (
    <section id="pricing" className="px-5 py-28 lg:px-8">
      <Heading center kicker="Pricing" sub="Saving even one ₹26,500 claim pays for months of ClinicaVoice. Patients pay ₹0.">
        Simple<span className="font-sans">,</span> hospital-ready plans
      </Heading>
      <div className="mx-auto mt-14 grid max-w-4xl gap-6 md:grid-cols-2">
        {plans.map((p) => (
          <div key={p.name} className={cx('reveal relative overflow-hidden rounded-[32px] p-9', p.featured ? 'bg-teal-banner text-white shadow-soft' : 'bg-white shadow-card ring-1 ring-teal-100')}>
            {p.featured && <Rings className="absolute -right-24 -top-24 size-[360px]" />}
            <div className="relative">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-[26px]">{p.name}</h3>
                {p.featured && <Pill className="bg-white text-teal-800 ring-white">Most popular</Pill>}
              </div>
              <p className={cx('mt-1', p.featured ? 'text-teal-50/85' : 'text-muted')}>{p.desc}</p>
              <div className="mt-7 flex items-baseline gap-2">
                <span className="text-5xl font-bold tracking-tight">{p.price}</span>
                <span className={p.featured ? 'text-teal-50/85' : 'text-muted'}>{p.unit}</span>
              </div>
              <ul className="mt-8 space-y-3">
                {p.features.map((f) => (
                  <li key={f} className="flex items-center gap-3">
                    <span className={cx('grid size-6 place-items-center rounded-full', p.featured ? 'bg-white text-teal-700' : 'bg-teal-50 text-teal-700')}>
                      <Icon name="check" className="size-3.5" strokeWidth={3} />
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
              <LinkButton href={`/#/login?plan=${p.slug}`} variant={p.featured ? 'white' : 'primary'} className="mt-9 w-full">
                Start with {p.name}
              </LinkButton>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function Faq() {
  const faqs = [
    { q: 'Does ClinicaVoice prescribe or diagnose on its own?', a: 'No. It is strictly assistive. It structures the admission SOAP note and maps ICD-10-CM codes, while prescriptions and the pre-auth packet lock only after the attending physician approves and signs off.' },
    { q: 'Which languages can doctors & TPA staff dictate in?', a: 'English, Hindi, Kannada, and Malayalam. Duty doctors and TPA coordinators can dictate naturally across Indian languages with zero 6-page form typing.' },
    { q: 'Which insurers and TPAs does the claim check cover?', a: 'Cases are audited against pre-auth checklists for Star Health, HDFC ERGO, New India Assurance, and ICICI Lombard — verifying baseline vitals, NS1/CBC lab attachments, room-rent caps, and physiotherapy history.' },
    { q: 'Does ClinicaVoice work in busy hospital wards and billing desks?', a: 'Yes. Voice capture runs with active background-noise suppression tuned for busy hospital wards, casualty desks, and TPA counters.' },
    { q: 'How is patient data protected?', a: 'DPDP Act 2023 consent is logged first, phone and Aadhaar numbers are redacted before clinical LLM inference, all data is isolated by hospital ID in PostgreSQL, and doctor sign-off spans are tracked via Zespan.' },
  ]
  const [open, setOpen] = useState(0)
  return (
    <section id="faq" className="bg-teal-50 px-5 py-28 lg:px-8">
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <Heading kicker="FAQ" sub="Still curious? Start the walkthrough. It takes under two minutes.">
          Questions<span className="font-sans">,</span> answered
        </Heading>
        <div className="space-y-3">
          {faqs.map((f, i) => {
            const isOpen = open === i
            return (
              <div key={f.q} className={cx('reveal rounded-[22px] bg-white transition-shadow', isOpen ? 'shadow-card' : 'ring-1 ring-teal-100')}>
                <button className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left" onClick={() => setOpen(isOpen ? -1 : i)} aria-expanded={isOpen}>
                  <span className="text-[17px] font-semibold text-teal-950">{f.q}</span>
                  <span className={cx('grid size-8 shrink-0 place-items-center rounded-full transition', isOpen ? 'rotate-45 bg-teal-700 text-white' : 'bg-teal-50 text-teal-700')}>
                    <Icon name="plus" className="size-4" />
                  </span>
                </button>
                <div className={cx('grid transition-all duration-300', isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
                  <div className="overflow-hidden">
                    <p className="px-6 pb-6 leading-relaxed text-muted">{f.a}</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function Cta() {
  return (
    <section className="px-5 py-20 lg:px-8">
      <div className="reveal relative mx-auto max-w-7xl overflow-hidden rounded-[40px] bg-teal-banner px-8 pb-28 pt-16 text-center text-white sm:px-16">
        <Rings className="absolute -left-40 -top-40 size-[600px] animate-spin-slow" />
        <img src="/images/capsule.webp" alt="" loading="lazy" className="absolute -right-16 -top-10 hidden w-72 animate-float-slow lg:block" style={{ maskImage: 'radial-gradient(closest-side, #000 55%, transparent)', WebkitMaskImage: 'radial-gradient(closest-side, #000 55%, transparent)' }} />
        <div className="relative">
          <h2 className="font-display leading-[0.95] tracking-tight" style={{ fontSize: 'clamp(48px, 7vw, 96px)' }}>
            Stop losing revenue
            <br />to missing TPA proof
            <PlusMark className="ml-3 inline-block size-[0.6em] -translate-y-[0.5em]" />
          </h2>
          <p className="mx-auto mt-5 max-w-lg text-lg text-teal-50/90">Run a complete IPD cashless pre-auth walkthrough — from 20-second RMO dictation to a doctor-signed FHIR R4 &amp; A4 PDF packet.</p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <LinkButton href="#/app" variant="white" size="lg">
              <Icon name="mic" /> Open TPA workspace
            </LinkButton>
            <LinkButton href="#pricing" variant="glass" size="lg">
              View hospital plans
            </LinkButton>
          </div>
        </div>
        <Swoosh />
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="bg-teal-950 px-5 py-12 text-teal-100 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6">
        <Logo light />
        <p className="text-sm">Built for Indian Nursing Homes &amp; Hospital TPA Desks · DPDP Act 2023 · ABDM / NHCX FHIR R4</p>
        <div className="flex flex-wrap items-center gap-5 text-sm">
          <a href="/privacy" className="hover:text-white underline-offset-4 hover:underline">
            Privacy Policy
          </a>
          <a href="/terms" className="hover:text-white underline-offset-4 hover:underline">
            Terms of Service
          </a>
          <span>© {new Date().getFullYear()} ClinicaVoice</span>
        </div>
      </div>
    </footer>
  )
}

export default function Home() {
  const ref = useReveal<HTMLDivElement>()
  return (
    <div ref={ref}>
      <Header />
      <main>
        <Hero />
        <Stats />
        <Problem />
        <HowItWorks />
        <Languages />
        <ClaimCheck />
        <Safety />
        <Pricing />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </div>
  )
}
