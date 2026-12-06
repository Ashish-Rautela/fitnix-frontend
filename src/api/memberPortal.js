import { apiRequest, AuthError } from './auth.js';
import { assertAuth, trimStr, validateIsoDateInput, validatePhoneInput } from './validators.js';

function memberPortalRequest(path, options = {}) {
  return apiRequest(path, {
    networkErrorMessage:
      'Unable to reach the Fitnix member portal service. Check your connection and VITE_API_BASE_URL.',
    ...options,
  });
}

export async function memberLogin({ phone, password, gymId } = {}, options = {}) {
  const cleanPhone = validatePhoneInput(phone);
  const rawPassword = typeof password === 'string' ? password : String(password ?? '');
  if (!rawPassword) {
    throw new AuthError('Password is required.', { code: 'INVALID_INPUT' });
  }
  const body = { phone: cleanPhone, password: rawPassword };
  const cleanGymId = trimStr(gymId);
  if (cleanGymId) {
    body.gymId = cleanGymId;
  }
  const { data } = await memberPortalRequest('/member/auth/login', {
    method: 'POST',
    body,
    ...options,
  });
  return data;
}

export async function changeMemberPassword(
  memberToken,
  { currentPassword, newPassword } = {},
  options = {}
) {
  assertAuth(memberToken);
  const cur = typeof currentPassword === 'string' ? currentPassword : '';
  const next = typeof newPassword === 'string' ? newPassword : '';
  if (!cur) {
    throw new AuthError('Current password is required.', { code: 'INVALID_INPUT' });
  }
  if (next.length < 4 || next.length > 128) {
    throw new AuthError('New password must be between 4 and 128 characters.', {
      code: 'WEAK_PASSWORD',
    });
  }
  if (cur === next) {
    throw new AuthError('New password must be different from current password.', {
      code: 'INVALID_INPUT',
    });
  }
  const { data } = await memberPortalRequest('/member/auth/change-password', {
    method: 'POST',
    token: memberToken,
    body: { currentPassword: cur, newPassword: next },
    ...options,
  });
  return data;
}

export async function getMemberSelf(memberToken, options = {}) {
  assertAuth(memberToken);
  const { data } = await memberPortalRequest('/member/me', {
    method: 'GET',
    token: memberToken,
    ...options,
  });
  return data;
}

export async function scanQrCheckIn(memberToken, { code, gymId } = {}, options = {}) {
  assertAuth(memberToken);
  const cleanCode = trimStr(code);
  if (cleanCode.length < 4 || cleanCode.length > 256) {
    throw new AuthError('QR code must be between 4 and 256 characters.', { code: 'INVALID_INPUT' });
  }
  const body = { code: cleanCode };
  const cleanGymId = trimStr(gymId);
  if (cleanGymId) {
    body.gymId = cleanGymId;
  }
  const { data } = await memberPortalRequest('/member/attendance/qr-scan', {
    method: 'POST',
    token: memberToken,
    body,
    ...options,
  });
  return data?.checkIn;
}

export async function getMyAttendanceProgress(
  memberToken,
  { startDate, endDate } = {},
  options = {}
) {
  assertAuth(memberToken);
  const qs = new URLSearchParams();
  if (startDate) qs.set('startDate', validateIsoDateInput(startDate, 'Start date'));
  if (endDate) qs.set('endDate', validateIsoDateInput(endDate, 'End date'));
  const query = qs.toString();
  const { data } = await memberPortalRequest(`/member/me/attendance${query ? `?${query}` : ''}`, {
    method: 'GET',
    token: memberToken,
    ...options,
  });
  return data;
}
