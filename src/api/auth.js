const PKCE_STORAGE_KEY = 'deadlift_oauth_pkce';
export const SESSION_STORAGE_KEY = 'deadlift.auth.session.v1';
export const ACTIVE_PAGE_STORAGE_KEY = 'deadlift.auth.active_page.v1';

export function getDefaultStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isJwtExpired(token, skewSeconds = 30) {
  if (typeof token !== 'string' || !token.trim()) return true;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const bytes = Uint8Array.from(globalThis.atob(padded), (ch) => ch.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof payload?.exp === 'number') {
      return payload.exp * 1000 <= Date.now() + skewSeconds * 1000;
    }
    return false;
  } catch {
    return false;
  }
}

export function loadStoredSession(storage = getDefaultStorage()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const idToken = parsed?.tokens?.idToken;
    if (!idToken || isJwtExpired(idToken)) {
      storage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session, storage = getDefaultStorage()) {
  if (!storage) return;
  try {
    if (!session?.tokens?.idToken) {
      storage.removeItem(SESSION_STORAGE_KEY);
    } else {
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function loadStoredActivePage(
  validPages,
  defaultPage = 'dashboard',
  storage = getDefaultStorage()
) {
  if (!storage) return defaultPage;
  try {
    const page = storage.getItem(ACTIVE_PAGE_STORAGE_KEY);
    if (!page) return defaultPage;
    if (validPages && !validPages.has(page)) return defaultPage;
    return page;
  } catch {
    return defaultPage;
  }
}

export function saveStoredActivePage(page, storage = getDefaultStorage()) {
  if (!storage) return;
  try {
    if (!page) {
      storage.removeItem(ACTIVE_PAGE_STORAGE_KEY);
    } else {
      storage.setItem(ACTIVE_PAGE_STORAGE_KEY, page);
    }
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export class AuthError extends Error {
  constructor(message, { status = 0, code = 'AUTH_ERROR' } = {}) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
    this.code = code;
  }
}

function readEnvConfig() {
  return {
    apiBaseUrl: import.meta.env ? import.meta.env.VITE_API_BASE_URL : undefined,
    cognitoClientId: import.meta.env ? import.meta.env.VITE_COGNITO_CLIENT_ID : undefined,
    cognitoDomain: import.meta.env ? import.meta.env.VITE_COGNITO_DOMAIN : undefined,
    oauthRedirectUri: import.meta.env ? import.meta.env.VITE_OAUTH_REDIRECT_URI : undefined,
  };
}

function normalizeBaseUrl(raw) {
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
}

function normalizeCognitoDomain(raw) {
  const trimmed = normalizeBaseUrl(raw);
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function isValidDomainUrl(url) {
  try {
    const { hostname } = new URL(url);
    return hostname.includes('.');
  } catch {
    return false;
  }
}

function getApiBaseUrl(config = readEnvConfig()) {
  const baseUrl = normalizeBaseUrl(config.apiBaseUrl);
  if (!baseUrl) {
    throw new AuthError(
      'Service is temporarily unavailable. Please try again later.',
      { code: 'CONFIG_ERROR' }
    );
  }
  return baseUrl;
}

function getCognitoOAuthConfig(config = readEnvConfig()) {
  const domain = normalizeCognitoDomain(config.cognitoDomain);
  const clientId = typeof config.cognitoClientId === 'string' ? config.cognitoClientId.trim() : '';
  return {
    domain,
    clientId,
    redirectUri:
      normalizeBaseUrl(config.oauthRedirectUri) ||
      (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : ''),
    logoutUri: typeof window !== 'undefined' ? window.location.origin : '',
  };
}

export function isGoogleAuthConfigured(config) {
  const { domain, clientId } = getCognitoOAuthConfig(config);
  return Boolean(domain && clientId);
}

const inflightGetRequests = new Map();

export async function apiRequest(
  path,
  {
    method = 'GET',
    body,
    token,
    signal,
    headers: extraHeaders = {},
    config,
    fetchImpl = fetch,
    networkErrorMessage = 'Unable to connect. Please check your internet connection and try again.',
  } = {}
) {
  const normalizedMethod = String(method || 'GET').toUpperCase();
  const baseUrl = getApiBaseUrl(config);
  const headers = { ...extraHeaders };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const executeRequest = async () => {
    let res;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        method: normalizedMethod,
        headers,
        signal,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      throw new AuthError(networkErrorMessage, {
        code: 'NETWORK_ERROR',
      });
    }

    const payload = await res.json().catch(() => null);
    if (!res.ok || payload?.success === false) {
      if (res.status === 402 && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(
          new CustomEvent('deadlift:subscription-required', {
            detail: {
              code: payload?.code || 'SUBSCRIPTION_REQUIRED',
              message: payload?.message || 'Active Deadlift Basic subscription required.',
            },
          })
        );
      }
      throw new AuthError(payload?.message || `Request failed (${res.status})`, {
        status: res.status,
        code: payload?.code || 'REQUEST_FAILED',
      });
    }

    return {
      data: payload?.data,
      message: payload?.message || '',
    };
  };

  // Coalesce identical concurrent GETs when un-aborted so duplicate mounts don't fan out network hits
  const canDeduplicate = normalizedMethod === 'GET' && body === undefined && !signal && fetchImpl === fetch;
  if (!canDeduplicate) {
    return executeRequest();
  }

  const dedupKey = `${baseUrl}${path}|${token || ''}|${Object.keys(extraHeaders).length ? JSON.stringify(Object.entries(extraHeaders).sort()) : ''}`;
  const existing = inflightGetRequests.get(dedupKey);
  if (existing) return existing;

  const requestPromise = executeRequest().finally(() => {
    inflightGetRequests.delete(dedupKey);
  });
  inflightGetRequests.set(dedupKey, requestPromise);
  return requestPromise;
}

export async function register({ username, email, password }, options = {}) {
  return apiRequest('/auth/register', {
    method: 'POST',
    body: {
      username: String(username || '').trim(),
      email: String(email || '').trim(),
      password: String(password || ''),
    },
    ...options,
  });
}

export async function verifyEmail({ email, verificationCode }, options = {}) {
  return apiRequest('/auth/verify-email', {
    method: 'POST',
    body: {
      email: String(email || '').trim(),
      verificationCode: String(verificationCode || '').trim(),
    },
    ...options,
  });
}

export async function resendVerificationCode({ email }, options = {}) {
  return apiRequest('/auth/resend-verification', {
    method: 'POST',
    body: { email: String(email || '').trim() },
    ...options,
  });
}

export async function login({ email, password }, options = {}) {
  const { data } = await apiRequest('/auth/login', {
    method: 'POST',
    body: { email: String(email || '').trim(), password: String(password || '') },
    ...options,
  });
  return data;
}

export async function forgotPassword({ email }, options = {}) {
  return apiRequest('/auth/forgot-password', {
    method: 'POST',
    body: { email: String(email || '').trim() },
    ...options,
  });
}

export async function resetPassword({ email, confirmationCode, newPassword }, options = {}) {
  return apiRequest('/auth/reset-password', {
    method: 'POST',
    body: {
      email: String(email || '').trim(),
      confirmationCode: String(confirmationCode || '').trim(),
      newPassword: String(newPassword || ''),
    },
    ...options,
  });
}

/**
 * Fetches current user profile and gym memberships.
 * Uses idToken (not accessToken) because API Gateway HTTP API's JWT authorizer
 * checks `aud`, which Cognito sets on ID tokens.
 */
export async function getCurrentUser(idToken, options = {}) {
  if (!idToken) {
    throw new AuthError('Authentication token is missing', { status: 401, code: 'UNAUTHORIZED' });
  }
  const { data } = await apiRequest('/auth/me', {
    method: 'GET',
    token: idToken,
    ...options,
  });
  return data;
}

export function buildOnboardingPayload(form) {
  const gymName = String(form.gymName || '').trim();
  const city = String(form.city || '').trim();
  if (gymName.length < 2) {
    throw new AuthError('Gym name must be at least 2 characters.', { code: 'INVALID_INPUT' });
  }
  if (city.length < 2) {
    throw new AuthError('City must be at least 2 characters.', { code: 'INVALID_INPUT' });
  }

  const gymLocation = { city };
  for (const field of ['address', 'state', 'country', 'postalCode']) {
    const val = String(form[field] || '').trim();
    if (val) gymLocation[field] = val;
  }

  const rawLat = String(form.lat ?? '').trim();
  const rawLng = String(form.lng ?? '').trim();
  if (rawLat !== '' || rawLng !== '') {
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (
      rawLat === '' ||
      rawLng === '' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      throw new AuthError('Coordinates require valid latitude (-90..90) and longitude (-180..180).', {
        code: 'INVALID_INPUT',
      });
    }
    gymLocation.coordinates = { lat, lng };
  }

  const payload = { gymName, gymLocation };
  const phone = String(form.phone || '').trim();
  if (phone) payload.phone = phone;

  const timezone = String(form.timezone || '').trim();
  if (timezone) payload.timezone = timezone;

  const currency = String(form.currency || '').trim().toUpperCase();
  if (currency) payload.currency = currency;

  if (form.idempotencyKey) {
    payload.idempotencyKey = String(form.idempotencyKey).trim();
  }

  return payload;
}

export async function completeOnboarding(idToken, form, options = {}) {
  if (!idToken) {
    throw new AuthError('Authentication token is missing', { status: 401, code: 'UNAUTHORIZED' });
  }
  const payload = buildOnboardingPayload(form);
  const headers = payload.idempotencyKey ? { 'Idempotency-Key': payload.idempotencyKey } : {};
  const { data } = await apiRequest('/auth/onboarding/complete', {
    method: 'POST',
    token: idToken,
    headers,
    body: payload,
    ...options,
  });
  return data;
}

export async function getUserGyms(idToken, options = {}) {
  if (!idToken) {
    throw new AuthError('Authentication token is missing', { status: 401, code: 'UNAUTHORIZED' });
  }
  const { data } = await apiRequest('/auth/gyms', {
    method: 'GET',
    token: idToken,
    ...options,
  });
  return data;
}

export async function switchGym(idToken, gymId, options = {}) {
  if (!idToken) {
    throw new AuthError('Authentication token is missing', { status: 401, code: 'UNAUTHORIZED' });
  }
  const { data } = await apiRequest('/auth/gyms/switch', {
    method: 'POST',
    token: idToken,
    body: { gymId },
    ...options,
  });
  return data;
}

function toBase64Url(bytes) {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomBase64Url(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function sha256Base64Url(value) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return toBase64Url(new Uint8Array(digest));
}

export async function buildGoogleAuthorizeUrl({
  config,
  storage = typeof window !== 'undefined' ? window.sessionStorage : null,
} = {}) {
  const { domain, clientId, redirectUri } = getCognitoOAuthConfig(config);
  if (!domain || !clientId) {
    throw new AuthError(
      'Google sign-in is currently unavailable. Please sign in with email and password.',
      { code: 'CONFIG_ERROR' }
    );
  }
  if (!isValidDomainUrl(domain)) {
    throw new AuthError(
      'Google sign-in is temporarily misconfigured. Please contact support.',
      { code: 'CONFIG_ERROR' }
    );
  }
  if (!storage) {
    throw new AuthError('Browser sessionStorage is unavailable', { code: 'STORAGE_UNAVAILABLE' });
  }

  const state = randomBase64Url(24);
  const codeVerifier = randomBase64Url(32);
  const codeChallenge = await sha256Base64Url(codeVerifier);

  storage.setItem(PKCE_STORAGE_KEY, JSON.stringify({ state, codeVerifier }));

  const params = new URLSearchParams({
    identity_provider: 'Google',
    redirect_uri: redirectUri,
    response_type: 'code',
    client_id: clientId,
    scope: 'openid email profile',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
  });

  return `${domain}/oauth2/authorize?${params.toString()}`;
}

export async function startGoogleLogin(options = {}) {
  const url = await buildGoogleAuthorizeUrl(options);
  window.location.assign(url);
}

export async function completeGoogleLogin({
  search = typeof window !== 'undefined' ? window.location.search : '',
  config,
  storage = typeof window !== 'undefined' ? window.sessionStorage : null,
  fetchImpl = fetch,
} = {}) {
  const params = new URLSearchParams(search);
  const oauthError = params.get('error');
  if (oauthError) {
    throw new AuthError(params.get('error_description') || oauthError, { code: 'OAUTH_ERROR' });
  }

  const code = params.get('code');
  const returnedState = params.get('state');
  if (!code || !returnedState) {
    throw new AuthError('Missing authorization code in Google callback.', {
      code: 'OAUTH_INVALID_CALLBACK',
    });
  }

  const rawStored = storage?.getItem(PKCE_STORAGE_KEY);
  storage?.removeItem(PKCE_STORAGE_KEY);

  let stored = null;
  try {
    stored = rawStored ? JSON.parse(rawStored) : null;
  } catch {
    stored = null;
  }

  if (!stored?.state || !stored?.codeVerifier || stored.state !== returnedState) {
    throw new AuthError('Sign-in session expired or did not match. Please try again.', {
      code: 'OAUTH_STATE_MISMATCH',
    });
  }

  const { domain, clientId, redirectUri } = getCognitoOAuthConfig(config);
  if (!domain || !clientId) {
    throw new AuthError('Google sign-in is currently unavailable.', { code: 'CONFIG_ERROR' });
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: clientId,
    code,
    redirect_uri: redirectUri,
    code_verifier: stored.codeVerifier,
  });

  let res;
  try {
    res = await fetchImpl(`${domain}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  } catch {
    throw new AuthError('Unable to complete Google sign-in. Please try again.', {
      code: 'NETWORK_ERROR',
    });
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.id_token || !data?.access_token) {
    throw new AuthError(data?.error_description || data?.error || 'Google token exchange failed.', {
      status: res.status,
      code: data?.error || 'OAUTH_TOKEN_ERROR',
    });
  }

  return {
    accessToken: data.access_token,
    idToken: data.id_token,
    refreshToken: data.refresh_token || null,
    expiresIn: data.expires_in || 3600,
    tokenType: data.token_type || 'Bearer',
  };
}

export function getGoogleLogoutUrl(config) {
  const { domain, clientId, logoutUri } = getCognitoOAuthConfig(config);
  if (!domain || !clientId || !logoutUri) return null;
  const params = new URLSearchParams({
    client_id: clientId,
    logout_uri: logoutUri,
  });
  return `${domain}/logout?${params.toString()}`;
}
