import { apiRequest, AuthError } from './auth.js';
import {
  assertAuthAndGym,
  trimStr,
  validateEmailInput,
  validateIsoDateInput,
  validatePhoneInput,
} from './validators.js';

export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'TRIAL', 'CONVERTED', 'LOST'];
export const CREATE_LEAD_STATUSES = ['NEW', 'CONTACTED', 'TRIAL'];
export const UPDATE_LEAD_STATUSES = ['NEW', 'CONTACTED', 'TRIAL', 'LOST'];
export const LEAD_SOURCES = ['WALK_IN', 'INSTAGRAM', 'GOOGLE', 'REFERRAL', 'WEBSITE', 'OTHER'];

function crmRequest(path, options = {}) {
  return apiRequest(path, {
    networkErrorMessage:
      'Unable to reach the CRM leads service (network or CORS error). Ensure the backend crmservice is deployed and check VITE_API_BASE_URL.',
    ...options,
  });
}

export function buildCreateLeadPayload(form = {}) {
  const fullName = trimStr(form.fullName);
  if (fullName.length < 2 || fullName.length > 120) {
    throw new AuthError('Full name must be between 2 and 120 characters.', {
      code: 'INVALID_INPUT',
    });
  }
  const payload = {
    fullName,
    phone: validatePhoneInput(form.phone),
  };

  if (trimStr(form.email)) {
    payload.email = validateEmailInput(form.email);
  }
  if (trimStr(form.source)) {
    const source = trimStr(form.source).toUpperCase();
    if (!LEAD_SOURCES.includes(source)) {
      throw new AuthError('Invalid lead source.', { code: 'INVALID_INPUT' });
    }
    payload.source = source;
  }
  if (trimStr(form.status)) {
    const status = trimStr(form.status).toUpperCase();
    if (!CREATE_LEAD_STATUSES.includes(status)) {
      throw new AuthError('Initial lead status must be NEW, CONTACTED, or TRIAL.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.status = status;
  }
  for (const idField of ['interestedPlanId', 'assignedStaffId', 'referredByMemberId']) {
    const val = trimStr(form[idField]);
    if (val) payload[idField] = val;
  }
  if (trimStr(form.followUpDate)) {
    payload.followUpDate = validateIsoDateInput(form.followUpDate, 'Follow-up date');
  }
  const notes = trimStr(form.notes);
  if (notes) {
    if (notes.length > 500) {
      throw new AuthError('Notes must be 500 characters or fewer.', { code: 'INVALID_INPUT' });
    }
    payload.notes = notes;
  }
  return payload;
}

export function buildUpdateLeadPayload(form = {}) {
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
  if ('email' in form && form.email !== undefined) {
    const email = form.email === null ? '' : trimStr(form.email);
    payload.email = email ? validateEmailInput(email) : null;
  }
  if ('source' in form && form.source !== undefined && trimStr(form.source)) {
    const source = trimStr(form.source).toUpperCase();
    if (!LEAD_SOURCES.includes(source)) {
      throw new AuthError('Invalid lead source.', { code: 'INVALID_INPUT' });
    }
    payload.source = source;
  }
  if ('status' in form && form.status !== undefined && trimStr(form.status)) {
    const status = trimStr(form.status).toUpperCase();
    if (!UPDATE_LEAD_STATUSES.includes(status)) {
      throw new AuthError('Status must be NEW, CONTACTED, TRIAL, or LOST.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.status = status;
  }
  for (const nullableId of ['interestedPlanId', 'assignedStaffId']) {
    if (nullableId in form && form[nullableId] !== undefined) {
      const val = form[nullableId] === null ? '' : trimStr(form[nullableId]);
      payload[nullableId] = val || null;
    }
  }
  if ('followUpDate' in form && form.followUpDate !== undefined) {
    const val = form.followUpDate === null ? '' : trimStr(form.followUpDate);
    payload.followUpDate = val ? validateIsoDateInput(val, 'Follow-up date') : null;
  }
  if ('notes' in form && form.notes !== undefined) {
    const notes = form.notes === null ? '' : trimStr(form.notes);
    if (notes && notes.length > 500) {
      throw new AuthError('Notes must be 500 characters or fewer.', { code: 'INVALID_INPUT' });
    }
    payload.notes = notes || null;
  }

  if (Object.keys(payload).length === 0) {
    throw new AuthError('Provide at least one lead field to update.', { code: 'INVALID_INPUT' });
  }
  return payload;
}

export function buildConvertLeadPayload(form = {}) {
  const payload = {};
  if ('allowMultipleCheckins' in form && form.allowMultipleCheckins !== undefined) {
    payload.allowMultipleCheckins = Boolean(form.allowMultipleCheckins);
  }
  const gender = trimStr(form.gender).toUpperCase();
  if (gender) {
    if (!['MALE', 'FEMALE', 'OTHER'].includes(gender)) {
      throw new AuthError('Gender must be MALE, FEMALE, or OTHER.', { code: 'INVALID_INPUT' });
    }
    payload.gender = gender;
  }
  if (trimStr(form.dateOfBirth)) {
    payload.dateOfBirth = validateIsoDateInput(form.dateOfBirth, 'Date of birth');
  }
  const address = trimStr(form.address);
  if (address) {
    if (address.length < 2 || address.length > 250) {
      throw new AuthError('Address must be 2–250 characters.', { code: 'INVALID_INPUT' });
    }
    payload.address = address;
  }
  const emergencyContact = trimStr(form.emergencyContact);
  if (emergencyContact) {
    if (emergencyContact.length < 2 || emergencyContact.length > 120) {
      throw new AuthError('Emergency contact must be 2–120 characters.', { code: 'INVALID_INPUT' });
    }
    payload.emergencyContact = emergencyContact;
  }
  const notes = trimStr(form.notes);
  if (notes) {
    if (notes.length > 500) {
      throw new AuthError('Notes must be 500 characters or fewer.', { code: 'INVALID_INPUT' });
    }
    payload.notes = notes;
  }
  const planId = trimStr(form.planId);
  if (planId) {
    payload.planId = planId;
    if (trimStr(form.startDate)) {
      payload.startDate = validateIsoDateInput(form.startDate, 'Start date');
    }
  }
  return payload;
}

export async function listLeads(idToken, gymId, filters = {}, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const qs = new URLSearchParams();
  if (filters.status) qs.set('status', trimStr(filters.status).toUpperCase());
  if (filters.source) qs.set('source', trimStr(filters.source).toUpperCase());
  if (trimStr(filters.assignedStaffId)) qs.set('assignedStaffId', trimStr(filters.assignedStaffId));
  if (trimStr(filters.followUpBefore)) {
    qs.set('followUpBefore', validateIsoDateInput(filters.followUpBefore, 'Follow-up date'));
  }
  if (trimStr(filters.search)) qs.set('search', trimStr(filters.search));
  if (filters.limit) qs.set('limit', String(filters.limit));
  if (filters.cursor) qs.set('cursor', String(filters.cursor));
  const query = qs.toString();
  const path = `/gyms/${encodeURIComponent(trimStr(gymId))}/leads${query ? `?${query}` : ''}`;
  const { data } = await crmRequest(path, { method: 'GET', token: idToken, ...options });
  return data;
}

export async function getLead(idToken, gymId, leadId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await crmRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/leads/${encodeURIComponent(trimStr(leadId))}`,
    { method: 'GET', token: idToken, ...options }
  );
  return data?.lead;
}

export async function createLead(idToken, gymId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const body = buildCreateLeadPayload(form);
  const { data } = await crmRequest(`/gyms/${encodeURIComponent(trimStr(gymId))}/leads`, {
    method: 'POST',
    token: idToken,
    body,
    ...options,
  });
  return data?.lead;
}

export async function updateLead(idToken, gymId, leadId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const body = buildUpdateLeadPayload(form);
  const { data } = await crmRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/leads/${encodeURIComponent(trimStr(leadId))}`,
    { method: 'PATCH', token: idToken, body, ...options }
  );
  return data?.lead;
}

export async function convertLead(idToken, gymId, leadId, form = {}, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const body = buildConvertLeadPayload(form);
  const { data } = await crmRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/leads/${encodeURIComponent(trimStr(leadId))}/convert`,
    { method: 'POST', token: idToken, body, ...options }
  );
  return data;
}

export async function deleteLead(idToken, gymId, leadId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await crmRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/leads/${encodeURIComponent(trimStr(leadId))}`,
    { method: 'DELETE', token: idToken, ...options }
  );
  return data?.lead;
}
