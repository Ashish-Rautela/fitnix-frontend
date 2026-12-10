import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthError } from './auth.js';
import {
  archiveMember,
  assignMembershipPlan,
  buildAssignPlanPayload,
  buildCreateMemberPayload,
  buildCreatePlanPayload,
  buildUpdateMemberPayload,
  buildUpdatePlanPayload,
  createMember,
  createPlan,
  deactivatePlan,
  getMember,
  importMembers,
  listMembers,
  listPlans,
  normalizePlanFeatures,
  updateMember,
  updatePlan,
} from './members.js';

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

test('member payload builders validate inputs and support clearing optional fields', () => {
  assert.deepEqual(
    buildCreateMemberPayload({
      fullName: '  Aarav Sharma ',
      phone: ' +91 98765 43210 ',
      email: 'aarav@example.com',
      gender: 'male',
      dateOfBirth: '1998-05-12',
      planId: 'plan-1',
      startDate: '2026-11-30',
      address: '  ',
    }),
    {
      fullName: 'Aarav Sharma',
      phone: '+91 98765 43210',
      email: 'aarav@example.com',
      gender: 'MALE',
      dateOfBirth: '1998-05-12',
      planId: 'plan-1',
      startDate: '2026-11-30',
    }
  );

  assert.throws(
    () => buildCreateMemberPayload({ fullName: 'A', phone: '9876543210' }),
    (err) => err instanceof AuthError && err.code === 'INVALID_INPUT'
  );
  assert.throws(
    () => buildCreateMemberPayload({ fullName: 'Aarav', phone: '123' }),
    (err) => err instanceof AuthError && err.code === 'INVALID_INPUT'
  );

  for (const validPhone of [
    '6398727814',
    '06398727814',
    '916398727814',
    '91 63987 27814',
    '0091 6398727814',
    '(+91) 63987-27814',
    '+91.63987.27814',
    '+91 - 63987 - 27814',
    '\u202A+91 6398727814\u202C',
  ]) {
    const built = buildCreateMemberPayload({ fullName: 'Aarav Sharma', phone: validPhone });
    assert.ok(built.phone.length >= 7);
  }

  assert.deepEqual(
    buildUpdateMemberPayload({
      fullName: ' Aarav S. ',
      email: '',
      notes: '  Updated  ',
      status: 'inactive',
    }),
    {
      fullName: 'Aarav S.',
      email: null,
      notes: 'Updated',
      status: 'INACTIVE',
    }
  );

  assert.deepEqual(
    buildAssignPlanPayload({ planId: 'plan-1', startDate: '2026-12-01', notes: 'Cash' }),
    { planId: 'plan-1', startDate: '2026-12-01', notes: 'Cash' }
  );
});

test('plan payload builders validate numeric bounds and normalize features', () => {
  assert.deepEqual(normalizePlanFeatures('Sauna\n  Locker \n\nSteam'), [
    'Sauna',
    'Locker',
    'Steam',
  ]);

  assert.deepEqual(
    buildCreatePlanPayload({
      name: ' Quarterly Pro ',
      durationDays: '90',
      price: '2999.5',
      currency: 'inr',
      description: ' All access ',
      features: 'Gym floor\nSauna',
    }),
    {
      name: 'Quarterly Pro',
      durationDays: 90,
      price: 2999.5,
      currency: 'INR',
      description: 'All access',
      features: ['Gym floor', 'Sauna'],
    }
  );

  assert.throws(
    () => buildCreatePlanPayload({ name: 'Monthly', durationDays: 0, price: 100 }),
    (err) => err instanceof AuthError && err.code === 'INVALID_INPUT'
  );

  assert.deepEqual(
    buildUpdatePlanPayload({ description: '', status: 'active', price: 0 }),
    { description: null, status: 'ACTIVE', price: 0 }
  );
});

