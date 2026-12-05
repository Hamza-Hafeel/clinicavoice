import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react'
import { useTween } from '../lib/hooks'

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/** Glossy medical cross, the signature mark from the Hidophin artwork. */
export function PlusMark({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 64 64" className={cx('shrink-0', className)} style={style} aria-hidden="true">
      <defs>
        <linearGradient id="pm-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8EDDE2" />
          <stop offset="1" stopColor="#18A0A8" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#pm-g)" />
      <path d="M8 26a26 22 0 0 1 48-4" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="3" strokeLinecap="round" />
      <path d="M32 17v30M17 32h30" stroke="#fff" strokeWidth="8.5" strokeLinecap="round" />
    </svg>
  )
}

export function Logo({ light, className }: { light?: boolean; className?: string }) {
  return (
    <a href="#/" className={cx('flex items-center gap-2', className)} aria-label="ClinicaVoice home">
      <PlusMark className="size-8" />
      <span className={cx('font-display text-[22px] leading-none tracking-tight', light ? 'text-white' : 'text-teal-900')}>
        clinicavoice
      </span>
    </a>
  )
}

type Variant = 'primary' | 'white' | 'glass' | 'outline' | 'ghost'
type Size = 'sm' | 'md' | 'lg'

const variants: Record<Variant, string> = {
  primary: 'bg-teal-700 text-white hover:bg-teal-800 shadow-[0_10px_24px_-10px_rgba(16,142,151,.9)]',
  white: 'bg-white text-teal-900 hover:bg-teal-50 shadow-[0_10px_30px_-12px_rgba(4,54,59,.6)]',
  glass: 'glass text-white hover:bg-white/25',
  outline: 'border border-teal-200 bg-white text-teal-900 hover:border-teal-500 hover:bg-teal-50',
  ghost: 'text-teal-900 hover:bg-teal-50',
}
const sizes: Record<Size, string> = { sm: 'h-9 px-4 text-sm', md: 'h-11 px-5 text-[15px]', lg: 'h-14 px-7 text-base' }
const base =
  'group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-full font-semibold transition duration-200 active:scale-[.98] disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500'

function Shine() {
  return <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-shine bg-gradient-to-r from-transparent via-white/40 to-transparent" />
}

export function Button({ variant = 'primary', size = 'md', className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button className={cx(base, variants[variant], sizes[size], className)} {...props}>
      {variant === 'primary' && <Shine />}
      {children}
    </button>
  )
}

export function LinkButton({ href, variant = 'primary', size = 'md', className, children }: { href: string; variant?: Variant; size?: Size; className?: string; children: ReactNode }) {
  return (
    <a href={href} className={cx(base, variants[variant], sizes[size], className)}>
      {(variant === 'primary' || variant === 'white') && <Shine />}
      {children}
    </a>
  )
}

export function Kicker({ children, light, className }: { children: ReactNode; light?: boolean; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.2em]', light ? 'text-teal-100' : 'text-teal-700', className)}>
      <span className={cx('h-px w-8', light ? 'bg-teal-200' : 'bg-teal-500')} />
      {children}
    </span>
  )
}

/** Round percentage badge like the "25% / 40%" seals in the artwork. */
export function Seal({ value, label, className, tone = 'teal' }: { value: string; label?: string; className?: string; tone?: 'teal' | 'white' }) {
  return (
    <div
      className={cx(
        'grid size-20 shrink-0 place-items-center rounded-full text-center ring-4',
        tone === 'teal' ? 'bg-gradient-to-br from-teal-500 to-teal-800 text-white ring-white/40' : 'bg-white text-teal-800 ring-teal-100',
        className,
      )}
    >
      <div>
        <div className="text-[22px] font-bold leading-none tracking-tight">{value}</div>
        {label && <div className="mt-1 text-[9px] font-semibold uppercase leading-tight tracking-wider opacity-80">{label}</div>}
      </div>
    </div>
  )
}

