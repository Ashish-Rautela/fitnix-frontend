import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthError } from './auth.js';
import { getDashboardAnalytics } from './analytics.js';

const baseConfig = { apiBaseUrl: 'https://api.example.com/' };

test('getDashboardAnalytics validates auth, gymId, days bounds, and matches backend route', async () => {
  await assert.rejects(
    () => getDashboardAnalytics('', 'gym-1', { days: 30 }, { config: baseConfig }),
    (err) => err instanceof AuthError && err.status === 401
  );

  await assert.rejects(
    () => getDashboardAnalytics('id-jwt', '', { days: 30 }, { config: baseConfig }),
    (err) => err instanceof AuthError && err.code === 'INVALID_INPUT'
  );

  await assert.rejects(
    () => getDashboardAnalytics('id-jwt', 'gym-1', { days: 3 }, { config: baseConfig }),
    (err) => err instanceof AuthError && err.code === 'INVALID_INPUT'
  );

  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          gymId: 'gym 1',
          days: 7,
          summary: { totalMembers: 12, todayCheckIns: 4 },
          revenue: { currency: 'INR', revenueThisMonth: 15000 },
        },
      }),
    };
  };

  const result = await getDashboardAnalytics(
    'id-jwt',
    'gym 1',
    { days: 7 },
    { config: baseConfig, fetchImpl }
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.example.com/gyms/gym%201/analytics/dashboard?days=7');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer id-jwt');
  assert.equal(result.summary.totalMembers, 12);
  assert.equal(result.revenue.currency, 'INR');
});
