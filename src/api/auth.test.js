import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AuthError,
  buildGoogleAuthorizeUrl,
  buildOnboardingPayload,
  completeGoogleLogin,
  completeOnboarding,
  forgotPassword,
  getCurrentUser,
  getUserGyms,
  isJwtExpired,
  loadStoredActivePage,
  loadStoredSession,
  login,
  register,
  resendVerificationCode,
  resetPassword,
  saveStoredActivePage,
  saveStoredSession,
  switchGym,
  verifyEmail,
} from './auth.js';

const baseConfig = {
  apiBaseUrl: 'https://api.example.com/',
  cognitoClientId: 'client-123',
  cognitoDomain: 'deadlift-dev-auth.auth.ap-south-1.amazoncognito.com',
  oauthRedirectUri: 'http://localhost:5173/auth/callback',
};

function makeStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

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

test('register, verify, resend, login, and password reset endpoints match backend contracts', async () => {
  const { calls, fetchImpl } = mockFetch([
    { status: 201, body: { success: true, message: 'ok', data: { userId: 'u1', userConfirmed: false } } },
    { status: 200, body: { success: true, message: 'sent', data: { sent: true } } },
    { status: 200, body: { success: true, message: 'verified', data: { verified: true } } },
    { status: 200, body: { success: true, message: 'reset sent', data: { sent: true } } },
    { status: 200, body: { success: true, message: 'reset ok', data: { reset: true } } },
    {
      status: 403,
      ok: false,
      body: { success: false, code: 'UNVERIFIED_EMAIL', message: 'Email address is not verified.' },
    },
  ]);

  const reg = await register(
    { username: 'Ashish', email: ' a@b.com ', password: 'Password@123' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(reg.data.userId, 'u1');
  assert.equal(calls[0].url, 'https://api.example.com/auth/register');

  await resendVerificationCode({ email: 'a@b.com' }, { config: baseConfig, fetchImpl });
  assert.equal(calls[1].url, 'https://api.example.com/auth/resend-verification');

  await verifyEmail({ email: 'a@b.com', verificationCode: '123456' }, { config: baseConfig, fetchImpl });
  assert.equal(calls[2].url, 'https://api.example.com/auth/verify-email');

  await forgotPassword({ email: 'a@b.com' }, { config: baseConfig, fetchImpl });
  assert.equal(calls[3].url, 'https://api.example.com/auth/forgot-password');

  await resetPassword(
    { email: 'a@b.com', confirmationCode: '654321', newPassword: 'NewPassword@123' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(calls[4].url, 'https://api.example.com/auth/reset-password');

  await assert.rejects(
    () => login({ email: 'a@b.com', password: 'Password@123' }, { config: baseConfig, fetchImpl }),
    (err) => err instanceof AuthError && err.code === 'UNVERIFIED_EMAIL' && err.status === 403
  );
});

test('buildOnboardingPayload validates coordinates and omits blank optional fields', () => {
  const payload = buildOnboardingPayload({
    gymName: '  Iron Forge  ',
    phone: ' +91 98765 43210 ',
    address: '  ',
    city: ' Bengaluru ',
    state: 'Karnataka',
    country: 'in',
    postalCode: '',
    lat: '12.9716',
    lng: '77.5946',
    timezone: 'Asia/Kolkata',
    currency: 'inr',
    idempotencyKey: 'idem-1',
  });

  assert.deepEqual(payload, {
    gymName: 'Iron Forge',
    phone: '+91 98765 43210',
    gymLocation: {
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'in',
      coordinates: { lat: 12.9716, lng: 77.5946 },
    },
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    idempotencyKey: 'idem-1',
  });

  assert.throws(
    () => buildOnboardingPayload({ gymName: 'Iron Forge', city: 'Pune', lat: '12.9', lng: '' }),
    (err) => err instanceof AuthError && err.code === 'INVALID_INPUT'
  );
});

test('protected endpoints send idToken Bearer auth and Idempotency-Key', async () => {
  const { calls, fetchImpl } = mockFetch([
    { body: { success: true, data: { user: { userId: 'u1' }, gyms: [], requiresOnboarding: true } } },
    { status: 201, body: { success: true, data: { gym: { gymId: 'g1' } } } },
    { body: { success: true, data: { gyms: [{ gymId: 'g1', gymName: 'Iron Forge' }], count: 1 } } },
    { body: { success: true, data: { activeGym: { gymId: 'g1', gymName: 'Iron Forge' } } } },
  ]);

  const me = await getCurrentUser('id-jwt', { config: baseConfig, fetchImpl });
  assert.equal(me.requiresOnboarding, true);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer id-jwt');

  await completeOnboarding(
    'id-jwt',
    { gymName: 'Iron Forge', phone: '+91 98765 43210', city: 'Bengaluru', idempotencyKey: 'idem-1' },
    { config: baseConfig, fetchImpl }
  );
  assert.equal(calls[1].url, 'https://api.example.com/auth/onboarding/complete');
  assert.equal(calls[1].init.headers['Idempotency-Key'], 'idem-1');

  const gymsRes = await getUserGyms('id-jwt', { config: baseConfig, fetchImpl });
  assert.equal(gymsRes.count, 1);

  const switchRes = await switchGym('id-jwt', 'g1', { config: baseConfig, fetchImpl });
  assert.equal(switchRes.activeGym.gymId, 'g1');
});

test('Google PKCE flow rejects UserPoolId, validates state, and exchanges code', async () => {
  const storage = makeStorage();

  await assert.rejects(
    () =>
      buildGoogleAuthorizeUrl({
        config: { ...baseConfig, cognitoDomain: 'ap-south-1_cHW64tW22' },
        storage,
      }),
    (err) => err instanceof AuthError && err.code === 'CONFIG_ERROR'
  );

  const authorizeUrl = new URL(await buildGoogleAuthorizeUrl({ config: baseConfig, storage }));
  assert.equal(authorizeUrl.origin, 'https://deadlift-dev-auth.auth.ap-south-1.amazoncognito.com');
  assert.equal(authorizeUrl.searchParams.get('identity_provider'), 'Google');

  await assert.rejects(
    () => completeGoogleLogin({ search: '?code=abc&state=wrong', config: baseConfig, storage }),
    (err) => err instanceof AuthError && err.code === 'OAUTH_STATE_MISMATCH'
  );

  const authorizeUrl2 = new URL(await buildGoogleAuthorizeUrl({ config: baseConfig, storage }));
  const state2 = authorizeUrl2.searchParams.get('state');

  const tokens = await completeGoogleLogin({
    search: `?code=auth-code-1&state=${encodeURIComponent(state2)}`,
    config: baseConfig,
    storage,
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://deadlift-dev-auth.auth.ap-south-1.amazoncognito.com/oauth2/token');
      const form = new URLSearchParams(init.body);
      assert.equal(form.get('grant_type'), 'authorization_code');
      assert.equal(form.get('code'), 'auth-code-1');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'g-access',
          id_token: 'g-id',
          refresh_token: 'g-refresh',
          expires_in: 3600,
          token_type: 'Bearer',
        }),
      };
    },
  });

  assert.equal(tokens.idToken, 'g-id');
  assert.equal(tokens.accessToken, 'g-access');
});

