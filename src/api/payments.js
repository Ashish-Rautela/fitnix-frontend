import { apiRequest, AuthError, getDefaultStorage } from './auth.js';
import {
  assertAuth,
  assertAuthAndGym,
  trimStr,
  validateIsoDateInput,
} from './validators.js';

export const BILLING_CACHE_STORAGE_KEY = 'deadlift.billing.status.v1';
export const BILLING_CACHE_TTL_MS = 3 * 60 * 60 * 1000;

function isCachedPeriodExpired(data, nowMs) {
  const sub = data?.subscription;
  if (!sub?.hasActiveAccess || !sub?.currentPeriodEnd) return false;
  const endMs = Date.parse(sub.currentPeriodEnd);
  return Number.isFinite(endMs) && endMs <= nowMs;
}

export function loadStoredBillingStatus(
  gymId,
  { ttlMs = BILLING_CACHE_TTL_MS, nowMs = Date.now(), storage = getDefaultStorage() } = {}
) {
  const cleanGymId = trimStr(gymId);
  if (!cleanGymId || !storage) return null;
  try {
    const raw = storage.getItem(BILLING_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    const entry = map?.[cleanGymId];
    if (!entry?.data || !Number.isFinite(entry.fetchedAt)) return null;
    if (isCachedPeriodExpired(entry.data, nowMs)) {
      return null;
    }
    const ageMs = nowMs - entry.fetchedAt;
    return {
      data: entry.data,
      fetchedAt: entry.fetchedAt,
      isFresh: ageMs >= 0 && ageMs < ttlMs,
    };
  } catch {
    return null;
  }
}

export function saveStoredBillingStatus(
  gymId,
  data,
  { nowMs = Date.now(), storage = getDefaultStorage() } = {}
) {
  if (!storage) return;
  try {
    const cleanGymId = trimStr(gymId);
    if (!cleanGymId) {
      if (!data) storage.removeItem(BILLING_CACHE_STORAGE_KEY);
      return;
    }
    let map = {};
    try {
      const existing = storage.getItem(BILLING_CACHE_STORAGE_KEY);
      if (existing) map = JSON.parse(existing) || {};
    } catch {
      map = {};
    }
    if (!data) {
      delete map[cleanGymId];
    } else {
      map[cleanGymId] = { data, fetchedAt: nowMs };
    }
    if (Object.keys(map).length === 0) {
      storage.removeItem(BILLING_CACHE_STORAGE_KEY);
    } else {
      storage.setItem(BILLING_CACHE_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage quota or private mode failures.
  }
}

export const PAYMENT_METHODS = ['UPI', 'CASH', 'CARD', 'BANK_TRANSFER', 'RAZORPAY', 'OTHER'];
export const PAYMENT_TYPES = [
  'MEMBERSHIP_FEE',
  'RENEWAL',
  'PERSONAL_TRAINING',
  'REGISTRATION',
  'OTHER',
];
export const PAYMENT_STATUSES = ['CAPTURED', 'VOIDED'];

export const SAAS_PLANS_FALLBACK = [
  {
    planCode: 'BASIC',
    name: 'Basic',
    tagline: 'Everything your gym needs to operate digitally in one workspace',
    priceInr: 499,
    amountPaise: 49900,
    currency: 'INR',
    billingPeriodDays: 30,
    intervalLabel: 'month',
    purchasable: true,
    comingSoon: false,
    badge: 'Most Popular',
    features: [
      'Unlimited members, plans & renewal tracking',
      'Permanent gym QR check-in & manual attendance',
      'Staff directory, invites & attendance tracking',
      'CRM leads pipeline & 1-click member conversion',
      'Business analytics dashboard & member fee ledger',
    ],
  },
  {
    planCode: 'PREMIUM',
    name: 'Premium',
    tagline: 'Automated WhatsApp messaging, branded mobile apps & growth automation',
    priceInr: null,
    amountPaise: null,
    currency: null,
    billingPeriodDays: null,
    intervalLabel: null,
    purchasable: false,
    comingSoon: true,
    badge: 'Coming Soon',
    features: [
      'WhatsApp Automation (expiry alerts, dues & digital receipts)',
      'Dedicated Android & iOS Mobile Apps for owners & members',
      'Automated Lead Follow-ups & Smart Retention Campaigns',
      'Priority Onboarding & Dedicated Growth Support',
    ],
  },
];

let razorpayScriptPromise = null;

export function createIdempotencyKey(prefix = 'pay') {
  const safePrefix = String(prefix || 'pay').replace(/[^A-Za-z0-9_.:-]/g, '-').slice(0, 24);
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${safePrefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${safePrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatInr(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—';
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(Number(amount));
  } catch {
    return `₹${amount}`;
  }
}

export function loadRazorpayCheckoutScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new AuthError('Razorpay checkout requires a browser environment.', { code: 'BROWSER_REQUIRED' }));
  }
  if (typeof window.Razorpay === 'function') {
    return Promise.resolve(window.Razorpay);
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existing) {
      existing.addEventListener('load', () => {
        if (typeof window.Razorpay === 'function') resolve(window.Razorpay);
        else reject(new AuthError('Razorpay SDK loaded without Razorpay constructor.', { code: 'GATEWAY_LOAD_ERROR' }));
      });
      existing.addEventListener('error', () => {
        razorpayScriptPromise = null;
        reject(new AuthError('Unable to load Razorpay Checkout script. Check your network or ad blocker.', { code: 'GATEWAY_LOAD_ERROR' }));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpayCheckout = 'true';
    script.onload = () => {
      if (typeof window.Razorpay === 'function') {
        resolve(window.Razorpay);
      } else {
        razorpayScriptPromise = null;
        reject(new AuthError('Razorpay Checkout SDK failed to initialize.', { code: 'GATEWAY_LOAD_ERROR' }));
      }
    };
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(
        new AuthError(
          'Unable to load Razorpay Checkout script. Check your internet connection or disable script blockers.',
          { code: 'GATEWAY_LOAD_ERROR' }
        )
      );
    };
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

async function paymentRequest(path, options = {}) {
  try {
    return await apiRequest(path, {
      networkErrorMessage:
        'Unable to reach the payment service. Check your internet connection and try again.',
      ...options,
    });
  } catch (err) {
    if (err?.code === 'PAYMENT_GATEWAY_NOT_CONFIGURED') {
      throw new AuthError(
        'Online payments are temporarily unavailable. Please try again later or contact support.',
        { status: err.status || 503, code: err.code }
      );
    }
    throw err;
  }
}

const PUBLIC_PLANS_CACHE_TTL_MS = 15 * 60 * 1000;
let publicPlansCache = null;
let publicPlansInflight = null;

export async function getPublicPlans(options = {}) {
  const { useCache, ...requestOptions } = options;
  const shouldCache = useCache ?? (!requestOptions.config && !requestOptions.fetchImpl && !requestOptions.signal);
  if (shouldCache) {
    if (publicPlansCache && Date.now() - publicPlansCache.fetchedAt < PUBLIC_PLANS_CACHE_TTL_MS) {
      return publicPlansCache.plans;
    }
    if (publicPlansInflight) {
      return publicPlansInflight;
    }
  }

  const requestPromise = paymentRequest('/billing/plans', {
    method: 'GET',
    ...requestOptions,
  }).then(({ data }) => {
    const plans = data?.plans || SAAS_PLANS_FALLBACK;
    if (shouldCache) {
      publicPlansCache = { plans, fetchedAt: Date.now() };
    }
    return plans;
  });

  if (!shouldCache) {
    return requestPromise;
  }

  publicPlansInflight = requestPromise.finally(() => {
    publicPlansInflight = null;
  });
  return publicPlansInflight;
}

export async function getBillingOverview(token, gymId, options = {}) {
  assertAuthAndGym(token, gymId);
  const { data } = await paymentRequest(`/gyms/${encodeURIComponent(gymId)}/billing`, {
    method: 'GET',
    token,
    ...options,
  });
  return data;
}

export async function createSaasCheckout(
  token,
  gymId,
  { planCode = 'BASIC', billingType = 'AUTO', idempotencyKey } = {},
  options = {}
) {
  assertAuthAndGym(token, gymId);
  const normalizedPlan = trimStr(planCode).toUpperCase();
  if (normalizedPlan === 'PREMIUM') {
    throw new AuthError(
      'Deadlift Premium (WhatsApp & mobile automation) is coming soon and cannot be purchased yet.',
      { code: 'PLAN_COMING_SOON' }
    );
  }
  if (normalizedPlan !== 'BASIC') {
    throw new AuthError('Unsupported planCode.', { code: 'INVALID_INPUT' });
  }
  const key = trimStr(idempotencyKey) || createIdempotencyKey('chk');
  const { data } = await paymentRequest(`/gyms/${encodeURIComponent(gymId)}/billing/checkout`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': key },
    body: {
      planCode: normalizedPlan,
      billingType: trimStr(billingType).toUpperCase() || 'AUTO',
      idempotencyKey: key,
    },
    ...options,
  });
  return data;
}

export async function verifySaasPayment(
  token,
  gymId,
  payload = {},
  { idempotencyKey } = {},
  options = {}
) {
  assertAuthAndGym(token, gymId);
  const razorpayPaymentId = trimStr(payload.razorpayPaymentId || payload.razorpay_payment_id);
  const razorpayOrderId = trimStr(payload.razorpayOrderId || payload.razorpay_order_id);
  const razorpaySubscriptionId = trimStr(
    payload.razorpaySubscriptionId || payload.razorpay_subscription_id
  );
  const razorpaySignature = trimStr(payload.razorpaySignature || payload.razorpay_signature);
  const checkoutId = trimStr(payload.checkoutId);

  if (!razorpayPaymentId || !razorpaySignature || (!razorpayOrderId && !razorpaySubscriptionId)) {
    throw new AuthError('Razorpay payment verification parameters are incomplete.', {
      code: 'INVALID_INPUT',
    });
  }

  const key = trimStr(idempotencyKey) || createIdempotencyKey(`ver-${razorpayPaymentId.slice(-8)}`);
  const { data } = await paymentRequest(`/gyms/${encodeURIComponent(gymId)}/billing/verify`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': key },
    body: {
      ...(checkoutId ? { checkoutId } : {}),
      razorpayPaymentId,
      ...(razorpayOrderId ? { razorpayOrderId } : {}),
      ...(razorpaySubscriptionId ? { razorpaySubscriptionId } : {}),
      razorpaySignature,
      idempotencyKey: key,
    },
    ...options,
  });
  return data;
}

export async function cancelSaasSubscription(
  token,
  gymId,
  { idempotencyKey } = {},
  options = {}
) {
  assertAuthAndGym(token, gymId);
  const key = trimStr(idempotencyKey) || createIdempotencyKey('can');
  const { data } = await paymentRequest(`/gyms/${encodeURIComponent(gymId)}/billing/cancel`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': key },
    body: { idempotencyKey: key },
    ...options,
  });
  return data;
}

export function buildMemberPaymentPayload(form = {}) {
  const memberId = trimStr(form.memberId);
  if (!memberId) {
    throw new AuthError('Please select a member.', { code: 'INVALID_INPUT' });
  }
  const amount = Number(form.amount);
  if (!Number.isFinite(amount) || amount < 1 || amount > 10000000) {
    throw new AuthError('Amount must be at least 1.', { code: 'INVALID_INPUT' });
  }
  const currency = trimStr(form.currency || 'INR').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new AuthError('Currency must be a 3-letter code.', { code: 'INVALID_INPUT' });
  }
  const paymentMethod = trimStr(form.paymentMethod || 'UPI').toUpperCase();
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    throw new AuthError('Select a valid payment method.', { code: 'INVALID_INPUT' });
  }
  const paymentType = trimStr(form.paymentType || 'MEMBERSHIP_FEE').toUpperCase();
  if (!PAYMENT_TYPES.includes(paymentType)) {
    throw new AuthError('Select a valid payment type.', { code: 'INVALID_INPUT' });
  }

  const payload = {
    memberId,
    amount: Number(amount.toFixed(2)),
    currency,
    paymentMethod,
    paymentType,
  };

  const planId = trimStr(form.planId);
  if (planId) payload.planId = planId;
  const rawPaidAt = trimStr(form.paidAt);
  if (rawPaidAt) payload.paidAt = validateIsoDateInput(rawPaidAt, 'Payment date');
  const referenceNumber = trimStr(form.referenceNumber);
  if (referenceNumber) payload.referenceNumber = referenceNumber;
  const notes = trimStr(form.notes);
  if (notes) payload.notes = notes;

  return payload;
}

