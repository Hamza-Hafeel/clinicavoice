import type { CSSProperties, ReactNode } from 'react'
import { Icon, PlusMark, Seal, WaveBars, cx } from './ui'

/* Graphic-only scenes in the glossy pharma style. No photography. */

export function VoiceOrb({ size = 140, className }: { size?: number; className?: string }) {
  return (
    <div className={cx('relative grid shrink-0 place-items-center', className)} style={{ width: size, height: size }}>
      {[0, 1, 2].map((i) => (
        <span key={i} className="absolute inset-0 animate-pulse-ring rounded-full border-2 border-teal-300" style={{ animationDelay: `${i * 0.8}s` }} />
      ))}
      <div
        className="relative grid size-full place-items-center rounded-full"
        style={{
          background: 'radial-gradient(circle at 32% 26%, #ffffff 0%, #c9f0f2 18%, #2bb3ba 55%, #064f56 100%)',
          boxShadow: '0 24px 50px -18px rgba(4,54,59,.75), inset -8px -16px 30px rgba(4,54,59,.35), inset 6px 8px 18px rgba(255,255,255,.5)',
        }}
      >
        <span className="absolute left-[22%] top-[14%] h-[18%] w-[30%] -rotate-[30deg] rounded-full bg-white/70 blur-[3px]" />
        <WaveBars n={7} className="relative h-[30%]" />
      </div>
    </div>
  )
}

function Stage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="grid size-full place-items-center">
      <div className={cx('relative h-[340px] w-[440px] shrink-0 origin-center scale-[.72] sm:scale-90 xl:scale-100', className)}>{children}</div>
    </div>
  )
}

const deviceShadow: CSSProperties = { boxShadow: '0 40px 80px -30px rgba(4,54,59,.85), inset 0 2px 0 rgba(255,255,255,.9)' }

/** Ward / TPA admission voice console: RMO or TPA clerk dictates 20s admission summary. */
export function KioskScene() {
  return (
    <Stage>
      <div className="absolute left-1/2 top-1/2 h-[320px] w-[264px] -translate-x-1/2 -translate-y-1/2 rounded-[32px] bg-gradient-to-b from-white to-pearl p-3" style={deviceShadow}>
        <div className="flex h-full flex-col items-center rounded-[24px] bg-gradient-to-b from-teal-50 to-white px-4 pt-4">
          <div className="flex w-full items-center justify-between text-[11px] font-semibold text-teal-800">
            <span className="flex items-center gap-1">
              <PlusMark className="size-3.5" /> RMO / TPA Desk
            </span>
            <span className="rounded-full bg-teal-100 px-2 py-0.5">20s Voice</span>
          </div>
          <VoiceOrb size={102} className="mt-4" />
          <div className="mt-5 w-full space-y-2">
            <div className="ml-auto w-[92%] rounded-2xl rounded-tr-md bg-teal-700 px-3 py-2 text-[10.5px] leading-snug text-white">
              &ldquo;Admitting Ramesh Shetty, 52M, fever × 4d, suspected dengue, Star Health cashless.&rdquo;
            </div>
            <div className="w-[88%] rounded-2xl rounded-tl-md bg-white px-3 py-2 text-[10.5px] leading-snug text-teal-900 shadow-sm">
              ICD-10 A90 mapped · 2 proofs flagged missing.
            </div>
          </div>
        </div>
      </div>
      <div className="glass absolute left-0 top-10 z-20 animate-float rounded-2xl px-4 py-3 text-white">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span className="grid size-6 place-items-center rounded-full bg-ok">
            <Icon name="check" className="size-3.5" strokeWidth={3} />
          </span>
          DPDP consent
        </div>
      </div>
      <div className="absolute bottom-8 right-0 animate-float rounded-2xl bg-white px-4 py-3 shadow-soft" style={{ animationDelay: '1.2s' }}>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">IPD-104 · Star Health</div>
        <div className="text-sm font-semibold text-teal-950">₹26,500 Pre-Auth</div>
      </div>
      <Seal value="4" label="languages" className="absolute bottom-4 left-4 size-20 animate-float" />
      <PlusMark className="absolute right-6 top-2 size-14 animate-float-slow drop-shadow-[0_12px_20px_rgba(4,54,59,.35)]" />
    </Stage>
  )
}

