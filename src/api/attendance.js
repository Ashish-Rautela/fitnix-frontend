import { apiRequest, AuthError } from './auth.js';
import { assertAuthAndGym, trimStr, validateIsoDateInput } from './validators.js';

function attendanceRequest(path, options = {}) {
  return apiRequest(path, {
    networkErrorMessage:
      'Unable to reach the attendance service (network or CORS error). Ensure the backend attendanceservice is deployed and check VITE_API_BASE_URL.',
    ...options,
  });
}

export async function getQrAttendanceConfig(idToken, gymId, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const { data } = await attendanceRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/attendance/qr`,
    { method: 'GET', token: idToken, ...options }
  );
  return data;
}

export async function updateQrAttendanceConfig(idToken, gymId, { enabled, rotate } = {}, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const body = {};
  if (enabled !== undefined) {
    if (typeof enabled !== 'boolean') {
      throw new AuthError('enabled must be a boolean.', { code: 'INVALID_INPUT' });
    }
    body.enabled = enabled;
  }
  if (rotate !== undefined) {
    if (typeof rotate !== 'boolean') {
      throw new AuthError('rotate must be a boolean.', { code: 'INVALID_INPUT' });
    }
    body.rotate = rotate;
  }
  const { data } = await attendanceRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/attendance/qr`,
    { method: 'POST', token: idToken, body, ...options }
  );
  return data;
}

export async function verifyQrCode({ gymId, code }, options = {}) {
  const cleanGymId = trimStr(gymId);
  const cleanCode = trimStr(code);
  if (!cleanGymId || cleanGymId.length > 128) {
    throw new AuthError('Gym ID is required to verify QR code.', { code: 'INVALID_INPUT' });
  }
  if (cleanCode.length < 4 || cleanCode.length > 256) {
    throw new AuthError('QR code must be between 4 and 256 characters.', { code: 'INVALID_INPUT' });
  }
  const qs = new URLSearchParams({ gymId: cleanGymId, code: cleanCode });
  const { data } = await attendanceRequest(`/attendance/qr/verify?${qs.toString()}`, {
    method: 'GET',
    ...options,
  });
  return data;
}

export async function getDailyAttendance(
  idToken,
  gymId,
  { date, startDate, endDate } = {},
  options = {}
) {
  assertAuthAndGym(idToken, gymId);
  const qs = new URLSearchParams();
  if (startDate || endDate) {
    if (startDate) qs.set('startDate', validateIsoDateInput(startDate, 'Start date'));
    if (endDate) qs.set('endDate', validateIsoDateInput(endDate, 'End date'));
  } else if (date) {
    qs.set('date', validateIsoDateInput(date, 'Date'));
  }
  const query = qs.toString();
  const path = `/gyms/${encodeURIComponent(trimStr(gymId))}/attendance${query ? `?${query}` : ''}`;
  const { data } = await attendanceRequest(path, { method: 'GET', token: idToken, ...options });
  return data;
}

export async function markAttendance(
  idToken,
  gymId,
  { memberId, date, notes, allowMultiple } = {},
  options = {}
) {
  assertAuthAndGym(idToken, gymId);
  const cleanMemberId = trimStr(memberId);
  if (!cleanMemberId || cleanMemberId.length > 128) {
    throw new AuthError('Select a valid member to check in.', { code: 'INVALID_INPUT' });
  }
  const body = { memberId: cleanMemberId };
  if (trimStr(date)) body.date = validateIsoDateInput(date, 'Date');
  const cleanNotes = trimStr(notes);
  if (cleanNotes) {
    if (cleanNotes.length > 300) {
      throw new AuthError('Notes must be 300 characters or fewer.', { code: 'INVALID_INPUT' });
    }
    body.notes = cleanNotes;
  }
  if (allowMultiple !== undefined) {
    body.allowMultiple = Boolean(allowMultiple);
  }
  const { data } = await attendanceRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/attendance/check-in`,
    { method: 'POST', token: idToken, body, ...options }
  );
  return data?.checkIn;
}

export async function checkOutAttendance(
  idToken,
  gymId,
  { memberId, date, checkInId } = {},
  options = {}
) {
  assertAuthAndGym(idToken, gymId);
  const cleanMemberId = trimStr(memberId);
  if (!cleanMemberId || cleanMemberId.length > 128) {
    throw new AuthError('Member ID is required to check out.', { code: 'INVALID_INPUT' });
  }
  const body = { memberId: cleanMemberId };
  if (trimStr(date)) body.date = validateIsoDateInput(date, 'Date');
  if (trimStr(checkInId)) body.checkInId = trimStr(checkInId);
  const { data } = await attendanceRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/attendance/check-out`,
    { method: 'POST', token: idToken, body, ...options }
  );
  return data?.checkIn;
}

export async function getMemberAttendance(
  idToken,
  gymId,
  memberId,
  { startDate, endDate } = {},
  options = {}
) {
  assertAuthAndGym(idToken, gymId);
  const cleanMemberId = trimStr(memberId);
  if (!cleanMemberId) {
    throw new AuthError('Member ID is required.', { code: 'INVALID_INPUT' });
  }
  const qs = new URLSearchParams();
  if (startDate) qs.set('startDate', validateIsoDateInput(startDate, 'Start date'));
  if (endDate) qs.set('endDate', validateIsoDateInput(endDate, 'End date'));
  const query = qs.toString();
  const path = `/gyms/${encodeURIComponent(trimStr(gymId))}/members/${encodeURIComponent(cleanMemberId)}/attendance${query ? `?${query}` : ''}`;
  const { data } = await attendanceRequest(path, { method: 'GET', token: idToken, ...options });
  return data;
}

export async function getStaffDailyAttendance(idToken, gymId, { date } = {}, options = {}) {
  assertAuthAndGym(idToken, gymId);
  const qs = new URLSearchParams();
  if (date) qs.set('date', validateIsoDateInput(date, 'Date'));
  const query = qs.toString();
  const path = `/gyms/${encodeURIComponent(trimStr(gymId))}/attendance/staff${query ? `?${query}` : ''}`;
  const { data } = await attendanceRequest(path, { method: 'GET', token: idToken, ...options });
  return data;
}

export async function recordStaffAttendance(
  idToken,
  gymId,
  { staffId, action = 'CHECK_IN', date, notes } = {},
  options = {}
) {
  assertAuthAndGym(idToken, gymId);
  const cleanStaffId = trimStr(staffId);
  if (!cleanStaffId || cleanStaffId.length > 128) {
    throw new AuthError('Select a valid staff member.', { code: 'INVALID_INPUT' });
  }
  const normalizedAction = trimStr(action).toUpperCase() || 'CHECK_IN';
  if (normalizedAction !== 'CHECK_IN' && normalizedAction !== 'CHECK_OUT') {
    throw new AuthError('Action must be CHECK_IN or CHECK_OUT.', { code: 'INVALID_INPUT' });
  }
  const body = { staffId: cleanStaffId, action: normalizedAction };
  if (trimStr(date)) body.date = validateIsoDateInput(date, 'Date');
  const cleanNotes = trimStr(notes);
  if (cleanNotes && normalizedAction === 'CHECK_IN') {
    if (cleanNotes.length > 300) {
      throw new AuthError('Notes must be 300 characters or fewer.', { code: 'INVALID_INPUT' });
    }
    body.notes = cleanNotes;
  }
  const { data } = await attendanceRequest(
    `/gyms/${encodeURIComponent(trimStr(gymId))}/attendance/staff/check-in`,
    { method: 'POST', token: idToken, body, ...options }
  );
  return data?.checkIn;
}
