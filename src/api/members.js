import { apiRequest, AuthError } from './auth.js';
import {
  assertAuthAndGym,
  trimStr,
  validateIsoDateInput,
  validatePhoneInput,
} from './validators.js';

export const MEMBER_STATUSES = ['ACTIVE', 'INACTIVE', 'ARCHIVED'];
export const MEMBERSHIP_STATUSES = ['NONE', 'ACTIVE', 'EXPIRED'];
export const GENDERS = ['MALE', 'FEMALE', 'OTHER'];

function membersRequest(path, options = {}) {
  return apiRequest(path, {
    networkErrorMessage:
      'Unable to connect to member records. Check your internet connection and try again.',
    ...options,
  });
}

export function normalizePlanFeatures(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(/\r?\n/);
  const cleaned = list.map((item) => trimStr(item)).filter(Boolean);
  if (cleaned.length > 25) {
    throw new AuthError('Plan cannot have more than 25 features.', { code: 'INVALID_INPUT' });
  }
  for (const item of cleaned) {
    if (item.length > 120) {
      throw new AuthError('Each plan feature must be 120 characters or fewer.', {
        code: 'INVALID_INPUT',
      });
    }
  }
  return cleaned;
}

export function buildCreateMemberPayload(form) {
  const fullName = trimStr(form?.fullName);
  if (fullName.length < 2 || fullName.length > 120) {
    throw new AuthError('Full name must be between 2 and 120 characters.', {
      code: 'INVALID_INPUT',
    });
  }

  const payload = {
    fullName,
    phone: validatePhoneInput(form?.phone),
  };

  for (const field of ['email', 'address', 'emergencyContact', 'notes']) {
    const val = trimStr(form?.[field]);
    if (val) payload[field] = val;
  }

  const gender = trimStr(form?.gender).toUpperCase();
  if (gender) {
    if (!GENDERS.includes(gender)) {
      throw new AuthError('Gender must be MALE, FEMALE, or OTHER.', { code: 'INVALID_INPUT' });
    }
    payload.gender = gender;
  }

  const dateOfBirth = trimStr(form?.dateOfBirth);
  if (dateOfBirth) {
    payload.dateOfBirth = validateIsoDateInput(dateOfBirth, 'Date of birth');
  }

  const planId = trimStr(form?.planId);
  if (planId) {
    payload.planId = planId;
    const startDate = trimStr(form?.startDate);
    if (startDate) {
      payload.startDate = validateIsoDateInput(startDate, 'Start date');
    }
  }

  if (form?.allowMultipleCheckins !== undefined) {
    payload.allowMultipleCheckins = Boolean(form.allowMultipleCheckins);
  }

  return payload;
}

export function buildUpdateMemberPayload(form = {}) {
  const payload = {};

  if ('fullName' in form && form.fullName !== undefined) {
    const fullName = trimStr(form.fullName);
    if (fullName.length < 2 || fullName.length > 120) {
      throw new AuthError('Full name must be between 2 and 120 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.fullName = fullName;
  }

  if ('phone' in form && form.phone !== undefined) {
    payload.phone = validatePhoneInput(form.phone);
  }

  for (const field of ['email', 'address', 'emergencyContact', 'notes']) {
    if (field in form && form[field] !== undefined) {
      const val = form[field] === null ? '' : trimStr(form[field]);
      payload[field] = val || null;
    }
  }

  if ('gender' in form && form.gender !== undefined) {
    const gender = form.gender === null ? '' : trimStr(form.gender).toUpperCase();
    if (gender && !GENDERS.includes(gender)) {
      throw new AuthError('Gender must be MALE, FEMALE, or OTHER.', { code: 'INVALID_INPUT' });
    }
    payload.gender = gender || null;
  }

  if ('dateOfBirth' in form && form.dateOfBirth !== undefined) {
    const dob = form.dateOfBirth === null ? '' : trimStr(form.dateOfBirth);
    payload.dateOfBirth = dob ? validateIsoDateInput(dob, 'Date of birth') : null;
  }

  if ('status' in form && form.status !== undefined && form.status !== '') {
    const status = trimStr(form.status).toUpperCase();
    if (status !== 'ACTIVE' && status !== 'INACTIVE') {
      throw new AuthError('Status must be ACTIVE or INACTIVE.', { code: 'INVALID_INPUT' });
    }
    payload.status = status;
  }

  if ('allowMultipleCheckins' in form && form.allowMultipleCheckins !== undefined) {
    payload.allowMultipleCheckins = Boolean(form.allowMultipleCheckins);
  }

  if (Object.keys(payload).length === 0) {
    throw new AuthError('Provide at least one field to update.', { code: 'INVALID_INPUT' });
  }

  return payload;
}

export function buildAssignPlanPayload(form) {
  const planId = trimStr(form?.planId);
  if (!planId) {
    throw new AuthError('Select a membership plan.', { code: 'INVALID_INPUT' });
  }
  const payload = { planId };

  const startDate = trimStr(form?.startDate);
  if (startDate) {
    payload.startDate = validateIsoDateInput(startDate, 'Start date');
  }

  const notes = trimStr(form?.notes);
  if (notes) {
    if (notes.length > 500) {
      throw new AuthError('Notes must be 500 characters or fewer.', { code: 'INVALID_INPUT' });
    }
    payload.notes = notes;
  }

  return payload;
}

function validatePlanNumericFields(form, { requireAll }) {
  const out = {};

  if (requireAll || ('durationDays' in form && form.durationDays !== undefined)) {
    const days = Number(form?.durationDays);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      throw new AuthError('Duration must be a whole number between 1 and 3650 days.', {
        code: 'INVALID_INPUT',
      });
    }
    out.durationDays = days;
  }

  if (requireAll || ('price' in form && form.price !== undefined)) {
    const rawPrice = form?.price;
    const price = rawPrice === '' || rawPrice === null ? Number.NaN : Number(rawPrice);
    if (!Number.isFinite(price) || price < 0 || price > 10000000) {
      throw new AuthError('Price must be a number between 0 and 10,000,000.', {
        code: 'INVALID_INPUT',
      });
    }
    out.price = price;
  }

  return out;
}

export function buildCreatePlanPayload(form) {
  const name = trimStr(form?.name);
  if (name.length < 2 || name.length > 100) {
    throw new AuthError('Plan name must be between 2 and 100 characters.', {
      code: 'INVALID_INPUT',
    });
  }

  const payload = {
    name,
    ...validatePlanNumericFields(form, { requireAll: true }),
  };

  const currency = trimStr(form?.currency).toUpperCase();
  if (currency) {
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new AuthError('Currency must be a 3-letter ISO code (e.g. USD, INR).', {
        code: 'INVALID_INPUT',
      });
    }
    payload.currency = currency;
  }

  const description = trimStr(form?.description);
  if (description) {
    payload.description = description;
  }

  if (form?.features !== undefined && form?.features !== null) {
    payload.features = normalizePlanFeatures(form.features);
  }

  return payload;
}

