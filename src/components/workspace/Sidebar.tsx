import { Icon, Logo, cx } from '../ui'
import { inr } from '../../data/demo'
import type { Clinic, Encounter } from '../../lib/api'

interface SidebarProps {
  clinics: Clinic[]
  activeClinic: Clinic
  activeClinicId: string
  onSelectClinic: (clinicId: string) => void
  encounters: Encounter[]
  activeEncId: string | null
  onSelectEncounter: (id: string) => void
  isDoctor: boolean
  totalAtRisk: number
  onOpenAdmit: () => void
  onResetDemo: () => void
  onCloseMobile?: () => void
}

export function Sidebar({
  clinics,
  activeClinic,
  activeClinicId,
  onSelectClinic,
  encounters,
  activeEncId,
  onSelectEncounter,
  isDoctor,
  totalAtRisk,
  onOpenAdmit,
  onResetDemo,
  onCloseMobile,
}: SidebarProps) {
  return (
    <div className="flex h-full flex-col overflow-y-auto bg-[#074448] p-4 text-white">
      <div className="flex items-center justify-between px-1 py-1">
        <Logo light />
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="grid size-8 place-items-center rounded-lg hover:bg-white/10 md:hidden"
            aria-label="Close navigation menu"
          >
            <Icon name="x" className="size-4" />
          </button>
        )}
      </div>

      {/* Hospital selector */}
      <div className="mt-5">
        <div className="flex items-center justify-between px-1 text-xs">
          <label htmlFor="hospital-select" className="font-medium text-teal-200">
            Hospital Workspace
          </label>
          <span className="text-[11px] text-teal-200/80">{activeClinic.city}</span>
        </div>
        <select
          id="hospital-select"
          value={activeClinicId}
          onChange={(e) => onSelectClinic(e.target.value)}
          className="mt-1.5 h-10 w-full rounded-xl bg-[#053538] px-3 text-xs font-semibold text-white outline-none ring-1 ring-white/20 focus:ring-teal-300"
        >
          {(clinics.length ? clinics : [activeClinic]).map((c) => (
            <option key={c.id} value={c.id} className="bg-[#053538] text-white">
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Admissions queue */}
      <div className="mt-6 flex items-center justify-between px-1">
        <span className="text-xs font-semibold text-teal-100">Admissions ({encounters.length})</span>
        {!isDoctor && (
          <button
            type="button"
            onClick={onOpenAdmit}
            className="rounded-lg bg-teal-500 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-teal-400 whitespace-nowrap shrink-0"
          >
            + Admit
          </button>
        )}
      </div>

      <ul className="mt-2.5 space-y-1.5" role="list">
        {encounters.map((q) => {
          const active = q.id === activeEncId
          const readiness = q.tpa_audit?.claim_readiness_pct ?? 0
          const gaps = q.tpa_audit?.missing_items?.length ?? 0
          const signed = Boolean(q.guardrails?.doctor_signed_off)

          const statusText = signed && gaps === 0
            ? `Locked · ${readiness}%`
            : isDoctor
            ? signed
              ? 'Signed'
              : 'Needs Sign-Off'
            : gaps > 0
            ? `${readiness}% · ${gaps} gap${gaps === 1 ? '' : 's'}`
            : `${readiness}% · Sign-off pending`

          return (
            <li key={q.id}>
              <button
                type="button"
                onClick={() => {
                  onSelectEncounter(q.id)
                  onCloseMobile?.()
                }}
                aria-current={active ? 'true' : undefined}
                className={cx(
                  'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition',
                  active ? 'bg-white text-teal-950 shadow-sm' : 'text-white hover:bg-white/10',
                )}
              >
                <span
                  className={cx(
                    'grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold',
                    active ? 'bg-teal-700 text-white' : 'bg-white/15 text-white',
                  )}
                >
                  {q.patient_name
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-sm font-semibold">{q.patient_name}</span>
                    <span className={cx('shrink-0 font-mono text-[11px] tabular-nums', active ? 'text-muted' : 'text-teal-200')}>
                      {q.id}
                    </span>
                  </div>
                  <div className={cx('mt-0.5 truncate text-xs tabular-nums', active ? 'text-muted' : 'text-teal-100/80')}>
                    {isDoctor ? statusText : `${q.insurer} · ${statusText}`}
                  </div>
                </div>
              </button>
            </li>
          )
        })}
      </ul>

      {/* Footer summary & actions */}
      <div className="mt-auto space-y-3 pt-6">
        {!isDoctor && (
          <div className="rounded-xl bg-white/10 p-3.5 ring-1 ring-white/15">
            <div className="text-xs font-medium text-teal-200">
              {totalAtRisk > 0 ? 'Desk Value at Risk' : 'All Desk Claims Protected'}
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-white">{inr(totalAtRisk)}</div>
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onResetDemo}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/10 py-2 text-xs font-semibold text-white transition hover:bg-white/20 whitespace-nowrap"
          >
            <Icon name="refresh" className="size-3.5" /> Reset Demo
          </button>
          <a
            href="/"
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/10 py-2 text-xs font-semibold text-white transition hover:bg-white/20 whitespace-nowrap"
          >
            <Icon name="home" className="size-3.5" /> Home
          </a>
        </div>
      </div>
    </div>
  )
}
