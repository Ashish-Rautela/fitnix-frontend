import test from 'node:test';
import assert from 'node:assert/strict';
import { apiRequest, AuthError } from './auth.js';
import {
  checkOutAttendance,
  getDailyAttendance,
  getMemberAttendance,
  getQrAttendanceConfig,
  getStaffDailyAttendance,
  markAttendance,
  recordStaffAttendance,
  updateQrAttendanceConfig,
  verifyQrCode,
} from './attendance.js';
import {
  convertLead,
  createLead,
  deleteLead,
  listLeads,
  updateLead,
} from './crm.js';
import {
  BILLING_CACHE_TTL_MS,
  cancelSaasSubscription,
  createSaasCheckout,
  getBillingOverview,
  getPublicPlans,
  listMemberPayments,
  loadStoredBillingStatus,
  recordMemberPayment,
  saveStoredBillingStatus,
  verifySaasPayment,
  voidMemberPayment,
} from './payments.js';
import {
  createGym,
  getGym,
  loadStoredGymCurrency,
  saveStoredGymCurrency,
  updateGym,
  updateGymSettings,
} from './gym.js';
import {
  changeMemberPassword,
  getMemberSelf,
  getMyAttendanceProgress,
  memberLogin,
  scanQrCheckIn,
} from './memberPortal.js';
import {
  getDefaultMemberPasswordSettings,
  resetMemberPassword,
  updateDefaultMemberPasswordSettings,
} from './members.js';
import {
  acceptStaffInvite,
  createStaffMember,
  deleteStaffMember,
  importStaffMembers,
  listMyStaffInvites,
  listStaff,
  updateStaffMember,
} from './staff.js';

const baseConfig = { apiBaseUrl: 'https://api.example.com/' };

function mockFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const route = routes.shift();
    if (!route) throw new Error(`Unexpected fetch to ${url}`);
    return {
      ok: route.ok ?? true,
      status: route.status ?? 200,
      json: async () => route.body,
    };
  };
  return { calls, fetchImpl };
}

test('attendance endpoints match attendanceservice routes and validation', async () => {
  const { calls, fetchImpl } = mockFetch([
    { body: { success: true, data: { configured: true, enabled: true, qrCode: 'sec-1' } } },
    { body: { success: true, data: { configured: true, enabled: false } } },
    { body: { success: true, data: { gymId: 'g1', valid: true, checkinMode: 'QR_AND_MANUAL' } } },
    { body: { success: true, data: { count: 1, checkIns: [{ checkInId: 'c1' }] } } },
    { status: 201, body: { success: true, data: { checkIn: { checkInId: 'c2', method: 'MANUAL' } } } },
    { body: { success: true, data: { checkIn: { checkInId: 'c2', checkedOutAt: '2026-12-06T10:00:00Z' } } } },
    { body: { success: true, data: { memberId: 'm1', stats: { currentStreak: 3 }, heatmap: [] } } },
    { body: { success: true, data: { date: '2026-12-06', records: [] } } },
    { status: 201, body: { success: true, data: { checkIn: { checkInId: 'sc1', staffId: 's1' } } } },
  ]);

  const qr = await getQrAttendanceConfig('tok', 'g1', { config: baseConfig, fetchImpl });
  assert.equal(qr.qrCode, 'sec-1');
  assert.equal(calls[0].url, 'https://api.example.com/gyms/g1/attendance/qr');

  await updateQrAttendanceConfig('tok', 'g1', { enabled: false, rotate: true }, { config: baseConfig, fetchImpl });
  assert.deepEqual(JSON.parse(calls[1].init.body), { enabled: false, rotate: true });

  const verified = await verifyQrCode({ gymId: 'g1', code: 'sec-1' }, { config: baseConfig, fetchImpl });
  assert.equal(verified.valid, true);
  assert.equal(calls[2].url, 'https://api.example.com/attendance/qr/verify?gymId=g1&code=sec-1');

  await getDailyAttendance('tok', 'g1', { startDate: '2026-12-01', endDate: '2026-12-06' }, { config: baseConfig, fetchImpl });
  assert.equal(calls[3].url, 'https://api.example.com/gyms/g1/attendance?startDate=2026-12-01&endDate=2026-12-06');

  const ci = await markAttendance('tok', 'g1', { memberId: 'm1', notes: 'Desk', allowMultiple: true }, { config: baseConfig, fetchImpl });
  assert.equal(ci.checkInId, 'c2');

  const co = await checkOutAttendance('tok', 'g1', { memberId: 'm1' }, { config: baseConfig, fetchImpl });
  assert.ok(co.checkedOutAt);

  const hist = await getMemberAttendance('tok', 'g1', 'm1', {}, { config: baseConfig, fetchImpl });
  assert.equal(hist.stats.currentStreak, 3);

  await getStaffDailyAttendance('tok', 'g1', { date: '2026-12-06' }, { config: baseConfig, fetchImpl });
  assert.equal(calls[7].url, 'https://api.example.com/gyms/g1/attendance/staff?date=2026-12-06');

  const sci = await recordStaffAttendance('tok', 'g1', { staffId: 's1', action: 'check_in' }, { config: baseConfig, fetchImpl });
  assert.equal(sci.staffId, 's1');
  assert.deepEqual(JSON.parse(calls[8].init.body), { staffId: 's1', action: 'CHECK_IN' });
});