function makeJwtWithExp(expSeconds) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'u1', exp: expSeconds })).toString('base64url');
  return `${header}.${payload}.sig`;
}

test('session and active page persistence handles valid, expired, and cleared sessions', () => {
  const storage = makeStorage();
  const validToken = makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600);
  const expiredToken = makeJwtWithExp(Math.floor(Date.now() / 1000) - 60);

  assert.equal(isJwtExpired(validToken), false);
  assert.equal(isJwtExpired(expiredToken), true);

  const sampleSession = { tokens: { idToken: validToken }, me: { user: { userId: 'u1' } } };
  saveStoredSession(sampleSession, storage);
  assert.deepEqual(loadStoredSession(storage), sampleSession);

  saveStoredSession({ tokens: { idToken: expiredToken }, me: {} }, storage);
  assert.equal(loadStoredSession(storage), null);

  saveStoredSession(sampleSession, storage);
  saveStoredSession(null, storage);
  assert.equal(loadStoredSession(storage), null);

  const validPages = new Set(['dashboard', 'members', 'attendance']);
  saveStoredActivePage('attendance', storage);
  assert.equal(loadStoredActivePage(validPages, 'dashboard', storage), 'attendance');
  saveStoredActivePage('unknown', storage);
  assert.equal(loadStoredActivePage(validPages, 'dashboard', storage), 'dashboard');
  saveStoredActivePage(null, storage);
  assert.equal(loadStoredActivePage(validPages, 'dashboard', storage), 'dashboard');
});
