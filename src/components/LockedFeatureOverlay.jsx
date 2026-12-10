import { formatInr } from '../api/payments.js';
import { LockIcon } from './Icons.jsx';
import { Alert, GlowCard, primaryBtnClass } from './ui.jsx';

const PAGE_DETAILS = {
  dashboard: {
    title: 'Business Dashboard',
    subtitle: 'Active plans, daily attendance trends, and gym revenue overview',
    kpis: ['Active Members', 'Today Check-Ins', 'Renewing Soon', 'Monthly Collections'],
  },
  members: {
    title: 'Members & Plans',
    subtitle: 'Member profiles, plan assignments, attendance heatmaps, and portal access',
    kpis: ['Visible Members', 'Active Memberships', 'Expired / No Plan', 'Active Plans'],
  },
  attendance: {
    title: 'Attendance & QR',
    subtitle: 'Desk check-ins, printable gym QR standee, and staff visit logs',
    kpis: ['Today Check-Ins', 'Active Inside', 'QR Scans', 'Staff Present'],
  },
  staff: {
    title: 'Staff & Access',
    subtitle: 'Trainers, managers, desk permissions, and team workspace invites',
    kpis: ['Team Size', 'Active Staff', 'Pending Invites', 'Roles'],
  },
};

export default function LockedFeatureOverlay({
  page,
  activeGym,
  basicPriceInr = null,
  canManageBilling = true,
  loading = false,
  error = '',
  onOpenBilling,
  onRefresh,
}) {
  const meta = PAGE_DETAILS[page] || {
    title: 'Workspace Feature',
    subtitle: 'Gym operations workspace',
    kpis: ['Overview', 'Activity', 'Records', 'Status'],
  };
  const priceText =
    basicPriceInr !== null && basicPriceInr !== undefined && !Number.isNaN(Number(basicPriceInr))
      ? ` (${formatInr(basicPriceInr)}/month)`
      : '';

  return (
    <div className="relative min-h-[30rem] overflow-hidden rounded-3xl border border-white/10 bg-[#09090D]">
      {/* Blurred page preview silhouette underneath (no API requests fired while locked) */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none space-y-5 p-4 opacity-45 blur-[5px] sm:p-6"
      >
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/12 bg-[#111116] p-4 sm:px-5">
          <div className="space-y-1.5">
            <p className="text-lg font-semibold text-white">{meta.title}</p>
            <p className="text-xs text-zinc-400">{meta.subtitle}</p>
          </div>
          <div className="flex gap-2">
            <span className="h-8 w-20 rounded-full bg-white/10" />
            <span className="h-8 w-24 rounded-full bg-[#F25E18]/40" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {meta.kpis.map((kpi) => (
            <div key={kpi} className="rounded-2xl border border-white/10 bg-[#111116] p-4 space-y-2">
              <p className="text-[11px] uppercase tracking-wider text-zinc-400">{kpi}</p>
              <div className="h-7 w-16 rounded-md bg-white/10" />
              <div className="h-3 w-28 rounded bg-white/5" />
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#111116] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-4 w-40 rounded bg-white/10" />
            <div className="h-4 w-24 rounded bg-white/10" />
          </div>
          {[1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-4 rounded-xl border border-white/8 bg-[#16161C] px-4 py-3"
            >
              <div className="h-3.5 w-1/3 rounded bg-white/10" />
              <div className="h-3.5 w-1/4 rounded bg-white/8" />
              <div className="h-5 w-16 rounded-full bg-[#F25E18]/25" />
            </div>
          ))}
        </div>
      </div>

      {/* Centered Locked Overlay */}
      <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#050507]/60 p-4 backdrop-blur-[3px] sm:p-6">
        <div className="w-full max-w-md">
          <GlowCard variantIdx={0} innerClassName="p-6 text-center sm:p-7">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#F25E18]/45 bg-[#F25E18]/15 text-[#FFB380]">
              <LockIcon className="h-5 w-5" />
            </div>

            <span className="inline-flex rounded-full border border-[#F25E18]/40 bg-[#F25E18]/15 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#FFB380]">
              Locked · {meta.title}
            </span>

            <h1 className="mt-3 text-xl font-semibold tracking-tight text-white sm:text-2xl">
              {loading ? 'Checking plan status...' : 'Purchase a plan to unlock'}
            </h1>

            <p className="mt-2 text-sm leading-relaxed text-zinc-300">
              {loading
                ? `Verifying active subscription for ${activeGym?.gymName || 'your gym'}.`
                : `Purchase the Deadlift Basic plan${priceText} on the Billing & Payments page to unlock ${meta.title} for ${activeGym?.gymName || 'this gym'}.`}
            </p>

            {!loading && !canManageBilling && (
              <p className="mt-2 text-xs text-amber-200/90">
                Ask your gym Owner or Admin to complete the purchase in Billing &amp; Payments.
              </p>
            )}

            {error && (
              <div className="mt-4 text-left">
                <Alert
                  type="error"
                  action={
                    onRefresh && (
                      <button
                        type="button"
                        onClick={onRefresh}
                        className="text-xs font-medium underline hover:text-white"
                      >
                        Retry
                      </button>
                    )
                  }
                >
                  {error}
                </Alert>
              </div>
            )}

            {!loading && onOpenBilling && (
              <div className="mt-5 flex justify-center">
                <button
                  type="button"
                  onClick={onOpenBilling}
                  className={`${primaryBtnClass} px-6 py-2.5 text-sm shadow-[0_10px_24px_-8px_rgba(242,94,24,0.7)]`}
                >
                  Purchase plan
                </button>
              </div>
            )}
          </GlowCard>
        </div>
      </div>
    </div>
  );
}
