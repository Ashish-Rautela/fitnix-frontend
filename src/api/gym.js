import { apiRequest, AuthError, getDefaultStorage } from './auth.js';
import { assertAuth, assertAuthAndGym, trimStr, validatePhoneInput } from './validators.js';

export const CHECKIN_MODES = ['QR_ONLY', 'MANUAL_ONLY', 'QR_AND_MANUAL'];
export const GYM_STATUSES = ['ACTIVE', 'INACTIVE'];
export const GYM_CURRENCY_STORAGE_KEY = 'deadlift.gym.currency.v1';

export function loadStoredGymCurrency(gymId, storage = getDefaultStorage()) {
  const cleanId = trimStr(gymId);
  if (!cleanId || !storage) return null;
  try {
    const raw = storage.getItem(GYM_CURRENCY_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    const code = trimStr(map?.[cleanId]).toUpperCase();
    return /^[A-Z]{3}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

export function saveStoredGymCurrency(gymId, currency, storage = getDefaultStorage()) {
  if (!storage) return;
  try {
    if (gymId === null && currency === null) {
      storage.removeItem(GYM_CURRENCY_STORAGE_KEY);
      return;
    }
    const cleanId = trimStr(gymId);
    const cleanCode = trimStr(currency).toUpperCase();
    if (!cleanId) return;
    let map = {};
    try {
      const existing = storage.getItem(GYM_CURRENCY_STORAGE_KEY);
      if (existing) map = JSON.parse(existing) || {};
    } catch {
      map = {};
    }
    if (!/^[A-Z]{3}$/.test(cleanCode)) {
      delete map[cleanId];
    } else {
      map[cleanId] = cleanCode;
    }
    storage.setItem(GYM_CURRENCY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private mode errors.
  }
}

function gymRequest(path, options = {}) {
  return apiRequest(path, {
    networkErrorMessage:
      'Unable to connect to gym settings. Check your internet connection and try again.',
    ...options,
  });
}

export function buildLocationPayload(form) {
  const city = trimStr(form?.city);
  if (city.length < 2 || city.length > 100) {
    throw new AuthError('City must be between 2 and 100 characters.', { code: 'INVALID_INPUT' });
  }
  const location = { city };
  for (const field of ['address', 'state', 'postalCode']) {
    const val = trimStr(form?.[field]);
    if (val) location[field] = val;
  }
  const country = trimStr(form?.country);
  if (country) {
    location.country = country.length === 2 ? country.toUpperCase() : country;
  }

  const rawLat = trimStr(form?.lat);
  const rawLng = trimStr(form?.lng);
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
    location.coordinates = { lat, lng };
  }
  return location;
}

export function buildCreateGymPayload(form = {}) {
  const gymName = trimStr(form.gymName);
  if (gymName.length < 2 || gymName.length > 100) {
    throw new AuthError('Gym name must be between 2 and 100 characters.', {
      code: 'INVALID_INPUT',
    });
  }
  const payload = {
    gymName,
    gymLocation: buildLocationPayload(form),
  };

  const phone = trimStr(form.phone);
  if (phone) payload.phone = validatePhoneInput(phone);

  const description = trimStr(form.description);
  if (description) {
    if (description.length < 2 || description.length > 500) {
      throw new AuthError('Description must be between 2 and 500 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.description = description;
  }

  const operatingHours = trimStr(form.operatingHours);
  if (operatingHours) {
    if (operatingHours.length < 2 || operatingHours.length > 250) {
      throw new AuthError('Operating hours must be between 2 and 250 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.operatingHours = operatingHours;
  }

  const timezone = trimStr(form.timezone);
  if (timezone) payload.timezone = timezone;

  const currency = trimStr(form.currency).toUpperCase();
  if (currency) {
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new AuthError('Currency must be a 3-letter ISO code (e.g. INR, USD).', {
        code: 'INVALID_INPUT',
      });
    }
    payload.currency = currency;
  }

  if (form.checkinMode) {
    const mode = trimStr(form.checkinMode).toUpperCase();
    if (!CHECKIN_MODES.includes(mode)) {
      throw new AuthError('Invalid check-in mode.', { code: 'INVALID_INPUT' });
    }
    payload.checkinMode = mode;
  }

  if (form.autoRenewReminderDays !== undefined && trimStr(form.autoRenewReminderDays) !== '') {
    const days = Number(form.autoRenewReminderDays);
    if (!Number.isInteger(days) || days < 1 || days > 60) {
      throw new AuthError('Reminder days must be a whole number between 1 and 60.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.autoRenewReminderDays = days;
  }

  if (form.setAsDefault !== undefined) {
    payload.setAsDefault = Boolean(form.setAsDefault);
  }

  return payload;
}

export function buildUpdateGymPayload(form = {}) {
  const payload = {};
  if ('gymName' in form && form.gymName !== undefined) {
    const gymName = trimStr(form.gymName);
    if (gymName.length < 2 || gymName.length > 100) {
      throw new AuthError('Gym name must be between 2 and 100 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.gymName = gymName;
  }
  if ('city' in form || 'location' in form || 'gymLocation' in form) {
    payload.gymLocation = buildLocationPayload(form.gymLocation || form.location || form);
  }
  if ('phone' in form && form.phone !== undefined) {
    const phone = form.phone === null ? '' : trimStr(form.phone);
    payload.phone = phone ? validatePhoneInput(phone) : null;
  }
  if ('description' in form && form.description !== undefined) {
    const desc = form.description === null ? '' : trimStr(form.description);
    if (desc && (desc.length < 2 || desc.length > 500)) {
      throw new AuthError('Description must be between 2 and 500 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.description = desc || null;
  }
  if ('operatingHours' in form && form.operatingHours !== undefined) {
    if (form.operatingHours === null || form.operatingHours === '') {
      payload.operatingHours = null;
    } else if (typeof form.operatingHours === 'string') {
      const hours = trimStr(form.operatingHours);
      if (hours && (hours.length < 2 || hours.length > 250)) {
        throw new AuthError('Operating hours must be between 2 and 250 characters.', {
          code: 'INVALID_INPUT',
        });
      }
      payload.operatingHours = hours || null;
    } else {
      payload.operatingHours = form.operatingHours;
    }
  }
  if ('status' in form && form.status !== undefined && form.status !== '') {
    const status = trimStr(form.status).toUpperCase();
    if (!GYM_STATUSES.includes(status)) {
      throw new AuthError('Gym status must be ACTIVE or INACTIVE.', { code: 'INVALID_INPUT' });
    }
    payload.status = status;
  }

  if (Object.keys(payload).length === 0) {
    throw new AuthError('Provide at least one gym field to update.', { code: 'INVALID_INPUT' });
  }
  return payload;
}

export function buildGymSettingsPayload(form = {}) {
  const payload = {};
  if ('timezone' in form && form.timezone !== undefined && trimStr(form.timezone)) {
    const tz = trimStr(form.timezone);
    if (tz.length < 2 || tz.length > 60) {
      throw new AuthError('Timezone must be between 2 and 60 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.timezone = tz;
  }
  if ('currency' in form && form.currency !== undefined && trimStr(form.currency)) {
    const currency = trimStr(form.currency).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new AuthError('Currency must be a 3-letter ISO code (e.g. INR, USD).', {
        code: 'INVALID_INPUT',
      });
    }
    payload.currency = currency;
  }
  if ('checkinMode' in form && form.checkinMode !== undefined && trimStr(form.checkinMode)) {
    const mode = trimStr(form.checkinMode).toUpperCase();
    if (!CHECKIN_MODES.includes(mode)) {
      throw new AuthError('Invalid check-in mode.', { code: 'INVALID_INPUT' });
    }
    payload.checkinMode = mode;
  }
  if (
    'autoRenewReminderDays' in form &&
    form.autoRenewReminderDays !== undefined &&
    trimStr(form.autoRenewReminderDays) !== ''
  ) {
    const days = Number(form.autoRenewReminderDays);
    if (!Number.isInteger(days) || days < 1 || days > 60) {
      throw new AuthError('Reminder days must be a whole number between 1 and 60.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.autoRenewReminderDays = days;
  }
  if ('defaultMemberPassword' in form && form.defaultMemberPassword !== undefined) {
    const pwd =
      form.defaultMemberPassword === null ? '' : String(form.defaultMemberPassword).trim();
    if (pwd && (pwd.length < 4 || pwd.length > 128)) {
      throw new AuthError('Default member password must be 4–128 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.defaultMemberPassword = pwd || null;
  }

  if (Object.keys(payload).length === 0) {
    throw new AuthError('Provide at least one setting to update.', { code: 'INVALID_INPUT' });
  }
  return payload;
}

export async function createGym(idToken, form, options = {}) {
  assertAuth(idToken);
  const body = buildCreateGymPayload(form);
  const { data } = await gymRequest('/gyms', {
    method: 'POST',
    token: idToken,
    body,
    ...options,
  });
  return data;
}

export async function getGym(idToken, gymId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await gymRequest(`/gyms/${encodeURIComponent(trimStr(gymId))}`, {
    method: 'GET',
    token: idToken,
    ...options,
  });
  return data;
}

export async function updateGym(idToken, gymId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const body = buildUpdateGymPayload(form);
  const { data } = await gymRequest(`/gyms/${encodeURIComponent(trimStr(gymId))}`, {
    method: 'PATCH',
    token: idToken,
    body,
    ...options,
  });
  return data?.gym;
}

export async function updateGymSettings(idToken, gymId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const body = buildGymSettingsPayload(form);
  const { data } = await gymRequest(`/gyms/${encodeURIComponent(trimStr(gymId))}/settings`, {
    method: 'PATCH',
    token: idToken,
    body,
    ...options,
  });
  return data?.settings;
}