test('member portal & member password endpoints match backend contracts', async () => {
  const { calls, fetchImpl } = mockFetch([
    { body: { success: true, data: { token: 'm-jwt', mustChangePassword: true } } },
    { body: { success: true, data: { changed: true, mustChangePassword: false } } },
    { body: { success: true, data: { member: { memberId: 'm1' }, membershipHistory: [] } } },
    { status: 201, body: { success: true, data: { checkIn: { checkInId: 'q1', method: 'QR' } } } },
    { body: { success: true, data: { stats: { totalCheckIns: 5 }, heatmap: [] } } },
    { body: { success: true, data: { resetTo: 'CUSTOM_DEFAULT', mustChangePassword: true } } },
    { body: { success: true, data: { usingCustomDefault: false, gymName: 'Iron Forge' } } },
    { body: { success: true, data: { usingCustomDefault: true } } },
  ]);

  const loginRes = await memberLogin({ phone: '+91 9876543210', password: 'Iron Forge', gymId: 'g1' }, { config: baseConfig, fetchImpl });
  assert.equal(loginRes.token, 'm-jwt');

  await assert.rejects(
    () => changeMemberPassword('m-jwt', { currentPassword: 'abc', newPassword: 'abc' }, { config: baseConfig }),
    (err) => err instanceof AuthError && err.code === 'WEAK_PASSWORD'
  );
  await assert.rejects(
    () => changeMemberPassword('m-jwt', { currentPassword: 'abcd', newPassword: 'abcd' }, { config: baseConfig }),
    (err) => err instanceof AuthError && err.code === 'INVALID_INPUT'
  );
  await changeMemberPassword('m-jwt', { currentPassword: 'Iron Forge', newPassword: 'newpass123' }, { config: baseConfig, fetchImpl });

  const self = await getMemberSelf('m-jwt', { config: baseConfig, fetchImpl });
  assert.equal(self.member.memberId, 'm1');

  const scan = await scanQrCheckIn('m-jwt', { code: 'secret-qr' }, { config: baseConfig, fetchImpl });
  assert.equal(scan.method, 'QR');
  assert.deepEqual(JSON.parse(calls[3].init.body), { code: 'secret-qr' });

  const prog = await getMyAttendanceProgress('m-jwt', {}, { config: baseConfig, fetchImpl });
  assert.equal(prog.stats.totalCheckIns, 5);

  const rst = await resetMemberPassword('tok', 'g1', 'm1', { config: baseConfig, fetchImpl });
  assert.equal(rst.resetTo, 'CUSTOM_DEFAULT');

  const defCfg = await getDefaultMemberPasswordSettings('tok', 'g1', { config: baseConfig, fetchImpl });
  assert.equal(defCfg.gymName, 'Iron Forge');

  const updDef = await updateDefaultMemberPasswordSettings('tok', 'g1', { defaultPassword: 'deadlift99' }, { config: baseConfig, fetchImpl });
  assert.equal(updDef.usingCustomDefault, true);
});