export function buildUpdatePlanPayload(form = {}) {
  const payload = {};

  if ('name' in form && form.name !== undefined) {
    const name = trimStr(form.name);
    if (name.length < 2 || name.length > 100) {
      throw new AuthError('Plan name must be between 2 and 100 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.name = name;
  }

  if ('description' in form && form.description !== undefined) {
    const desc = form.description === null ? '' : trimStr(form.description);
    payload.description = desc || null;
  }

  Object.assign(payload, validatePlanNumericFields(form, { requireAll: false }));

  if ('currency' in form && form.currency !== undefined) {
    const currency = trimStr(form.currency).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new AuthError('Currency must be a 3-letter ISO code (e.g. USD, INR).', {
        code: 'INVALID_INPUT',
      });
    }
    payload.currency = currency;
  }

  if ('features' in form && form.features !== undefined) {
    payload.features = form.features === null ? [] : normalizePlanFeatures(form.features);
  }

  if ('status' in form && form.status !== undefined && form.status !== '') {
    const status = trimStr(form.status).toUpperCase();
    if (status !== 'ACTIVE' && status !== 'INACTIVE') {
      throw new AuthError('Plan status must be ACTIVE or INACTIVE.', { code: 'INVALID_INPUT' });
    }
    payload.status = status;
  }

  if (Object.keys(payload).length === 0) {
    throw new AuthError('Provide at least one plan field to update.', { code: 'INVALID_INPUT' });
  }

  return payload;
}

export async function listMembers(idToken, gymId, filters = {}, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const qs = new URLSearchParams();
  if (filters.status) qs.set('status', String(filters.status).trim().toUpperCase());
  if (filters.membershipStatus) {
    qs.set('membershipStatus', String(filters.membershipStatus).trim().toUpperCase());
  }
  if (filters.search && String(filters.search).trim()) {
    qs.set('search', String(filters.search).trim());
  }
  if (filters.includeArchived) qs.set('includeArchived', 'true');
  if (filters.limit) qs.set('limit', String(filters.limit));
  if (filters.nextToken) qs.set('nextToken', String(filters.nextToken));

  const query = qs.toString();
  const path = `/gyms/${encodeURIComponent(gymId)}/members${query ? `?${query}` : ''}`;
  const { data } = await membersRequest(path, { method: 'GET', token: idToken, ...options });
  return data;
}

export async function getMember(idToken, gymId, memberId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await membersRequest(
    `/gyms/${encodeURIComponent(gymId)}/members/${encodeURIComponent(memberId)}`,
    { method: 'GET', token: idToken, ...options }
  );
  return data?.member;
}

export async function createMember(idToken, gymId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const payload = buildCreateMemberPayload(form);
  const { data } = await membersRequest(`/gyms/${encodeURIComponent(gymId)}/members`, {
    method: 'POST',
    token: idToken,
    body: payload,
    ...options,
  });
  return data?.member;
}

export async function importMembers(
  idToken,
  gymId,
  { members, skipDuplicates = true } = {},
  options = {}
) {
  assertAuthAndGym(idToken, gymId);
  if (!Array.isArray(members) || members.length === 0) {
    throw new AuthError('Provide at least one member row to import.', { code: 'INVALID_INPUT' });
  }
  if (members.length > 100) {
    throw new AuthError('Import batches cannot exceed 100 members per request.', {
      code: 'INVALID_INPUT',
    });
  }
  const normalizedMembers = members.map((item) => {
    const built = buildCreateMemberPayload(item);
    return Number.isInteger(item?.rowIndex) ? { ...built, rowIndex: item.rowIndex } : built;
  });
  const { data } = await membersRequest(`/gyms/${encodeURIComponent(gymId)}/members/import`, {
    method: 'POST',
    token: idToken,
    body: {
      members: normalizedMembers,
      skipDuplicates: Boolean(skipDuplicates),
    },
    ...options,
  });
  return data;
}

export async function updateMember(idToken, gymId, memberId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const payload = buildUpdateMemberPayload(form);
  const { data } = await membersRequest(
    `/gyms/${encodeURIComponent(gymId)}/members/${encodeURIComponent(memberId)}`,
    { method: 'PATCH', token: idToken, body: payload, ...options }
  );
  return data?.member;
}

export async function archiveMember(idToken, gymId, memberId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await membersRequest(
    `/gyms/${encodeURIComponent(gymId)}/members/${encodeURIComponent(memberId)}`,
    { method: 'DELETE', token: idToken, ...options }
  );
  return data;
}

export async function assignMembershipPlan(idToken, gymId, memberId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const payload = buildAssignPlanPayload(form);
  const { data } = await membersRequest(
    `/gyms/${encodeURIComponent(gymId)}/members/${encodeURIComponent(memberId)}/plan`,
    { method: 'POST', token: idToken, body: payload, ...options }
  );
  return data;
}

export async function listPlans(idToken, gymId, { includeInactive = false } = {}, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const query = includeInactive ? '?includeInactive=true' : '';
  const { data } = await membersRequest(`/gyms/${encodeURIComponent(gymId)}/plans${query}`, {
    method: 'GET',
    token: idToken,
    ...options,
  });
  return data;
}

export async function createPlan(idToken, gymId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const payload = buildCreatePlanPayload(form);
  const { data } = await membersRequest(`/gyms/${encodeURIComponent(gymId)}/plans`, {
    method: 'POST',
    token: idToken,
    body: payload,
    ...options,
  });
  return data?.plan;
}

export async function updatePlan(idToken, gymId, planId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const payload = buildUpdatePlanPayload(form);
  const { data } = await membersRequest(
    `/gyms/${encodeURIComponent(gymId)}/plans/${encodeURIComponent(planId)}`,
    { method: 'PATCH', token: idToken, body: payload, ...options }
  );
  return data?.plan;
}

export async function deactivatePlan(idToken, gymId, planId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await membersRequest(
    `/gyms/${encodeURIComponent(gymId)}/plans/${encodeURIComponent(planId)}`,
    { method: 'DELETE', token: idToken, ...options }
  );
  return data;
}

export async function resetMemberPassword(idToken, gymId, memberId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const cleanMemberId = trimStr(memberId);
  if (!cleanMemberId) {
    throw new AuthError('Member ID is required.', { code: 'INVALID_INPUT' });
  }
  const { data } = await membersRequest(
    `/gyms/${encodeURIComponent(gymId)}/members/${encodeURIComponent(cleanMemberId)}/reset-password`,
    { method: 'POST', token: idToken, ...options }
  );
  return data;
}

export async function getDefaultMemberPasswordSettings(idToken, gymId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await membersRequest(
    `/gyms/${encodeURIComponent(gymId)}/member-settings/default-password`,
    { method: 'GET', token: idToken, ...options }
  );
  return data;
}

export async function updateDefaultMemberPasswordSettings(
  idToken,
  gymId,
  { defaultPassword, resetToGymName } = {},
  options = {}
) {
  assertAuthAndGym(idToken, gymId);
  let body;
  if (resetToGymName) {
    body = { resetToGymName: true };
  } else {
    const pwd = trimStr(defaultPassword);
    if (pwd.length < 2 || pwd.length > 100) {
      throw new AuthError('Default member password must be 2–100 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    body = { defaultPassword: pwd };
  }

  const { data } = await membersRequest(
    `/gyms/${encodeURIComponent(gymId)}/member-settings/default-password`,
    { method: 'PUT', token: idToken, body, ...options }
  );
  return data;
}
