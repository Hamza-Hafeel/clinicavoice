import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FileCheck2,
  IndianRupee,
  Mic,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Users,
} from 'lucide-react'

export default function LandingPage({ onNavigate, summary }) {
  return (
    <div className="space-y-12 pb-8">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F2942] via-[#123556] to-[#0D6E6E] text-white px-6 py-10 sm:px-10 sm:py-14 shadow-lg">
        <div className="max-w-3xl space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-teal-200">
            <Sparkles className="w-3.5 h-3.5" />
            Built for Indian OPDs &amp; Cashless Nursing Homes
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12]">
            Turn a 3-Minute OPD Voice Conversation Into Rejection-Proof Cashless Claims.
          </h1>

          <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-2xl">
            ClinicaVoice captures patient symptoms by voice, writes ABDM-ready SOAP notes from a
            doctor&apos;s 20-second dictation, and catches missing TPA insurance proofs <em>before</em>{' '}
            billing submits the claim.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/patient')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-teal-400 hover:bg-teal-300 text-[#0F2942] text-sm font-extrabold shadow-sm transition"
            >
              Start Live Walkthrough <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/tpa')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white text-sm font-bold transition"
            >
              Inspect TPA Claim Desk
            </button>
          </div>
        </div>

        {/* Live Clinic Proof Strip */}
        <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-6 border-t border-white/15">
          <div>
            <div className="text-2xl font-extrabold font-mono text-teal-300">
              {summary.total_encounters ?? 3}
            </div>
            <div className="text-xs text-slate-200 mt-0.5">Active OPD Cases Today</div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-amber-300">
              {summary.flagged_for_proof ?? 2}
            </div>
            <div className="text-xs text-slate-200 mt-0.5">TPA Denials Prevented Pre-Bill</div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-emerald-300">
              ₹{Number(summary.at_risk_inr || 0).toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-slate-200 mt-0.5">Protected Cashless Revenue</div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-white">0%</div>
            <div className="text-xs text-slate-200 mt-0.5">Autonomous Rx (Doctor-Locked)</div>
          </div>
        </div>
      </section>

      {/* 3 Dedicated Role Pages */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
              Three Dedicated Portals · One Connected Workflow
            </span>
            <h2 className="text-2xl font-extrabold text-[#0F2942] mt-0.5">
              Choose Who You Are Inside the Hospital
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-md">
            Each role gets its own focused screen—no cluttered all-in-one dashboards or retraining required.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between gap-5 hover:border-teal-500 transition">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <div className="text-xs font-bold uppercase tracking-wider text-teal-700">
                1 · Waiting Room Kiosk
              </div>
              <h3 className="text-lg font-extrabold text-[#0F2942]">Patient Voice Reception</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Zero app download or typing. Patients speak naturally in English, Hindi, Kannada, or
                Malayalam while verbal DPDP consent and red flags are captured automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/patient')}
              className="inline-flex items-center justify-between w-full px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-[#0F2942] hover:text-white text-xs font-bold text-[#0F2942] transition"
            >
              Open Patient Portal <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between gap-5 hover:border-teal-500 transition">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-sky-50 text-[#0F2942] flex items-center justify-center">
                <Stethoscope className="w-5 h-5" />
              </div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#0F2942]">
                2 · Consultation Room
              </div>
              <h3 className="text-lg font-extrabold text-[#0F2942]">Doctor Ambient Scribe</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Doctor reads the patient&apos;s pre-triage card, dictates a 20-second voice summary,
                reviews the ABDM SOAP note &amp; ICD-10 codes, and signs off with one tap.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/doctor')}
              className="inline-flex items-center justify-between w-full px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-[#0F2942] hover:text-white text-xs font-bold text-[#0F2942] transition"
            >
              Open Doctor Scribe <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between gap-5 hover:border-teal-500 transition">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <FileCheck2 className="w-5 h-5" />
              </div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-700">
                3 · Cashless Billing Desk
              </div>
              <h3 className="text-lg font-extrabold text-[#0F2942]">TPA Pre-Auth Blocker</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Verifies clinical notes against Star Health, HDFC Ergo &amp; IRDAI checklists before
                submission—blocking missing-proof rejections and exporting ready packets.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/tpa')}
              className="inline-flex items-center justify-between w-full px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-[#0F2942] hover:text-white text-xs font-bold text-[#0F2942] transition"
            >
              Open Insurance Desk <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Why Hospitals Pay + Pricing */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-700">
            <Building2 className="w-4 h-4" /> Works Alongside Existing Hospital Software
          </div>
          <h3 className="text-xl font-extrabold text-[#0F2942]">
            Built for Indian Tier-2 Clinics &amp; Multi-Specialty Hospitals
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700">
            {[
              'No HMS rip-and-replace: outputs clean PDF packets & ABDM FHIR R4 JSON.',
              'Crowd noise isolation tuned for noisy Indian waiting rooms.',
              'DPDP Act 2023 explicit verbal consent + PII redaction before inference.',
              'Mandatory physician signature lock prevents unverified clinical edits.',
            ].map((item) => (
              <div key={item} className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 border border-slate-200/70">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0F2942]">
            <IndianRupee className="w-4 h-4 text-teal-600" /> Simple Provider Pricing
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-[11px] font-bold uppercase text-slate-500">Clinic Starter</div>
              <div className="text-2xl font-extrabold text-[#0F2942] mt-1">
                ₹999<span className="text-xs font-medium text-slate-500">/doc/mo</span>
              </div>
              <p className="text-xs text-slate-600 mt-1.5">Voice triage + ambient SOAP notes.</p>
            </div>
            <div className="rounded-xl border-2 border-teal-500 bg-teal-50/40 p-4">
              <div className="text-[11px] font-bold uppercase text-teal-700">Hospital TPA Pro</div>
              <div className="text-2xl font-extrabold text-[#0F2942] mt-1">
                ₹9,999<span className="text-xs font-medium text-slate-500">/hosp/mo</span>
              </div>
              <p className="text-xs text-slate-600 mt-1.5">20–100 beds + pre-auth audit.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/compliance')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-700 hover:text-[#0F2942]"
          >
            <ShieldCheck className="w-4 h-4" /> View Live DPDP &amp; Safety Audit Trail →
          </button>
        </div>
      </section>
    </div>
  )
}
