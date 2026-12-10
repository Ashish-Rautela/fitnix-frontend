import { formatInr } from '../api/payments.js';
import { CheckCircleIcon, MessageIcon, ShieldIcon, ZapIcon } from './Icons.jsx';
import { Alert, GlowCard, primaryBtnClass, secondaryBtnClass } from './ui.jsx';

/**
 * Renders server-fetched SaaS subscription plans dynamically across both marketing
 * (HomePage) and workspace (BillingPage) views without static hardcoded pricing.
 */
export default function SubscriptionPlansGrid({
  plans = [],
  loading = false,
  error = '',
  onRetry,
  mode = 'marketing', // 'marketing' | 'billing'
  subscription = null,
  canManageBilling = true,
  gatewayConfigured = true,
  busy = false,
  onSelectBasic,
  onSelectPlan,
}) {
  const activePlans = Array.isArray(plans) ? plans : [];
  const handleSelect = onSelectPlan || onSelectBasic;

  if (loading && activePlans.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" aria-busy="true">
        {[0, 1].map((idx) => (
          <GlowCard key={idx} variantIdx={idx} innerClassName="p-6 sm:p-8">
            <div className="animate-pulse space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="h-10 w-10 rounded-xl bg-white/10" />
                  <div className="space-y-2">
                    <div className="h-4 w-24 rounded bg-white/12" />
                    <div className="h-3 w-36 rounded bg-white/8" />
                  </div>
                </div>
                <span className="h-6 w-20 rounded-full bg-white/10" />
              </div>
              <div className="h-10 w-32 rounded-lg bg-white/10" />
              <div className="space-y-2.5 pt-2">
                <div className="h-3.5 w-full rounded bg-white/8" />
                <div className="h-3.5 w-5/6 rounded bg-white/8" />
                <div className="h-3.5 w-4/5 rounded bg-white/8" />
              </div>
              <div className="pt-4">
                <div className="h-11 w-full rounded-full bg-white/10" />
              </div>
            </div>
          </GlowCard>
        ))}
      </div>
    );
  }

  if (activePlans.length === 0) {
    return (
      <Alert
        type="error"
        action={
          onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="text-xs font-medium underline hover:text-white"
            >
              Retry
            </button>
          )
        }
      >
        {error || 'Unable to load subscription plans from the server right now.'}
      </Alert>
    );
  }

  const periodEndLabel = subscription?.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {activePlans.map((plan, idx) => {
        const isComingSoon = Boolean(plan.comingSoon || plan.purchasable === false);
        const isPlanActive = Boolean(
          !isComingSoon && subscription?.hasActiveAccess && subscription?.planCode === plan.planCode
        );
        const intervalText = plan.intervalLabel || 'month';
        const shortInterval = intervalText === 'month' ? 'mo' : intervalText;
        const hasPrice = plan.priceInr !== null && plan.priceInr !== undefined;
        const formattedPrice = hasPrice ? formatInr(plan.priceInr) : null;

        if (isComingSoon) {
          return (
            <GlowCard
              key={plan.planCode || plan.name || idx}
              variantIdx={idx}
              innerClassName="flex flex-col justify-between p-6 sm:p-8"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E7B882]/40 bg-[#E7B882]/15 text-[#FFE3C2]">
                      <MessageIcon className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="text-lg font-semibold text-white">{plan.name}</h3>
                    </div>
                  </div>
                  {plan.badge && (
                    <span className="rounded-full border border-[#E7B882]/50 bg-[#E7B882]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#FFE3C2]">
                      {plan.badge}
                    </span>
                  )}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center rounded-full border border-[#E7B882]/35 bg-[#E7B882]/10 px-4 py-1.5 text-sm font-semibold tracking-wide text-[#FFE3C2]">
                    {plan.badge || 'Coming Soon'}
                  </span>
                </div>

                {plan.tagline && (
                  <p className="mt-4 text-sm leading-relaxed text-zinc-300">{plan.tagline}</p>
                )}

                <ul className="mt-6 space-y-2.5 text-sm text-zinc-200">
                  {(plan.features || []).map((feat) => (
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
                  {plan.name} — {plan.badge || 'Coming Soon'}
                </button>
              </div>
            </GlowCard>
          );
        }

        return (
          <GlowCard
            key={plan.planCode || plan.name || idx}
            variantIdx={idx}
            innerClassName="flex flex-col justify-between p-6 sm:p-8"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#F25E18]/45 bg-[#F25E18]/15 text-[#FF9B66]">
                    <ZapIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold text-white">{plan.name}</h3>
                  </div>
                </div>
                {(isPlanActive || plan.badge) && (
                  <span
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wide ${
                      isPlanActive
                        ? 'border-[#E7B882]/35 bg-[#E7B882]/15 text-[#FFE3C2]'
                        : 'border-[#FF8A4C]/45 bg-[#F25E18]/20 text-[#FFB380]'
                    }`}
                  >
                    {isPlanActive ? 'Active Plan' : plan.badge}
                  </span>
                )}
              </div>

              {formattedPrice && (
                <div className="mt-6 flex items-baseline gap-2">
                  <span className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                    {formattedPrice}
                  </span>
                  <span className="text-sm text-zinc-400">/ {intervalText}</span>
                </div>
              )}

              {plan.tagline && (
                <p className="mt-3 text-sm leading-relaxed text-zinc-300">{plan.tagline}</p>
              )}

              <ul className="mt-6 space-y-2.5 text-sm text-zinc-200">
                {(plan.features || []).map((feat) => (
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
                  onClick={() => handleSelect?.(plan)}
                  className="w-full rounded-full bg-[#F25E18] px-5 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(242,94,24,0.7)] transition-all hover:bg-[#FF6D29]"
                >
                  {formattedPrice
                    ? `Start ${plan.name} Plan — ${formattedPrice}/${shortInterval}`
                    : `Start ${plan.name} Plan`}
                </button>
              ) : isPlanActive ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#FFE3C2]">
                    <ShieldIcon className="h-4 w-4 text-[#FF8A4C]" />
                    Active {periodEndLabel ? `until ${periodEndLabel}` : ''}
                  </span>
                  {canManageBilling && !subscription?.autoRenew && formattedPrice && (
                    <button
                      type="button"
                      disabled={busy || !gatewayConfigured}
                      onClick={() => handleSelect?.(plan)}
                      className={secondaryBtnClass}
                    >
                      {busy ? 'Processing...' : `Renew (${formattedPrice})`}
                    </button>
                  )}
                </div>
              ) : canManageBilling ? (
                <button
                  type="button"
                  disabled={busy || !gatewayConfigured}
                  onClick={() => handleSelect?.(plan)}
                  className={`${primaryBtnClass} w-full py-3 text-sm shadow-[0_12px_28px_-10px_rgba(242,94,24,0.65)]`}
                >
                  {!gatewayConfigured
                    ? 'Online Checkout Temporarily Unavailable'
                    : busy
                      ? 'Preparing Razorpay Checkout...'
                      : formattedPrice
                        ? `Pay ${formattedPrice} & Activate ${plan.name}`
                        : `Activate ${plan.name}`}
                </button>
              ) : (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                  Ask your gym Owner or Admin to activate the {plan.name} plan
                  {formattedPrice ? ` (${formattedPrice}/${shortInterval})` : ''}.
                </p>
              )}
            </div>
          </GlowCard>
        );
      })}
    </div>
  );
}
