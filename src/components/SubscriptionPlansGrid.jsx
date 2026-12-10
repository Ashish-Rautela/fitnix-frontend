import { SAAS_PLANS_FALLBACK, formatInr } from '../api/payments.js';
import { CheckCircleIcon, MessageIcon, ShieldIcon, ZapIcon } from './Icons.jsx';
import { GlowCard, primaryBtnClass, secondaryBtnClass } from './ui.jsx';

/**
 * Renders the Deadlift Basic (Rs. 499/mo) & Premium (Coming Soon, zero price displayed) plans
 * cleanly across both marketing (HomePage) and workspace (BillingPage) views.
 */
export default function SubscriptionPlansGrid({
  plans = SAAS_PLANS_FALLBACK,
  mode = 'marketing', // 'marketing' | 'billing'
  subscription = null,
  canManageBilling = true,
  gatewayConfigured = true,
  busy = false,
  onSelectBasic,
}) {
  const activePlans = Array.isArray(plans) && plans.length > 0 ? plans : SAAS_PLANS_FALLBACK;
  const basic = activePlans.find((p) => p.planCode === 'BASIC') || SAAS_PLANS_FALLBACK[0];
  const premium = activePlans.find((p) => p.planCode === 'PREMIUM') || SAAS_PLANS_FALLBACK[1];

  const isBasicActive = Boolean(subscription?.hasActiveAccess && subscription?.planCode === 'BASIC');
  const periodEndLabel = subscription?.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* BASIC PLAN (Rs. 499 / month) */}
      <GlowCard variantIdx={0} innerClassName="flex flex-col justify-between p-6 sm:p-8">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#F25E18]/45 bg-[#F25E18]/15 text-[#FF9B66]">
                <ZapIcon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-lg font-semibold text-white">{basic.name}</h3>
                <p className="text-xs text-zinc-400">Core Gym Operating System</p>
              </div>
            </div>
            <span
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wide ${
                isBasicActive
                  ? 'border-[#E7B882]/35 bg-[#E7B882]/15 text-[#FFE3C2]'
                  : 'border-[#FF8A4C]/45 bg-[#F25E18]/20 text-[#FFB380]'
              }`}
            >
              {isBasicActive ? 'Active Plan' : basic.badge || 'Active'}
            </span>
          </div>

          <div className="mt-6 flex items-baseline gap-2">
            <span className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
              {formatInr(basic.priceInr ?? 499)}
            </span>
            <span className="text-sm text-zinc-400">/ {basic.intervalLabel || 'month'}</span>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-zinc-300">{basic.tagline}</p>

          <ul className="mt-6 space-y-2.5 text-sm text-zinc-200">
            {(basic.features || []).map((feat) => (
              <li key={feat} className="flex items-start gap-2.5">
                <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8A4C]" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 border-t border-white/10 pt-5">
          {mode === 'marketing' ? (
            <button
              type="button"
              onClick={onSelectBasic}
              className="w-full rounded-full bg-[#F25E18] px-5 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(242,94,24,0.7)] transition-all hover:bg-[#FF6D29]"
            >
              Start Basic Plan — {formatInr(basic.priceInr ?? 499)}/mo
            </button>
          ) : isBasicActive ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#FFE3C2]">
                <ShieldIcon className="h-4 w-4 text-[#FF8A4C]" />
                Active {periodEndLabel ? `until ${periodEndLabel}` : ''}
              </span>
              {canManageBilling && !subscription?.autoRenew && (
                <button
                  type="button"
                  disabled={busy || !gatewayConfigured}
                  onClick={onSelectBasic}
                  className={secondaryBtnClass}
                >
                  {busy ? 'Processing...' : `Renew (${formatInr(basic.priceInr ?? 499)})`}
                </button>
              )}
            </div>
          ) : canManageBilling ? (
            <button
              type="button"
              disabled={busy || !gatewayConfigured}
              onClick={onSelectBasic}
              className={`${primaryBtnClass} w-full py-3 text-sm shadow-[0_12px_28px_-10px_rgba(242,94,24,0.65)]`}
            >
              {!gatewayConfigured
                ? 'Online Checkout Temporarily Unavailable'
                : busy
                  ? 'Preparing Razorpay Checkout...'
                  : `Pay ${formatInr(basic.priceInr ?? 499)} & Activate Basic`}
            </button>
          ) : (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              Ask your gym Owner or Admin to activate the Basic plan ({formatInr(basic.priceInr ?? 499)}/mo).
            </p>
          )}
        </div>
      </GlowCard>

      {/* PREMIUM PLAN (Coming Soon — STRICTLY NO PRICE DISPLAYED) */}
      <GlowCard variantIdx={1} innerClassName="flex flex-col justify-between p-6 sm:p-8">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E7B882]/40 bg-[#E7B882]/15 text-[#FFE3C2]">
                <MessageIcon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-lg font-semibold text-white">{premium.name}</h3>
                <p className="text-xs text-zinc-400">WhatsApp &amp; Growth Automation</p>
              </div>
            </div>
            <span className="rounded-full border border-[#E7B882]/50 bg-[#E7B882]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#FFE3C2]">
              Coming Soon
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center rounded-full border border-[#E7B882]/35 bg-[#E7B882]/10 px-4 py-1.5 text-sm font-semibold tracking-wide text-[#FFE3C2]">
              Coming Soon
            </span>
            <span className="text-xs text-zinc-400">Next-gen automation suite in rollout</span>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-zinc-300">{premium.tagline}</p>

          <ul className="mt-6 space-y-2.5 text-sm text-zinc-200">
            {(premium.features || []).map((feat) => (
              <li key={feat} className="flex items-start gap-2.5">
                <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#E7B882]" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 border-t border-white/10 pt-5">
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="w-full cursor-not-allowed rounded-full border border-white/15 bg-white/[0.04] px-5 py-3 text-sm font-medium text-zinc-400"
          >
            WhatsApp &amp; Premium Suite — Coming Soon
          </button>
        </div>
      </GlowCard>
    </div>
  );
}