/** White curved band that sweeps across the bottom of banners. */
export function Swoosh({ className, fill = '#fff' }: { className?: string; fill?: string }) {
  return (
    <svg viewBox="0 0 1440 200" preserveAspectRatio="none" className={cx('pointer-events-none absolute inset-x-0 bottom-0 w-full', className)} aria-hidden="true">
      <path d="M0 140C320 40 640 40 900 110s420 70 540 20v70H0Z" fill={fill} fillOpacity=".18" />
      <path d="M0 170C360 90 700 100 980 150s360 30 460 0v50H0Z" fill={fill} />
    </svg>
  )
}

/** Concentric rings echoing the capsule artwork backdrop. */
export function Rings({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 400" className={cx('pointer-events-none', className)} aria-hidden="true">
      {[60, 100, 140, 180].map((r, i) => (
        <circle key={r} cx="200" cy="200" r={r} fill="none" stroke="#fff" strokeOpacity={0.22 - i * 0.04} strokeWidth="1.2" strokeDasharray={i % 2 ? '2 8' : undefined} />
      ))}
    </svg>
  )
}

export function WaveBars({ n = 7, className, bar = 'bg-white' }: { n?: number; className?: string; bar?: string }) {
  return (
    <span className={cx('inline-flex h-6 items-center gap-[3px]', className)} aria-hidden="true">
      {Array.from({ length: n }).map((_, i) => (
        <span key={i} className={cx('h-full w-[3px] animate-wave rounded-full', bar)} style={{ animationDelay: `${(i % 5) * 0.12}s` }} />
      ))}
    </span>
  )
}

export function Pill({ children, tone = 'teal', className }: { children: ReactNode; tone?: 'teal' | 'ok' | 'alert' | 'amber' | 'lav' | 'white'; className?: string }) {
  const tones = {
    teal: 'bg-teal-50 text-teal-800 ring-teal-100',
    ok: 'bg-ok-soft text-[#0c7a5d] ring-[#bfe9da]',
    alert: 'bg-alert-soft text-[#b9402f] ring-[#f8cfc7]',
    amber: 'bg-[#fdf3dd] text-[#8a5d00] ring-[#f6e0ad]',
    lav: 'bg-pearl text-[#4f43a3] ring-lavender',
    white: 'bg-white/15 text-white ring-white/30',
  }
  return <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1', tones[tone], className)}>{children}</span>
}

export function ReadinessRing({ value, size = 180, label = 'Ready for TPA', light }: { value: number; size?: number; label?: string; light?: boolean }) {
  const v = useTween(value)
  const r = 44
  const c = 2 * Math.PI * r
  const color = v >= 90 ? '#13A27D' : v >= 65 ? '#F2B33D' : '#EF6F5E'
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke={light ? 'rgba(255,255,255,.18)' : '#EFF9F9'} strokeWidth="7" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} />
      </svg>
      <div className="relative text-center">
        <div className={cx('font-semibold leading-none tracking-tight tabular-nums', light ? 'text-white' : 'text-teal-950')} style={{ fontSize: size * 0.24 }}>
          {Math.round(v)}%
        </div>
        <div className={cx('mt-1.5 text-[11px] font-semibold uppercase tracking-wider', light ? 'text-teal-100' : 'text-muted')}>{label}</div>
      </div>
    </div>
  )
}

const iconPaths: Record<string, ReactNode> = {
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
  left: <path d="m15 6-6 6 6 6" />,
  right: <path d="m9 6 6 6-6 6" />,
  shield: (
    <>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  doc: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  server: (
    <>
      <rect x="4" y="4" width="16" height="7" rx="2" />
      <rect x="4" y="13" width="16" height="7" rx="2" />
      <path d="M8 7.5h.01M8 16.5h.01" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </>
  ),
  phone: (
    <path d="M21 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 1.1 4.2 2 2 0 0 1 3.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L7.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
  ),
  spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />,
  printer: (
    <>
      <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="7" rx="1" />
    </>
  ),
  refresh: <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  home: <path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10" />,
  stetho: <path d="M6 3v5a5 5 0 0 0 10 0V3M11 13v2a5 5 0 0 0 10 0v-1M21 12a1.5 1.5 0 1 0 0-.01" />,
  card: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
}

export function Icon({ name, className, strokeWidth = 2 }: { name: string; className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={cx('size-5 shrink-0', className)} aria-hidden="true">
      {iconPaths[name]}
    </svg>
  )
}