export async function recordMemberPayment(
  token,
  gymId,
  form = {},
  { idempotencyKey } = {},
  options = {}
) {
  assertAuthAndGym(token, gymId);
  const payload = buildMemberPaymentPayload(form);
  const key = trimStr(idempotencyKey) || createIdempotencyKey('mpay');
  const { data } = await paymentRequest(`/gyms/${encodeURIComponent(gymId)}/member-payments`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': key },
    body: { ...payload, idempotencyKey: key },
    ...options,
  });
  return data;
}

export async function listMemberPayments(
  token,
  gymId,
  { memberId, status, startDate, endDate, limit = 50, nextToken } = {},
  options = {}
) {
  assertAuthAndGym(token, gymId);
  const params = new URLSearchParams();
  if (trimStr(memberId)) params.set('memberId', trimStr(memberId));
  if (trimStr(status)) params.set('status', trimStr(status).toUpperCase());
  if (trimStr(startDate)) params.set('startDate', trimStr(startDate));
  if (trimStr(endDate)) params.set('endDate', trimStr(endDate));
  if (limit) params.set('limit', String(limit));
  if (nextToken) params.set('nextToken', nextToken);

  const { data } = await paymentRequest(
    `/gyms/${encodeURIComponent(gymId)}/member-payments?${params.toString()}`,
    {
      method: 'GET',
      token,
      ...options,
    }
  );
  return data;
}

export async function voidMemberPayment(
  token,
  gymId,
  paymentId,
  { reason = 'Voided by gym administrator', idempotencyKey } = {},
  options = {}
) {
  assertAuth(token);
  assertAuthAndGym(token, gymId);
  const pid = trimStr(paymentId);
  if (!pid) {
    throw new AuthError('paymentId is required.', { code: 'INVALID_INPUT' });
  }
  const cleanReason = trimStr(reason);
  if (cleanReason.length < 2) {
    throw new AuthError('Please provide a reason for voiding.', { code: 'INVALID_INPUT' });
  }
  const key = trimStr(idempotencyKey) || createIdempotencyKey(`void-${pid.slice(0, 8)}`);
  const { data } = await paymentRequest(
    `/gyms/${encodeURIComponent(gymId)}/member-payments/${encodeURIComponent(pid)}/void`,
    {
      method: 'POST',
      token,
      headers: { 'Idempotency-Key': key },
      body: { reason: cleanReason, idempotencyKey: key },
      ...options,
    }
  );
  return data;
}
