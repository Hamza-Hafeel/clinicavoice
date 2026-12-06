import { useEffect, useState } from 'react'
import { Button, Icon, Logo, Pill, cx } from '../components/ui'
import { createClinic, fetchAuthMe, logoutAuth, type AuthSession, type ClinicPlan } from '../lib/api'

function GoogleIcon() {
  return (
    <svg className="size-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.5 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.02v3.14C3.03 21.18 7.21 24 12 24Z" />
      <path fill="#FBBC05" d="M5.03 14.04A7.2 7.2 0 0 1 4.65 12c0-.7.13-1.4.38-2.04V6.82H1.02A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.02 5.18l4.01-3.14Z" />
      <path fill="#EA4335" d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.82 1.02 6.82l4.01 3.14c.98-2.94 3.73-5.21 6.97-5.21Z" />
    </svg>
  )
}

function readInitialPlan(): ClinicPlan {
  const hash = window.location.hash
  const q = hash.includes('?') ? new URLSearchParams(hash.split('?')[1]) : null
  const qp = q?.get('plan')
  if (qp === 'starter' || qp === 'pro') {
    try {
      sessionStorage.setItem('cv_selected_plan', qp)
    } catch {}
    return qp
  }
  try {
    const saved = sessionStorage.getItem('cv_selected_plan')
    if (saved === 'starter' || saved === 'pro') return saved
  } catch {}
  return 'pro'
}

