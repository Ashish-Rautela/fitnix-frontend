import { useEffect, useRef, useState } from 'react';
import { listMembers, listPlans } from '../api/members.js';
import {
  cancelSaasSubscription,
  createIdempotencyKey,
  createSaasCheckout,
  formatInr,
  getBillingOverview,
  listMemberPayments,
  loadRazorpayCheckoutScript,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
  recordMemberPayment,
  SAAS_PLANS_FALLBACK,
  verifySaasPayment,
  voidMemberPayment,
} from '../api/payments.js';
import {
  CreditCardIcon,
  ReceiptIcon,
  ShieldIcon,
  TrendingUpIcon,
  WalletIcon,
} from '../components/Icons.jsx';
import { formatMoney } from '../components/PlansSection.jsx';
import SubscriptionPlansGrid from '../components/SubscriptionPlansGrid.jsx';
import {
  Alert,
  Field,
  GlowCard,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  StatusBadge,
} from '../components/ui.jsx';

const MEMBER_WRITE_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', 'STAFF']);
const MEMBER_ADMIN_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER']);

function formatDateLabel(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function emptyFeeForm(defaultCurrency = 'INR') {
  return {
    memberId: '',
    planId: '',
    amount: '',
    currency: defaultCurrency || 'INR',
    paymentMethod: 'UPI',
    paymentType: 'MEMBERSHIP_FEE',
    paidAt: new Date().toISOString().slice(0, 10),
    referenceNumber: '',
    notes: '',
  };
}

const PAGE_LABELS = {
  dashboard: 'Business Dashboard',
  members: 'Members & Plans',
  attendance: 'Attendance & QR',
  leads: 'Leads CRM',
  staff: 'Staff Directory',
};

export default function BillingPage({
  idToken,
  activeGym,
  billingOverview = null,
  paywallMode = false,
  blockedPage = '',
  onBillingUpdated,
  onOpenAccount,
  onSessionExpired,
}) {
  const gymId = activeGym?.gymId;
  const role = billingOverview?.role || activeGym?.role || '';
  const canManageBilling = billingOverview?.canManageBilling ?? (role === 'OWNER' || role === 'ADMIN');
  const canWriteFee = MEMBER_WRITE_ROLES.has(role);
  const canVoidFee = MEMBER_ADMIN_ROLES.has(role);
  const gymCurrency = activeGym?.currency || 'INR';

  const [overview, setOverview] = useState(billingOverview);
  const [loadingOverview, setLoadingOverview] = useState(!billingOverview && Boolean(gymId));
  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const [feePayments, setFeePayments] = useState([]);
  const [feeSummary, setFeeSummary] = useState(null);
  const [feeNextToken, setFeeNextToken] = useState(null);
  const [loadingFees, setLoadingFees] = useState(false);
  const [loadingMoreFees, setLoadingMoreFees] = useState(false);
  const [feeFilterMemberId, setFeeFilterMemberId] = useState('');
  const [feeFilterStatus, setFeeFilterStatus] = useState('');

  const [members, setMembers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [showFeeForm, setShowFeeForm] = useState(false);
  const [feeForm, setFeeForm] = useState(() => emptyFeeForm(gymCurrency));
  const [feeSubmitKey, setFeeSubmitKey] = useState(() => createIdempotencyKey('mpay'));
  const [submittingFee, setSubmittingFee] = useState(false);

  const [voidTargetId, setVoidTargetId] = useState('');
  const [voidReason, setVoidReason] = useState('Duplicate or incorrect entry');
  const [voidingId, setVoidingId] = useState('');

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Stable key across checkout retries for the current unpaid attempt
  const checkoutKeyRef = useRef(createIdempotencyKey('chk'));

  useEffect(() => {
    if (billingOverview) {
      setOverview(billingOverview);
    }
  }, [billingOverview]);

  async function refreshOverview() {
    if (!gymId) return null;
    setLoadingOverview(true);
    try {
      const data = await getBillingOverview(idToken, gymId);
      setOverview(data);
      onBillingUpdated?.(data);
      return data;
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return null;
      }
      setError(err?.message || 'Unable to load billing status.');
      return null;
    } finally {
      setLoadingOverview(false);
    }
  }

  async function loadMemberLedger({ append = false, cursor = null, memberId = feeFilterMemberId, status = feeFilterStatus } = {}) {
    if (!gymId) return;
    if (append) setLoadingMoreFees(true);
    else setLoadingFees(true);
    try {
      const data = await listMemberPayments(idToken, gymId, {
        memberId: memberId || undefined,
        status: status || undefined,
        limit: 25,
        nextToken: cursor || undefined,
      });
      const incoming = data?.payments || [];
      setFeePayments((prev) => (append ? [...prev, ...incoming] : incoming));
      setFeeSummary(data?.summary || null);
      setFeeNextToken(data?.nextToken || null);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      if (err?.status === 402) {
        await refreshOverview();
        return;
      }
      setError(err?.message || 'Unable to load member fee payments.');
    } finally {
      setLoadingFees(false);
      setLoadingMoreFees(false);
    }
  }

  async function loadMembersAndPlans() {
    if (!gymId) return;
    try {
      const [mRes, pRes] = await Promise.all([
        listMembers(idToken, gymId, { limit: 100 }),
        listPlans(idToken, gymId, { includeInactive: false }),
      ]);
      setMembers(mRes?.members || []);
      setPlans(pRes?.plans || []);
    } catch {
      // Non-fatal helper lookup
    }
  }

  const hasActiveAccess = Boolean(overview?.subscription?.hasActiveAccess);

  useEffect(() => {
    if (!gymId) return;
    if (!overview) {
      refreshOverview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gymId]);

  useEffect(() => {
    if (!gymId || !hasActiveAccess) return;
    loadMemberLedger({ append: false, memberId: feeFilterMemberId, status: feeFilterStatus });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gymId, hasActiveAccess, feeFilterMemberId, feeFilterStatus]);

  useEffect(() => {
    if (!gymId || !hasActiveAccess) return;
    loadMembersAndPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gymId, hasActiveAccess]);

  async function handleStartBasicCheckout() {
    if (!gymId || paying || verifying) return;
    setError('');
    setNotice('');
    setPaying(true);

    try {
      const [{ checkout }, Razorpay] = await Promise.all([
        createSaasCheckout(idToken, gymId, {
          planCode: 'BASIC',
          billingType: 'AUTO',
          idempotencyKey: checkoutKeyRef.current,
        }),
        loadRazorpayCheckoutScript(),
      ]);

      const rzpOptions = {
        key: checkout.keyId,
        name: 'Fitnix',
        description: checkout.description || 'Fitnix Basic Plan (₹499/month)',
        ...(checkout.mode === 'SUBSCRIPTION'
          ? { subscription_id: checkout.razorpaySubscriptionId }
          : {
              order_id: checkout.razorpayOrderId,
              amount: checkout.amountPaise,
              currency: checkout.currency || 'INR',
            }),
        prefill: checkout.prefill || {},
        notes: checkout.notes || { gymId },
        theme: { color: '#F25E18' },
        modal: {
          ondismiss: () => {
            setPaying(false);
            setNotice('Razorpay checkout closed. No payment was captured — click Activate when ready.');
          },
        },
        handler: async (rpResponse) => {
          setPaying(false);
          setVerifying(true);
          setError('');
          setNotice('Verifying payment signature with Razorpay...');
          try {
            const verifyKey = `verify-${rpResponse?.razorpay_payment_id || createIdempotencyKey('ver')}`;
            await verifySaasPayment(
              idToken,
              gymId,
              {
                checkoutId: checkout.checkoutId,
                razorpayPaymentId: rpResponse.razorpay_payment_id,
                razorpayOrderId: rpResponse.razorpay_order_id,
                razorpaySubscriptionId: rpResponse.razorpay_subscription_id,
                razorpaySignature: rpResponse.razorpay_signature,
              },
              { idempotencyKey: verifyKey }
            );
            checkoutKeyRef.current = createIdempotencyKey('chk');
            await refreshOverview();
            setNotice('Payment verified! Fitnix Basic (₹499/mo) is now active and your workspace is unlocked.');
          } catch (verifyErr) {
            if (verifyErr?.status === 401) {
              onSessionExpired();
              return;
            }
            setError(
              verifyErr?.message ||
                'Payment completed on Razorpay, but verification encountered an error. Click Refresh Status cleanly to sync.'
            );
          } finally {
            setVerifying(false);
          }
        },
      };

      const rzp = new Razorpay(rzpOptions);
      rzp.on('payment.failed', (resp) => {
        setPaying(false);
        const msg = resp?.error?.description || 'Payment failed in Razorpay checkout.';
        setError(msg);
      });
      rzp.open();
    } catch (err) {
      setPaying(false);
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      if (err?.code === 'SUBSCRIPTION_ALREADY_ACTIVE') {
        await refreshOverview();
        setNotice(err.message);
        return;
      }
      setError(err?.message || 'Unable to start Razorpay checkout.');
    }
  }

  async function handleCancelRenewal() {
    if (!gymId || cancelling) return;
    setError('');
    setNotice('');
    setCancelling(true);
    try {
      await cancelSaasSubscription(idToken, gymId, {
        idempotencyKey: createIdempotencyKey('cancel'),
      });
      setConfirmCancel(false);
      await refreshOverview();
      setNotice('Auto-renewal cancelled. Your Basic plan stays active until the end of the current period.');
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to cancel auto-renewal.');
    } finally {
      setCancelling(false);
    }
  }

  function handleSelectFeePlan(planId) {
    const selectedPlan = plans.find((p) => p.planId === planId);
    setFeeForm((prev) => ({
      ...prev,
      planId,
      ...(selectedPlan
        ? {
            amount: String(selectedPlan.price ?? prev.amount),
            currency: selectedPlan.currency || prev.currency,
          }
        : {}),
    }));
  }

  async function handleRecordMemberPayment(event) {
    event.preventDefault();
    if (!gymId || submittingFee) return;
    setError('');
    setNotice('');
    setSubmittingFee(true);

    try {
      const res = await recordMemberPayment(idToken, gymId, feeForm, {
        idempotencyKey: feeSubmitKey,
      });
      setFeeForm(emptyFeeForm(gymCurrency));
      setFeeSubmitKey(createIdempotencyKey('mpay'));
      setShowFeeForm(false);
      setNotice(
        `Recorded ${formatMoney(res?.payment?.amount, res?.payment?.currency)} payment for ${
          res?.payment?.memberName || 'member'
        }.`
      );
      await loadMemberLedger({ append: false });
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to record member payment.');
    } finally {
      setSubmittingFee(false);
    }
  }

  async function handleVoidPayment(paymentId) {
    if (!gymId || voidingId) return;
    setError('');
    setNotice('');
    setVoidingId(paymentId);
    try {
      await voidMemberPayment(idToken, gymId, paymentId, {
        reason: voidReason,
        idempotencyKey: createIdempotencyKey(`void-${paymentId.slice(0, 8)}`),
      });
      setVoidTargetId('');
      setNotice('Member payment record marked VOIDED cleanly.');
      await loadMemberLedger({ append: false });
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to void payment.');
    } finally {
      setVoidingId('');
    }
  }

  if (!gymId) {
    return (
      <div className="rounded-2xl border border-white/12 bg-[#111116] p-6">
        <Alert type="error">No active gym selected. Create or join a gym in Gym &amp; Account.</Alert>
      </div>
    );
  }

  const sub = overview?.subscription;
  const saasPayments = overview?.payments || [];
  const catalogPlans = overview?.plans || SAAS_PLANS_FALLBACK;
  const basicCatalogPlan = catalogPlans.find((p) => p.planCode === 'BASIC') || SAAS_PLANS_FALLBACK[0];
  const basicPriceInr = basicCatalogPlan?.priceInr ?? 499;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header / Paywall Hero */}
      {paywallMode && !hasActiveAccess ? (
        <section className="relative overflow-hidden rounded-3xl border border-[#F25E18]/45 bg-[#140B07] p-6 sm:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-[#F25E18]/25 blur-3xl"
          />
          <div className="relative z-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#F25E18]/45 bg-[#F25E18]/20 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#FFB380]">
                  Subscription Required
                </span>
                {blockedPage && PAGE_LABELS[blockedPage] && (
                  <span className="rounded-full border border-white/15 bg-white/5 px-3 py-0.5 text-[11px] text-zinc-300">
                    Locked: {PAGE_LABELS[blockedPage]}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                Activate Fitnix Basic to unlock {activeGym?.gymName || 'your gym'}
              </h1>
              <p className="max-w-2xl text-sm text-zinc-300">
                Dashboard analytics, member profiles, QR check-ins, CRM leads, and staff management require an active{' '}
                <strong className="text-white">Basic ({formatInr(basicPriceInr)}/month)</strong> plan via Razorpay.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={refreshOverview}
                disabled={loadingOverview || verifying}
                className={secondaryBtnClass}
              >
                {loadingOverview ? 'Checking...' : 'Refresh status'}
              </button>
              {onOpenAccount && (
                <button type="button" onClick={onOpenAccount} className={secondaryBtnClass}>
                  Gym &amp; Account
                </button>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/12 bg-[#111116] p-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-white">
                Billing &amp; Payments
              </h1>
              <StatusBadge value={sub?.status || 'NONE'} />
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {activeGym?.gymName}
              {sub?.hasActiveAccess && sub?.currentPeriodEnd
                ? ` · Basic active through ${formatDateLabel(sub.currentPeriodEnd)}`
                : ` · Activate Basic (${formatInr(basicPriceInr)}/mo) to unlock all workspace tools`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sub?.hasActiveAccess && sub?.autoRenew && canManageBilling && (
              <>
                {confirmCancel ? (
                  <div className="flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1">
                    <span className="text-xs text-amber-200">Cancel auto-renew?</span>
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={handleCancelRenewal}
                      className="text-xs font-semibold text-white underline"
                    >
                      {cancelling ? 'Cancelling...' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="text-xs text-zinc-300 hover:text-white"
                    >
                      Keep
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(true)}
                    className={secondaryBtnClass}
                  >
                    Cancel renewal
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={refreshOverview}
              disabled={loadingOverview || verifying}
              className={secondaryBtnClass}
            >
              {loadingOverview ? 'Refreshing...' : 'Refresh status'}
            </button>
          </div>
        </section>
      )}

      <Alert type="success">{notice}</Alert>
      <Alert type="error">{error}</Alert>

      {verifying && (
        <div className="rounded-2xl border border-[#F25E18]/40 bg-[#F25E18]/10 px-4 py-3 text-sm text-[#FFB380]">
          Verifying cryptographic signature and locking subscription transaction cleanly...
        </div>
      )}

      {overview && !overview.gatewayConfigured && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          Razorpay API keys are not configured on the backend yet. Add{' '}
          <code className="text-white">RAZORPAY_KEY_ID</code>,{' '}
          <code className="text-white">RAZORPAY_KEY_SECRET</code> (and optional{' '}
          <code className="text-white">RAZORPAY_BASIC_PLAN_ID</code> /{' '}
          <code className="text-white">RAZORPAY_WEBHOOK_SECRET</code>) to GitHub Actions secrets and redeploy{' '}
          <code className="text-white">paymentservice</code>.
        </div>
      )}

      {/* Plans Showcase & Checkout */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">Fitnix Platform Plans</h2>
            <p className="text-xs text-zinc-400">
              Start on Basic at {formatInr(basicPriceInr)}/month. WhatsApp &amp; automation tools launch soon in Premium.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-[11px] text-zinc-300">
            <ShieldIcon className="h-3.5 w-3.5 text-[#FF8A4C]" />
            Razorpay Secured · ACID &amp; Idempotent
          </span>
        </div>

        <SubscriptionPlansGrid
          plans={catalogPlans}
          mode="billing"
          subscription={sub}
          canManageBilling={canManageBilling}
          gatewayConfigured={Boolean(overview?.gatewayConfigured ?? true)}
          busy={paying || verifying}
          onSelectBasic={handleStartBasicCheckout}
        />
      </section>

      {/* Platform SaaS Billing Receipts */}
      <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Platform Subscription Invoices</h2>
            <p className="text-xs text-zinc-400">
              Immutable Razorpay payment receipts for {activeGym?.gymName}
            </p>
          </div>
          <ReceiptIcon className="h-5 w-5 text-[#FF8A4C]" />
        </div>

        {saasPayments.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-[#0B0B0F] p-4 text-xs text-zinc-400">
            No platform subscription payments recorded yet.
          </p>
        ) : (
          <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#0B0B0F]">
            {saasPayments.map((item) => (
              <li
                key={item.paymentId}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-sm"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-white">
                      {item.planName || 'Basic'} Plan
                    </span>
                    <StatusBadge value={item.status} />
                    {item.method && (
                      <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] uppercase text-zinc-300">
                        {item.method}
                      </span>
                    )}
                  </div>
                  <p className="break-all text-xs text-zinc-400">
                    {item.receiptNumber ? `${item.receiptNumber} · ` : ''}
                    {item.paymentId}
                    {item.periodStart && item.periodEnd
                      ? ` · ${formatDateLabel(item.periodStart)} – ${formatDateLabel(item.periodEnd)}`
                      : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-[#FFB380]">
                    {formatInr(item.amount ?? 499)}
                  </p>
                  <p className="text-[11px] text-zinc-400">{formatDateLabel(item.paidAt)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Gym Member Fee Payments Ledger (Unlocked when Basic subscription is active) */}
      {hasActiveAccess && (
        <section className="space-y-5 border-t border-white/10 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#111116] p-4 sm:px-6 sm:py-5">
            <div>
              <h2 className="text-lg font-semibold text-white">Member Fee Collection Ledger</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Record UPI, Cash, Card, or Razorpay membership fee payments with idempotent audit logs.
              </p>
            </div>
            {canWriteFee && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setShowFeeForm((v) => !v);
                }}
                className={primaryBtnClass}
              >
                {showFeeForm ? 'Close form' : 'Record fee payment'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <GlowCard variantIdx={0} innerClassName="p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Collected This Month
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-white">
                    {formatMoney(
                      feeSummary?.collectedThisMonth ?? 0,
                      feeSummary?.currency || gymCurrency
                    )}
                  </p>
                  <p className="mt-1 text-xs text-zinc-300">Current calendar month</p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06]">
                  <WalletIcon className="h-4 w-4 text-[#FF8A4C]" />
                </span>
              </div>
            </GlowCard>

            <GlowCard variantIdx={1} innerClassName="p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Listed Total
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-white">
                    {formatMoney(
                      feeSummary?.collectedTotal ?? 0,
                      feeSummary?.currency || gymCurrency
                    )}
                  </p>
                  <p className="mt-1 text-xs text-zinc-300">
                    {feeSummary?.capturedCount ?? 0} captured entries
                  </p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06]">
                  <TrendingUpIcon className="h-4 w-4 text-[#E7B882]" />
                </span>
              </div>
            </GlowCard>

            <GlowCard variantIdx={2} innerClassName="p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Audit Integrity
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-white">
                    {feeSummary?.voidedCount ?? 0} Voided
                  </p>
                  <p className="mt-1 text-xs text-zinc-300">Immutable ledger trail</p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06]">
                  <CreditCardIcon className="h-4 w-4 text-[#FF996B]" />
                </span>
              </div>
            </GlowCard>
          </div>

          {showFeeForm && canWriteFee && (
            <form
              onSubmit={handleRecordMemberPayment}
              className="rounded-2xl border border-[#F25E18]/35 bg-[#16161C] p-4 space-y-4 sm:p-6"
            >
              <h3 className="text-sm font-semibold text-white">Record Member Fee Payment</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field id="fee-member" label="Member *">
                  <select
                    id="fee-member"
                    required
                    value={feeForm.memberId}
                    onChange={(e) => setFeeForm((p) => ({ ...p, memberId: e.target.value }))}
                    className={inputClass}
                  >
                    <option value="">Select member...</option>
                    {members.map((m) => (
                      <option key={m.memberId} value={m.memberId}>
                        {m.fullName} ({m.phone})
                      </option>
                    ))}
                  </select>
                </Field>

                <Field id="fee-plan" label="Membership plan (optional auto-fill)">
                  <select
                    id="fee-plan"
                    value={feeForm.planId}
                    onChange={(e) => handleSelectFeePlan(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Custom / no specific plan</option>
                    {plans.map((plan) => (
                      <option key={plan.planId} value={plan.planId}>
                        {plan.name} ({formatMoney(plan.price, plan.currency)})
                      </option>
                    ))}
                  </select>
                </Field>

                <Field id="fee-amount" label={`Amount (${feeForm.currency}) *`}>
                  <input
                    id="fee-amount"
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={feeForm.amount}
                    onChange={(e) => setFeeForm((p) => ({ ...p, amount: e.target.value }))}
                    placeholder="1500"
                    className={inputClass}
                  />
                </Field>

                <Field id="fee-method" label="Payment method">
                  <select
                    id="fee-method"
                    value={feeForm.paymentMethod}
                    onChange={(e) => setFeeForm((p) => ({ ...p, paymentMethod: e.target.value }))}
                    className={inputClass}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field id="fee-type" label="Payment type">
                  <select
                    id="fee-type"
                    value={feeForm.paymentType}
                    onChange={(e) => setFeeForm((p) => ({ ...p, paymentType: e.target.value }))}
                    className={inputClass}
                  >
                    {PAYMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field id="fee-date" label="Payment date">
                  <input
                    id="fee-date"
                    type="date"
                    value={feeForm.paidAt}
                    onChange={(e) => setFeeForm((p) => ({ ...p, paidAt: e.target.value }))}
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field id="fee-ref" label="UPI / Transaction reference (optional)">
                  <input
                    id="fee-ref"
                    type="text"
                    maxLength={120}
                    value={feeForm.referenceNumber}
                    onChange={(e) => setFeeForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                    placeholder="UTR / Receipt #"
                    className={inputClass}
                  />
                </Field>

                <Field id="fee-notes" label="Notes (optional)">
                  <input
                    id="fee-notes"
                    type="text"
                    maxLength={500}
                    value={feeForm.notes}
                    onChange={(e) => setFeeForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Quarterly renewal paid at front desk"
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowFeeForm(false)}
                  className={secondaryBtnClass}
                >
                  Cancel
                </button>
                <button type="submit" disabled={submittingFee} className={primaryBtnClass}>
                  {submittingFee ? 'Recording...' : 'Save payment entry'}
                </button>
              </div>
            </form>
          )}

          {/* Filters + Fee Ledger List */}
          <div className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-6">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[12rem] flex-1">
                <label htmlFor="filter-fee-member" className="block text-xs text-zinc-400">
                  Filter by member
                </label>
                <select
                  id="filter-fee-member"
                  value={feeFilterMemberId}
                  onChange={(e) => setFeeFilterMemberId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">All members</option>
                  {members.map((m) => (
                    <option key={m.memberId} value={m.memberId}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="w-full sm:w-44">
                <label htmlFor="filter-fee-status" className="block text-xs text-zinc-400">
                  Status
                </label>
                <select
                  id="filter-fee-status"
                  value={feeFilterStatus}
                  onChange={(e) => setFeeFilterStatus(e.target.value)}
                  className={inputClass}
                >
                  <option value="">All statuses</option>
                  {PAYMENT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => loadMemberLedger({ append: false })}
                disabled={loadingFees}
                className={secondaryBtnClass}
              >
                {loadingFees ? 'Loading...' : 'Refresh'}
              </button>
            </div>

            {loadingFees && feePayments.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-[#0B0B0F] p-4 text-xs text-zinc-400">
                Loading member fee ledger...
              </p>
            ) : feePayments.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-[#0B0B0F] p-4 text-xs text-zinc-400">
                No member fee payments recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#0B0B0F]">
                {feePayments.map((entry) => (
                  <li key={entry.paymentId} className="space-y-2 px-4 py-3.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-white">
                            {entry.memberName || entry.memberId}
                          </span>
                          <StatusBadge value={entry.status} />
                          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300">
                            {entry.paymentMethod} · {(entry.paymentType || '').replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400">
                          {formatDateLabel(entry.paidAt)}
                          {entry.planName ? ` · ${entry.planName}` : ''}
                          {entry.referenceNumber ? ` · Ref: ${entry.referenceNumber}` : ''}
                          {entry.notes ? ` · ${entry.notes}` : ''}
                        </p>
                        {entry.status === 'VOIDED' && entry.voidReason && (
                          <p className="text-xs text-red-300/90">Void reason: {entry.voidReason}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`font-semibold ${
                            entry.status === 'VOIDED'
                              ? 'line-through text-zinc-500'
                              : 'text-[#FFB380]'
                          }`}
                        >
                          {formatMoney(entry.amount, entry.currency)}
                        </span>
                        {canVoidFee && entry.status === 'CAPTURED' && (
                          <button
                            type="button"
                            onClick={() =>
                              setVoidTargetId((cur) =>
                                cur === entry.paymentId ? '' : entry.paymentId
                              )
                            }
                            className="text-xs text-zinc-400 hover:text-red-300"
                          >
                            Void
                          </button>
                        )}
                      </div>
                    </div>

                    {voidTargetId === entry.paymentId && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs">
                        <input
                          type="text"
                          value={voidReason}
                          onChange={(e) => setVoidReason(e.target.value)}
                          placeholder="Reason for voiding"
                          className="min-w-[12rem] flex-1 rounded-md border border-white/15 bg-[#16161C] px-2.5 py-1 text-white focus:border-[#F25E18] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={voidingId === entry.paymentId}
                          onClick={() => handleVoidPayment(entry.paymentId)}
                          className="rounded-full bg-red-500/80 px-3 py-1 font-semibold text-white hover:bg-red-500"
                        >
                          {voidingId === entry.paymentId ? 'Voiding...' : 'Confirm void'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoidTargetId('')}
                          className="px-2 py-1 text-zinc-300 hover:text-white"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {feeNextToken && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMoreFees}
                  onClick={() => loadMemberLedger({ append: true, cursor: feeNextToken })}
                  className={secondaryBtnClass}
                >
                  {loadingMoreFees ? 'Loading more...' : 'Load older payments'}
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