test('gym, staff, and crm endpoints match backend routes and validation', async () => {
  const { calls, fetchImpl } = mockFetch([
    { status: 201, body: { success: true, data: { gym: { gymId: 'g2' }, settings: { checkinMode: 'QR_ONLY' } } } },
    { body: { success: true, data: { gym: { gymId: 'g2' }, settings: { currency: 'INR', defaultMemberPassword: 'Branch 2' }, role: 'OWNER' } } },
    { body: { success: true, data: { gym: { gymId: 'g2', gymName: 'Deadlift Pro' } } } },
    { body: { success: true, data: { settings: { checkinMode: 'MANUAL_ONLY', defaultMemberPassword: 'Branch 2' } } } },
    { status: 201, body: { success: true, data: { staff: { staffId: 's1' }, invite: { status: 'PENDING' } } } },
    { body: { success: true, data: { staff: [{ staffId: 's1' }], count: 1 } } },
    { body: { success: true, data: { staff: { staffId: 's1', role: 'MANAGER' } } } },
    { body: { success: true, data: { staff: { staffId: 's1', status: 'ARCHIVED' } } } },
    { body: { success: true, data: { invites: [{ gymId: 'g3' }], count: 1 } } },
    { body: { success: true, data: { membership: { gymId: 'g3', role: 'TRAINER' }, staffId: 's2' } } },
    { status: 201, body: { success: true, data: { lead: { leadId: 'l1', status: 'NEW' } } } },
    { body: { success: true, data: { leads: [{ leadId: 'l1' }], count: 1, pipelineSummary: { total: 1 } } } },
    { body: { success: true, data: { lead: { leadId: 'l1', status: 'TRIAL' } } } },
    { status: 201, body: { success: true, data: { lead: { leadId: 'l1', status: 'CONVERTED' }, member: { memberId: 'm9' } } } },
    { body: { success: true, data: { lead: { leadId: 'l1' } } } },
  ]);

  const gCreated = await createGym(
    'tok',
    { gymName: 'Branch 2', city: 'Mumbai', checkinMode: 'QR_ONLY', setAsDefault: true },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(gCreated.gym.gymId, 'g2');

  const gymRes = await getGym('tok', 'g2', { config: baseConfig, fetchImpl });
  assert.equal(gymRes.settings.defaultMemberPassword, 'Branch 2');
  await updateGym('tok', 'g2', { gymName: 'Deadlift Pro', phone: '' }, { config: baseConfig, fetchImpl });
  assert.deepEqual(JSON.parse(calls[2].init.body), { gymName: 'Deadlift Pro', phone: null });

  const updatedSettings = await updateGymSettings('tok', 'g2', { checkinMode: 'MANUAL_ONLY' }, { config: baseConfig, fetchImpl });
  assert.equal(updatedSettings.defaultMemberPassword, 'Branch 2');

  const sCreated = await createStaffMember(
    'tok',
    'g2',
    { fullName: 'Vikram', phone: '9876543210', role: 'TRAINER', email: 'VIKRAM@fit.com', grantAccess: true },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(sCreated.invite.status, 'PENDING');
  assert.equal(JSON.parse(calls[4].init.body).email, 'vikram@fit.com');

  await listStaff('tok', 'g2', { role: 'trainer', includeArchived: true }, { config: baseConfig, fetchImpl });
  await updateStaffMember('tok', 'g2', 's1', { role: 'MANAGER', salary: 35000 }, { config: baseConfig, fetchImpl });
  await deleteStaffMember('tok', 'g2', 's1', { config: baseConfig, fetchImpl });
  await listMyStaffInvites('tok', { config: baseConfig, fetchImpl });
  await acceptStaffInvite('tok', 'g3', { config: baseConfig, fetchImpl });

  const lCreated = await createLead(
    'tok',
    'g2',
    { fullName: 'Neha', phone: '9811122233', source: 'instagram' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(lCreated.leadId, 'l1');

  await listLeads('tok', 'g2', { status: 'new' }, { config: baseConfig, fetchImpl });
  await updateLead('tok', 'g2', 'l1', { status: 'TRIAL' }, { config: baseConfig, fetchImpl });
  const conv = await convertLead('tok', 'g2', 'l1', { planId: 'p1' }, { config: baseConfig, fetchImpl });
  assert.equal(conv.member.memberId, 'm9');
  await deleteLead('tok', 'g2', 'l1', { config: baseConfig, fetchImpl });
});

test('paymentservice client returns server plans without static fallbacks, blocks Coming Soon checkout, and sends Idempotency-Key headers', async () => {
  await assert.rejects(
    () => createSaasCheckout('tok', 'g1', { planCode: 'PREMIUM' }, { config: baseConfig }),
    (err) => err instanceof AuthError && err.code === 'PLAN_COMING_SOON'
  );

  const serverPlans = [
    { planCode: 'BASIC', name: 'Basic', priceInr: 1, purchasable: true, comingSoon: false },
    { planCode: 'PREMIUM', name: 'Premium', priceInr: null, comingSoon: true, purchasable: false },
  ];

  const { calls, fetchImpl } = mockFetch([
    { body: { success: true, data: { plans: serverPlans } } },
    { body: { success: true, data: {} } },
    { body: { success: true, data: { subscription: { hasActiveAccess: false }, gatewayConfigured: true, gatewayMode: 'TEST', plans: serverPlans } } },
    { status: 201, body: { success: true, data: { checkout: { checkoutId: 'c1', razorpayOrderId: 'order_1' } } } },
    { body: { success: true, data: { subscription: { hasActiveAccess: true, status: 'ACTIVE' } } } },
    { body: { success: true, data: { subscription: { status: 'CANCELLED', hasActiveAccess: true } } } },
    { status: 201, body: { success: true, data: { payment: { paymentId: 'mp1', amount: 1500 } } } },
    { body: { success: true, data: { payments: [{ paymentId: 'mp1' }], summary: { collectedTotal: 1500 } } } },
    { body: { success: true, data: { payment: { paymentId: 'mp1', status: 'VOIDED' } } } },
  ]);

  const pubPlans = await getPublicPlans({ config: baseConfig, fetchImpl });
  assert.equal(pubPlans[0].priceInr, 1);
  assert.equal(pubPlans[1].priceInr, null);

  const emptyPlans = await getPublicPlans({ config: baseConfig, fetchImpl });
  assert.deepEqual(emptyPlans, []);

  const ov = await getBillingOverview('tok', 'g1', { config: baseConfig, fetchImpl });
  assert.equal(ov.subscription.hasActiveAccess, false);
  assert.equal(ov.gatewayMode, 'TEST');
  assert.equal(ov.plans[0].priceInr, 1);

  const chk = await createSaasCheckout(
    'tok',
    'g1',
    { planCode: 'BASIC', idempotencyKey: 'idem-checkout-001' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(chk.checkout.razorpayOrderId, 'order_1');
  assert.equal(calls[3].init.headers['Idempotency-Key'], 'idem-checkout-001');

  const ver = await verifySaasPayment(
    'tok',
    'g1',
    { checkoutId: 'c1', razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'a'.repeat(64) },
    { idempotencyKey: 'idem-verify-001' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(ver.subscription.hasActiveAccess, true);
  assert.equal(calls[4].init.headers['Idempotency-Key'], 'idem-verify-001');

  await cancelSaasSubscription('tok', 'g1', { idempotencyKey: 'idem-cancel-001' }, { config: baseConfig, fetchImpl });
  assert.equal(calls[5].init.headers['Idempotency-Key'], 'idem-cancel-001');

  const rec = await recordMemberPayment(
    'tok',
    'g1',
    { memberId: 'm1', amount: 1500, paymentMethod: 'UPI', paymentType: 'MEMBERSHIP_FEE', paidAt: '2026-12-07' },
    { idempotencyKey: 'idem-mpay-001' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(rec.payment.paymentId, 'mp1');
  assert.equal(calls[6].init.headers['Idempotency-Key'], 'idem-mpay-001');

  const ledger = await listMemberPayments('tok', 'g1', { memberId: 'm1' }, { config: baseConfig, fetchImpl });
  assert.equal(ledger.summary.collectedTotal, 1500);

  const voided = await voidMemberPayment(
    'tok',
    'g1',
    'mp1',
    { reason: 'Test void', idempotencyKey: 'idem-void-001' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(voided.payment.status, 'VOIDED');
  assert.equal(calls[8].init.headers['Idempotency-Key'], 'idem-void-001');
});

test('payment client hides internal gateway secret configuration messages', async () => {
  const { fetchImpl } = mockFetch([
    {
      status: 503,
      ok: false,
      body: {
        success: false,
        code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
        message: 'Razorpay credentials are not configured yet. Configure RAZORPAY_KEY_ID.',
      },
    },
  ]);

  await assert.rejects(
    () => createSaasCheckout('tok', 'g1', { planCode: 'BASIC' }, { config: baseConfig, fetchImpl }),
    (err) =>
      err instanceof AuthError &&
      err.code === 'PAYMENT_GATEWAY_NOT_CONFIGURED' &&
      !err.message.includes('RAZORPAY_KEY')
  );
});

test('billing status cache stores per-gym overview and respects 3h TTL and expiry', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  const t0 = Date.parse('2026-12-10T10:00:00.000Z');
  const activeOverview = {
    subscription: {
      hasActiveAccess: true,
      currentPeriodEnd: '2026-12-20T10:00:00.000Z',
    },
  };

  saveStoredBillingStatus('g1', activeOverview, { nowMs: t0, storage });

  const fresh = loadStoredBillingStatus('g1', {
    nowMs: t0 + 60 * 60 * 1000,
    storage,
  });
  assert.equal(fresh.isFresh, true);
  assert.equal(fresh.data.subscription.hasActiveAccess, true);

  const stale = loadStoredBillingStatus('g1', {
    nowMs: t0 + BILLING_CACHE_TTL_MS + 1000,
    storage,
  });
  assert.equal(stale.isFresh, false);
  assert.equal(stale.data.subscription.hasActiveAccess, true);

  const pastPeriodEnd = loadStoredBillingStatus('g1', {
    nowMs: Date.parse('2026-12-21T00:00:00.000Z'),
    storage,
  });
  assert.equal(pastPeriodEnd, null);

  saveStoredBillingStatus(null, null, { storage });
  assert.equal(loadStoredBillingStatus('g1', { nowMs: t0, storage }), null);
});

test('apiRequest propagates AbortError without wrapping and getPublicPlans deduplicates cached fetches', async () => {
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    () =>
      apiRequest('/billing/plans', {
        config: baseConfig,
        signal: controller.signal,
        fetchImpl: async (_url, init) => {
          assert.equal(init.signal, controller.signal);
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          throw err;
        },
      }),
    (err) => err?.name === 'AbortError'
  );

  const { calls, fetchImpl } = mockFetch([
    { body: { success: true, data: { plans: [{ planCode: 'BASIC', priceInr: 1 }] } } },
  ]);

  const [first, second] = await Promise.all([
    getPublicPlans({ useCache: true, config: baseConfig, fetchImpl }),
    getPublicPlans({ useCache: true, config: baseConfig, fetchImpl }),
  ]);
  const third = await getPublicPlans({ useCache: true, config: baseConfig, fetchImpl });

  assert.equal(calls.length, 1);
  assert.equal(first[0].priceInr, 1);
  assert.equal(second[0].priceInr, 1);
  assert.equal(third[0].priceInr, 1);
});

test('apiRequest coalesces identical concurrent GET calls without signal and isolates sequential or signal-scoped calls', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  let releaseFirstFetch;
  const firstFetchGate = new Promise((resolve) => {
    releaseFirstFetch = resolve;
  });

  globalThis.fetch = async (url, init) => {
    fetchCalls += 1;
    const callNumber = fetchCalls;
    if (callNumber === 1) {
      await firstFetchGate;
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: { url, method: init.method, callNumber },
        message: 'ok',
      }),
    };
  };

  try {
    const controller = new AbortController();
    const p1 = apiRequest('/gyms/g1/members', { token: 'tok-1', config: baseConfig });
    const p2 = apiRequest('/gyms/g1/members', { token: 'tok-1', config: baseConfig });
    const pWithSignal = apiRequest('/gyms/g1/members', {
      token: 'tok-1',
      signal: controller.signal,
      config: baseConfig,
    });

    releaseFirstFetch();
    const [r1, r2, rSig] = await Promise.all([p1, p2, pWithSignal]);

    assert.equal(fetchCalls, 2);
    assert.equal(r1.data.callNumber, r2.data.callNumber);
    assert.notEqual(r1.data.callNumber, rSig.data.callNumber);

    const r3 = await apiRequest('/gyms/g1/members', { token: 'tok-1', config: baseConfig });
    assert.equal(fetchCalls, 3);
    assert.equal(r3.data.callNumber, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('importStaffMembers validates batch rows and calls POST /gyms/{gymId}/staff/import', async () => {
  const { calls, fetchImpl } = mockFetch([
    {
      body: {
        success: true,
        data: { createdCount: 1, skippedCount: 0, failedCount: 0, staff: [{ staffId: 's1' }] },
      },
    },
  ]);

  const res = await importStaffMembers(
    'tok-1',
    'g1',
    {
      skipDuplicates: true,
      staff: [
        {
          rowIndex: 2,
          fullName: 'Vikram Singh',
          phone: '9876543210',
          role: 'trainer',
          email: 'VIKRAM@FIT.COM',
          salary: '25000',
        },
        {
          rowIndex: 3,
          fullName: 'Maya Nair',
          phone: '9876543211',
          role: 'staff',
          grantAccess: false,
        },
      ],
    },
    { config: baseConfig, fetchImpl }
  );

  assert.equal(res.createdCount, 1);
  assert.equal(calls[0].url, 'https://api.example.com/gyms/g1/staff/import');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    staff: [
      {
        rowIndex: 2,
        fullName: 'Vikram Singh',
        phone: '9876543210',
        role: 'TRAINER',
        email: 'vikram@fit.com',
        salary: 25000,
      },
      {
        rowIndex: 3,
        fullName: 'Maya Nair',
        phone: '9876543211',
        role: 'STAFF',
        grantAccess: false,
      },
    ],
    skipDuplicates: true,
  });
});

test('gym currency storage persists valid ISO currency codes per gym and clears on sign-out', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  saveStoredGymCurrency('g-1', 'inr', storage);
  assert.equal(loadStoredGymCurrency('g-1', storage), 'INR');
  assert.equal(loadStoredGymCurrency('g-2', storage), null);

  saveStoredGymCurrency('g-1', 'INVALID', storage);
  assert.equal(loadStoredGymCurrency('g-1', storage), null);

  saveStoredGymCurrency('g-1', 'INR', storage);
  saveStoredGymCurrency(null, null, storage);
  assert.equal(loadStoredGymCurrency('g-1', storage), null);
});