export default function LoginPage({ mode = 'login' }: { mode?: 'login' | 'onboarding' }) {
  const [auth, setAuth] = useState<AuthSession | null>(null)
  const [loading, setLoading] = useState(true)

  const [plan, setPlan] = useState<ClinicPlan>(readInitialPlan)
  const [ownerRole, setOwnerRole] = useState<'billing' | 'doctor'>('billing')
  const [clinicName, setClinicName] = useState('')
  const [city, setCity] = useState('Mangaluru')
  const [doctor, setDoctor] = useState('Dr. Arvind Kamath')
  const [billing, setBilling] = useState('')
  const [lang, setLang] = useState('kn-IN')
  const [saving, setSaving] = useState(false)
  const [errMsg, setErrMsg] = useState<string | null>(() => {
    const hash = window.location.hash
    const q = hash.includes('?') ? new URLSearchParams(hash.split('?')[1]) : null
    return q?.get('error') || null
  })

  useEffect(() => {
    fetchAuthMe()
      .then((res) => {
        setAuth(res)
        if (res.user?.name && !billing) setBilling(res.user.name)
        if (res.authenticated && res.user?.clinic_id) {
          window.location.hash = '#/app'
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const submitOnboarding = async () => {
    if (!clinicName.trim()) return
    setSaving(true)
    setErrMsg(null)
    try {
      await createClinic({
        name: clinicName.trim(),
        city,
        attending_doctor: doctor.trim() || 'Attending Physician',
        billing_officer: billing.trim() || auth?.user?.name || 'TPA Helpdesk',
        default_language: lang,
        plan,
        owner_role: ownerRole,
      })
      try {
        sessionStorage.removeItem('cv_selected_plan')
      } catch {}
      window.location.hash = '#/app'
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Unable to create workspace')
    } finally {
      setSaving(false)
    }
  }

  const handleLogout = async () => {
    await logoutAuth()
    setAuth({ authenticated: false, google_oauth_ready: true, user: null })
    window.location.hash = '#/login'
  }

  const showOnboarding = mode === 'onboarding' || (auth?.authenticated && !auth.user?.clinic_id)
  const field =
    'mt-1.5 h-10 w-full rounded-xl border border-teal-200 bg-[#f9fcfc] px-3.5 text-sm text-teal-950 outline-none focus:bg-white focus:ring-2 focus:ring-teal-500'

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#f2f7f7] px-5 py-8 text-teal-950">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <a href="/" aria-label="ClinicaVoice Home">
          <Logo />
        </a>
        <a href="/#/app" className="text-xs font-semibold text-teal-800 hover:underline">
          Launch Judge Demo →
        </a>
      </div>

      <div className={cx('mx-auto my-8 w-full overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-sm', showOnboarding ? 'max-w-xl' : 'max-w-md')}>
        <div className="border-b border-teal-100 bg-[#074448] px-7 py-6 text-white">
          <Pill tone="white">{showOnboarding ? 'Setup · Choose Facility & Plan' : 'Clinic & Hospital Sign-In'}</Pill>
          <h1 className="mt-3 font-display text-3xl leading-tight">
            {showOnboarding ? 'Choose Clinic or Hospital' : 'Sign in to ClinicaVoice'}
          </h1>
          <p className="mt-1.5 text-xs text-teal-100/90">
            {showOnboarding
              ? 'Select your hospital tier & primary desk role to launch your workspace (14-day free trial included).'
              : 'Hospital TPA helpdesk coordinators & admitting doctors sign in with Google to open their private workspace.'}
          </p>
        </div>

        <div className="p-7">
          {errMsg && (
            <div className="mb-4 rounded-xl bg-alert-soft px-4 py-3 text-xs font-medium text-[#9f2f21]">
              Sign-in notice: {errMsg === 'access_denied' ? 'Access cancelled.' : errMsg}
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-sm text-muted">Checking session…</div>
          ) : showOnboarding && auth?.user ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-teal-100 bg-teal-50/70 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {auth.user.picture ? (
                    <img src={auth.user.picture} alt="" className="size-8 rounded-full" />
                  ) : (
                    <span className="grid size-8 place-items-center rounded-full bg-teal-700 text-xs font-bold text-white">
                      {auth.user.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-teal-950">{auth.user.name}</div>
                    <div className="truncate text-[11px] text-muted">{auth.user.email}</div>
                  </div>
                </div>
                <button onClick={handleLogout} className="text-[11px] font-semibold text-teal-800 hover:underline">
                  Switch account
                </button>
              </div>

              {/* Clinic vs Hospital Plan Picker */}
              <div>
                <div className="mb-2 text-xs font-semibold text-teal-950">1. Choose Workspace Type</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPlan('starter')}
                    className={cx(
                      'rounded-xl border p-4 text-left transition',
                      plan === 'starter'
                        ? 'border-teal-700 bg-teal-50/70 ring-2 ring-teal-600/30'
                        : 'border-teal-100 bg-white hover:border-teal-300',
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-teal-950">Nursing Home</span>
                      <span className="text-xs font-bold text-teal-800">₹1,999/mo</span>
                    </div>
                    <p className="mt-1 text-xs text-muted">Up to 30 beds · Cashless nursing homes</p>
                    <ul className="mt-2.5 space-y-1 text-[11px] text-teal-900">
                      <li>• 20-sec voice-to-pre-auth</li>
                      <li>• ICD-10 coding &amp; SOAP notes</li>
                      <li>• Star, HDFC &amp; New India rules</li>
                    </ul>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPlan('pro')}
                    className={cx(
                      'rounded-xl border p-4 text-left transition',
                      plan === 'pro'
                        ? 'border-teal-700 bg-teal-50/70 ring-2 ring-teal-600/30'
                        : 'border-teal-100 bg-white hover:border-teal-300',
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-teal-950">Hospital TPA Pro</span>
                      <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white">₹4,999/mo</span>
                    </div>
                    <p className="mt-1 text-xs text-muted">30–200 beds · Multi-desk RMOs &amp; TPAs</p>
                    <ul className="mt-2.5 space-y-1 text-[11px] text-teal-900">
                      <li>• Unlimited RMOs &amp; TPA staff</li>
                      <li>• Room-rent cap &amp; custom rulebooks</li>
                      <li>• NHCX FHIR R4 &amp; A4 PDF export</li>
                    </ul>
                  </button>
                </div>
              </div>

              <div className="space-y-3 border-t border-teal-100 pt-3">
                <div className="text-xs font-semibold text-teal-950">2. Facility Details</div>
                <label className="block text-xs font-semibold text-teal-950">
                  {plan === 'starter' ? 'Nursing Home Name' : 'Hospital Name'}
                  <input
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    placeholder={plan === 'starter' ? 'e.g. Karkala Nursing Home' : 'e.g. Father Muller Hospital'}
                    className={field}
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-semibold text-teal-950">
                    City
                    <input value={city} onChange={(e) => setCity(e.target.value)} className={field} />
                  </label>
                  <label className="block text-xs font-semibold text-teal-950">
                    Primary Language
                    <select value={lang} onChange={(e) => setLang(e.target.value)} className={field}>
                      <option value="kn-IN">Kannada</option>
                      <option value="hi-IN">Hindi</option>
                      <option value="ml-IN">Malayalam</option>
                      <option value="en-IN">English</option>
                    </select>
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-teal-950">
                    TPA Helpdesk / Billing Lead
                    <input value={billing} onChange={(e) => setBilling(e.target.value)} className={field} />
                  </label>
                  <label className="block text-xs font-semibold text-teal-950">
                    Lead Attending Doctor
                    <input value={doctor} onChange={(e) => setDoctor(e.target.value)} className={field} />
                  </label>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-semibold text-teal-950">Your Primary Desk Role</div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setOwnerRole('billing')}
                      className={cx(
                        'rounded-xl border px-3 py-2 text-left text-xs transition',
                        ownerRole === 'billing'
                          ? 'border-teal-700 bg-teal-50/80 font-semibold text-teal-950 ring-1 ring-teal-600/30'
                          : 'border-teal-100 bg-white text-muted',
                      )}
                    >
                      TPA Helpdesk (Recommended)
                    </button>
                    <button
                      type="button"
                      onClick={() => setOwnerRole('doctor')}
                      className={cx(
                        'rounded-xl border px-3 py-2 text-left text-xs transition',
                        ownerRole === 'doctor'
                          ? 'border-teal-700 bg-teal-50/80 font-semibold text-teal-950 ring-1 ring-teal-600/30'
                          : 'border-teal-100 bg-white text-muted',
                      )}
                    >
                      Attending Doctor
                    </button>
                  </div>
                </div>
              </div>

              <Button className="mt-2 w-full" disabled={!clinicName.trim() || saving} onClick={submitOnboarding}>
                {saving
                  ? 'Provisioning workspace…'
                  : plan === 'starter'
                  ? 'Launch Nursing Home Plan (14-Day Trial)'
                  : 'Launch Hospital TPA Pro (14-Day Trial)'}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <a
                href="/api/auth/google/start"
                className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50"
              >
                <GoogleIcon />
                Continue with Google
              </a>

              <p className="text-center text-xs leading-relaxed text-muted">
                First-time hospitals choose <strong>Nursing Home Starter</strong> or <strong>Hospital TPA Pro</strong> right after sign-in.
              </p>

              <div className="relative py-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-teal-100" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
                  <span className="bg-white px-3 font-semibold text-muted">or hackathon demo</span>
                </div>
              </div>

              <a
                href="/#/app"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-50 px-4 text-sm font-semibold text-teal-900 ring-1 ring-teal-200 transition hover:bg-teal-100"
              >
                Open Pre-Seeded Judge Demo (No Login) <Icon name="arrow" className="size-4" />
              </a>
            </div>
          )}
        </div>
      </div>

      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 text-xs text-muted">
        <span>DPDP Act 2023 Compliant · Multi-Clinic Isolation</span>
        <div className="flex gap-4">
          <a href="/privacy" className="hover:text-teal-900 hover:underline">
            Privacy Policy
          </a>
          <a href="/terms" className="hover:text-teal-900 hover:underline">
            Terms of Service
          </a>
        </div>
      </footer>
    </div>
  )
}