/** Doctor scribe: voice pill streaming into a structured SOAP note. */
export function ScribeScene() {
  const rows: Array<[string, string, string]> = [
    ['S', '#F2B33D', '82%'],
    ['O', '#2BB3BA', '64%'],
    ['A', '#9C8FE3', '74%'],
    ['P', '#13A27D', '56%'],
  ]
  return (
    <Stage>
      <div className="absolute left-[150px] top-[34px] h-[280px] w-[230px] rotate-[8deg] rounded-[24px] bg-white/45 ring-1 ring-white/60" />
      <div className="absolute left-[130px] top-[24px] h-[290px] w-[250px] rounded-[26px] bg-gradient-to-b from-white to-pearl p-5" style={deviceShadow}>
        <div className="flex items-center justify-between">
          <span className="font-display text-xl text-teal-950">SOAP note</span>
          <span className="rounded-full bg-pearl px-2 py-0.5 text-[11px] font-semibold text-[#4f43a3] ring-1 ring-lavender">ICD-10 A90</span>
        </div>
        <div className="mt-5 space-y-4">
          {rows.map(([k, c, w], i) => (
            <div key={k} className="flex items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg text-sm font-bold text-white shadow-sm" style={{ background: c }}>
                {k}
              </span>
              <div className="flex-1 space-y-1.5">
                <div className="type-line h-2 rounded-full bg-teal-900/70" style={{ width: w, animationDelay: `${i * 0.5}s` }} />
                <div className="type-line h-1.5 rounded-full bg-teal-300" style={{ width: `calc(${w} - 18%)`, animationDelay: `${i * 0.5 + 0.2}s` }} />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5 flex items-center gap-1.5 text-[11px] font-semibold text-[#8a5d00]">
          <Icon name="lock" className="size-3.5" /> Rx locked until sign-off
        </div>
      </div>
      <div className="glass absolute left-0 top-[120px] animate-float rounded-full py-2.5 pl-2.5 pr-5 text-white">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-white text-teal-700">
            <Icon name="mic" className="size-5" />
          </span>
          <WaveBars n={10} />
        </div>
      </div>
      <svg className="absolute left-[118px] top-[110px] h-16 w-16" viewBox="0 0 64 64" aria-hidden="true">
        <path d="M4 40c18 0 22-24 50-24" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2.5" strokeDasharray="4 6" />
      </svg>
      <Seal value="20s" label="dictation" className="absolute bottom-2 left-10 size-20 animate-float" />
      <PlusMark className="absolute right-0 top-0 size-12 animate-float-slow drop-shadow-[0_12px_20px_rgba(4,54,59,.35)]" />
    </Stage>
  )
}

/** TPA desk: looping readiness ring beside an approved claim file. */
export function ClaimScene() {
  const c = 2 * Math.PI * 44
  return (
    <Stage>
      <div className="absolute left-4 top-[40px] h-[250px] w-[190px] -rotate-[7deg] rounded-[22px] bg-gradient-to-b from-white to-pearl p-5" style={deviceShadow}>
        <div className="h-2.5 w-20 rounded-full bg-teal-900/80" />
        <div className="mt-2 h-2 w-28 rounded-full bg-teal-900/20" />
        <div className="mt-6 space-y-3">
          {['Vitals', 'NS1 lab', 'Consent', 'ICD-10'].map((t, i) => (
            <div key={t} className="flex items-center gap-2">
              <span className="grid size-5 place-items-center rounded-full bg-ok text-white" style={{ animation: `rise .6s ${i * 0.25}s both` }}>
                <Icon name="check" className="size-3" strokeWidth={3.5} />
              </span>
              <span className="text-[13px] font-semibold text-teal-900">{t}</span>
            </div>
          ))}
        </div>
        <div className="mt-6 inline-flex rounded-md border-2 border-ok px-2 py-0.5 text-[11px] font-bold tracking-widest text-ok">APPROVED</div>
      </div>
      <div className="absolute right-6 top-[30px] grid size-[230px] place-items-center rounded-full bg-gradient-to-b from-white to-pearl" style={deviceShadow}>
        <svg viewBox="0 0 100 100" className="absolute inset-4 -rotate-90">
          <circle cx="50" cy="50" r="44" fill="none" stroke="#EFF9F9" strokeWidth="8" />
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="#13A27D"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={c}
            style={{ ['--from' as string]: c * 0.55, ['--to' as string]: c * 0.05, animation: 'progress 6s ease-in-out infinite' } as CSSProperties}
          />
        </svg>
        <div className="relative text-center">
          <Icon name="shield" className="mx-auto size-9 text-teal-700" />
          <div className="mt-1 font-display text-2xl text-teal-950">TPA ready</div>
          <div className="text-xs font-semibold text-muted">45 → 95</div>
        </div>
      </div>
      <div className="glass absolute bottom-6 right-2 animate-float rounded-2xl px-4 py-3 text-white" style={{ animationDelay: '.8s' }}>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-100">Protected</div>
        <div className="text-lg font-bold">₹26,500</div>
      </div>
      <Seal value="95%" label="ready" className="absolute bottom-2 left-[150px] size-20 animate-float" />
      <PlusMark className="absolute left-[190px] top-0 size-12 animate-float-slow drop-shadow-[0_12px_20px_rgba(4,54,59,.35)]" />
    </Stage>
  )
}