test('member endpoints match backend routes, query params, and error handling', async () => {
  const { calls, fetchImpl } = mockFetch([
    { body: { success: true, data: { members: [{ memberId: 'm1' }], count: 1, nextToken: 'cur-2' } } },
    { body: { success: true, data: { member: { memberId: 'm1', fullName: 'Aarav' } } } },
    { status: 201, body: { success: true, data: { member: { memberId: 'm2', fullName: 'Priya' } } } },
    { body: { success: true, data: { member: { memberId: 'm2', status: 'INACTIVE' } } } },
    { body: { success: true, data: { member: { memberId: 'm2', currentPlanId: 'p1' }, assignment: { assignmentId: 'a1' } } } },
    { body: { success: true, data: { memberId: 'm2', gymId: 'gym 1', status: 'ARCHIVED' } } },
    {
      status: 409,
      ok: false,
      body: { success: false, code: 'MEMBER_ARCHIVED', message: 'Archived members cannot be modified' },
    },
  ]);

  const listRes = await listMembers(
    'id-jwt',
    'gym 1',
    { status: 'ACTIVE', membershipStatus: 'EXPIRED', search: 'aarav', includeArchived: true, limit: 25, nextToken: 'cur-1' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(listRes.nextToken, 'cur-2');
  const listUrl = new URL(calls[0].url);
  assert.equal(listUrl.pathname, '/gyms/gym%201/members');
  assert.equal(listUrl.searchParams.get('status'), 'ACTIVE');
  assert.equal(listUrl.searchParams.get('membershipStatus'), 'EXPIRED');
  assert.equal(listUrl.searchParams.get('search'), 'aarav');
  assert.equal(listUrl.searchParams.get('includeArchived'), 'true');
  assert.equal(listUrl.searchParams.get('limit'), '25');
  assert.equal(listUrl.searchParams.get('nextToken'), 'cur-1');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer id-jwt');

  const single = await getMember('id-jwt', 'gym 1', 'm1', { config: baseConfig, fetchImpl });
  assert.equal(single.fullName, 'Aarav');
  assert.equal(calls[1].url, 'https://api.example.com/gyms/gym%201/members/m1');

  const created = await createMember(
    'id-jwt',
    'gym 1',
    { fullName: 'Priya', phone: '9876543210' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(created.memberId, 'm2');
  assert.equal(calls[2].init.method, 'POST');

  const updated = await updateMember(
    'id-jwt',
    'gym 1',
    'm2',
    { status: 'INACTIVE' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(updated.status, 'INACTIVE');
  assert.equal(calls[3].init.method, 'PATCH');

  const assigned = await assignMembershipPlan(
    'id-jwt',
    'gym 1',
    'm2',
    { planId: 'p1', startDate: '2026-11-30' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(assigned.assignment.assignmentId, 'a1');
  assert.equal(calls[4].url, 'https://api.example.com/gyms/gym%201/members/m2/plan');

  const archived = await archiveMember('id-jwt', 'gym 1', 'm2', { config: baseConfig, fetchImpl });
  assert.equal(archived.status, 'ARCHIVED');
  assert.equal(calls[5].init.method, 'DELETE');

  await assert.rejects(
    () => updateMember('id-jwt', 'gym 1', 'm2', { fullName: 'Priya N' }, { config: baseConfig, fetchImpl }),
    (err) => err instanceof AuthError && err.code === 'MEMBER_ARCHIVED' && err.status === 409
  );
});

test('plan endpoints match backend routes and methods', async () => {
  const { calls, fetchImpl } = mockFetch([
    { body: { success: true, data: { plans: [{ planId: 'p1' }], count: 1 } } },
    { status: 201, body: { success: true, data: { plan: { planId: 'p2', name: 'Annual' } } } },
    { body: { success: true, data: { plan: { planId: 'p2', price: 4999 } } } },
    { body: { success: true, data: { planId: 'p2', gymId: 'g1', status: 'INACTIVE' } } },
  ]);

  const plans = await listPlans('id-jwt', 'g1', { includeInactive: true }, { config: baseConfig, fetchImpl });
  assert.equal(plans.count, 1);
  assert.equal(calls[0].url, 'https://api.example.com/gyms/g1/plans?includeInactive=true');

  const created = await createPlan(
    'id-jwt',
    'g1',
    { name: 'Annual', durationDays: 365, price: 5999, currency: 'INR' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(created.planId, 'p2');
  assert.equal(calls[1].init.method, 'POST');

  const updated = await updatePlan(
    'id-jwt',
    'g1',
    'p2',
    { price: 4999 },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(updated.price, 4999);
  assert.equal(calls[2].init.method, 'PATCH');

  const deactivated = await deactivatePlan('id-jwt', 'g1', 'p2', { config: baseConfig, fetchImpl });
  assert.equal(deactivated.status, 'INACTIVE');
  assert.equal(calls[3].init.method, 'DELETE');
});

test('importMembers validates batch size, normalizes rows, and calls POST /members/import', async () => {
  await assert.rejects(
    () => importMembers('id-jwt', 'g1', { members: [] }),
    (err) => err instanceof AuthError && err.code === 'INVALID_INPUT'
  );

  const { calls, fetchImpl } = mockFetch([
    {
      body: {
        success: true,
        data: { createdCount: 1, skippedCount: 0, failedCount: 0, members: [{ memberId: 'm1' }] },
      },
    },
  ]);

  const res = await importMembers(
    'id-jwt',
    'g 1',
    {
      skipDuplicates: true,
      members: [{ rowIndex: 2, fullName: '  Aarav Sharma ', phone: '+91 98765 43210', gender: 'male' }],
    },
    { config: baseConfig, fetchImpl }
  );

  assert.equal(res.createdCount, 1);
  assert.equal(calls[0].url, 'https://api.example.com/gyms/g%201/members/import');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    members: [{ rowIndex: 2, fullName: 'Aarav Sharma', phone: '+91 98765 43210', gender: 'MALE' }],
    skipDuplicates: true,
  });
});
