import { apiRequest, AuthError } from './auth.js';
import {
  assertAuth,
  assertAuthAndGym,
  trimStr,
  validateEmailInput,
  validateIsoDateInput,
  validatePhoneInput,
} from './validators.js';

export const STAFF_ROLES = ['ADMIN', 'MANAGER', 'TRAINER', 'STAFF'];
export const STAFF_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'ARCHIVED'];
export const STAFF_EDIT_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED'];

function staffRequest(path, options = {}) {
  return apiRequest(path, {
    networkErrorMessage:
      'Unable to connect to staff management. Check your internet connection and try again.',
    ...options,
  });
}

function validateSalary(raw) {
  const salary = Number(raw);
  if (!Number.isFinite(salary) || salary < 0 || salary > 10000000) {
    throw new AuthError('Salary must be a number between 0 and 10,000,000.', {
      code: 'INVALID_INPUT',
    });
  }
  return salary;
}

export function buildCreateStaffPayload(form = {}) {
  const fullName = trimStr(form.fullName);
  if (fullName.length < 2 || fullName.length > 120) {
    throw new AuthError('Full name must be between 2 and 120 characters.', {
      code: 'INVALID_INPUT',
    });
  }
  const role = trimStr(form.role).toUpperCase();
  if (!STAFF_ROLES.includes(role)) {
    throw new AuthError('Role must be ADMIN, MANAGER, TRAINER, or STAFF.', {
      code: 'INVALID_INPUT',
    });
  }

  const payload = {
    fullName,
    phone: validatePhoneInput(form.phone),
    role,
  };

  const emailRaw = trimStr(form.email);
  const grantAccess =
    form.grantAccess !== undefined ? Boolean(form.grantAccess) : Boolean(emailRaw);
  if (grantAccess && !emailRaw) {
    throw new AuthError('Email is required when granting portal access.', {
      code: 'INVALID_INPUT',
    });
  }
  if (emailRaw) {
    payload.email = validateEmailInput(emailRaw);
  }
  if (form.grantAccess !== undefined) {
    payload.grantAccess = grantAccess;
  }

  const spec = trimStr(form.specialization);
  if (spec) {
    if (spec.length < 2 || spec.length > 120) {
      throw new AuthError('Specialization must be between 2 and 120 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.specialization = spec;
  }

  if (form.salary !== undefined && form.salary !== null && trimStr(form.salary) !== '') {
    payload.salary = validateSalary(form.salary);
  }

  const joiningDate = trimStr(form.joiningDate);
  if (joiningDate) {
    payload.joiningDate = validateIsoDateInput(joiningDate, 'Joining date');
  }

  return payload;
}

export function buildUpdateStaffPayload(form = {}) {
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
  if ('specialization' in form && form.specialization !== undefined) {
    const spec = form.specialization === null ? '' : trimStr(form.specialization);
    if (spec && (spec.length < 2 || spec.length > 120)) {
      throw new AuthError('Specialization must be between 2 and 120 characters.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.specialization = spec || null;
  }
  if ('salary' in form && form.salary !== undefined) {
    const raw = form.salary === null ? '' : trimStr(form.salary);
    payload.salary = raw === '' ? null : validateSalary(raw);
  }
  if ('joiningDate' in form && form.joiningDate !== undefined && trimStr(form.joiningDate)) {
    payload.joiningDate = validateIsoDateInput(form.joiningDate, 'Joining date');
  }
  if ('role' in form && form.role !== undefined && trimStr(form.role)) {
    const role = trimStr(form.role).toUpperCase();
    if (!STAFF_ROLES.includes(role)) {
      throw new AuthError('Role must be ADMIN, MANAGER, TRAINER, or STAFF.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.role = role;
  }
  if ('status' in form && form.status !== undefined && trimStr(form.status)) {
    const status = trimStr(form.status).toUpperCase();
    if (!STAFF_EDIT_STATUSES.includes(status)) {
      throw new AuthError('Status must be ACTIVE, INACTIVE, or SUSPENDED.', {
        code: 'INVALID_INPUT',
      });
    }
    payload.status = status;
  }

  if (Object.keys(payload).length === 0) {
    throw new AuthError('Provide at least one staff field to update.', { code: 'INVALID_INPUT' });
  }
  return payload;
}

export async function listStaff(idToken, gymId, filters = {}, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const qs = new URLSearchParams();
  if (filters.role) qs.set('role', trimStr(filters.role).toUpperCase());
  if (filters.status) qs.set('status', trimStr(filters.status).toUpperCase());
  if (filters.includeArchived) qs.set('includeArchived', 'true');
  if (trimStr(filters.search)) qs.set('search', trimStr(filters.search));
  if (filters.limit) qs.set('limit', String(filters.limit));
  if (filters.cursor) qs.set('cursor', String(filters.cursor));
  const query = qs.toString();
  const path = `/gyms/${encodeURIComponent(trimStr(gymId))}/staff${query ? `?${query}` : ''}`;
  const { data } = await staffRequest(path, { method: 'GET', token: idToken, ...options });
  return data;
}

export async function getStaffMember(idToken, gymId, staffId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await staffRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/staff/${encodeURIComponent(trimStr(staffId))}`,
    { method: 'GET', token: idToken, ...options }
  );
  return data?.staff;
}

export async function createStaffMember(idToken, gymId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const body = buildCreateStaffPayload(form);
  const { data } = await staffRequest(`/gyms/${encodeURIComponent(trimStr(gymId))}/staff`, {
    method: 'POST',
    token: idToken,
    body,
    ...options,
  });
  return data;
}

export async function importStaffMembers(
  idToken,
  gymId,
  { staff, skipDuplicates = true } = {},
  options = {}
) {
  assertAuthAndGym(idToken, gymId);
  if (!Array.isArray(staff) || staff.length === 0) {
    throw new AuthError('Provide at least one staff row to import.', { code: 'INVALID_INPUT' });
  }
  if (staff.length > 100) {
    throw new AuthError('Import batches cannot exceed 100 staff records per request.', {
      code: 'INVALID_INPUT',
    });
  }
  const normalizedStaff = staff.map((item) => {
    const built = buildCreateStaffPayload(item);
    return Number.isInteger(item?.rowIndex) ? { ...built, rowIndex: item.rowIndex } : built;
  });
  const { data } = await staffRequest(`/gyms/${encodeURIComponent(trimStr(gymId))}/staff/import`, {
    method: 'POST',
    token: idToken,
    body: {
      staff: normalizedStaff,
      skipDuplicates: Boolean(skipDuplicates),
    },
    ...options,
  });
  return data;
}

export async function updateStaffMember(idToken, gymId, staffId, form, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const body = buildUpdateStaffPayload(form);
  const { data } = await staffRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/staff/${encodeURIComponent(trimStr(staffId))}`,
    { method: 'PATCH', token: idToken, body, ...options }
  );
  return data?.staff;
}

export async function deleteStaffMember(idToken, gymId, staffId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await staffRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/staff/${encodeURIComponent(trimStr(staffId))}`,
    { method: 'DELETE', token: idToken, ...options }
  );
  return data?.staff;
}

export async function listMyStaffInvites(idToken, options = {}) {
  assertAuth(idToken);
  const { data } = await staffRequest('/staff/invites', {
    method: 'GET',
    token: idToken,
    ...options,
  });
  return data;
}

export async function acceptStaffInvite(idToken, gymId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await staffRequest(
    `/staff/invites/${encodeURIComponent(trimStr(gymId))}/accept`,
    { method: 'POST', token: idToken, ...options }
  );
  return data;
}
