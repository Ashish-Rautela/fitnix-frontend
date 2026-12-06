import { AuthError } from './auth.js';

export const PHONE_REGEX = /^[+\d(][+\d\s\-().]{6,24}$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function trimStr(value) {
  return typeof value === 'string' ? value.trim() : String(value ?? '').trim();
}

export function assertAuth(token) {
  if (!token) {
    throw new AuthError('Authentication token is missing', { status: 401, code: 'UNAUTHORIZED' });
  }
}

export function assertAuthAndGym(idToken, gymId) {
  assertAuth(idToken);
  if (!trimStr(gymId)) {
    throw new AuthError('Active gym ID is missing.', { status: 400, code: 'INVALID_INPUT' });
  }
}

export function validatePhoneInput(raw) {
  const phone = trimStr(raw)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
  const digits = phone.replace(/\D/g, '');
  if (
    phone.length < 7 ||
    phone.length > 25 ||
    !PHONE_REGEX.test(phone) ||
    digits.length < 7 ||
    digits.length > 15
  ) {
    throw new AuthError('Enter a valid phone number (with or without +91).', {
      code: 'INVALID_INPUT',
    });
  }
  return phone;
}

export function validateIsoDateInput(raw, label) {
  const value = trimStr(raw);
  if (!ISO_DATE_REGEX.test(value)) {
    throw new AuthError(`${label} must be formatted as YYYY-MM-DD.`, { code: 'INVALID_INPUT' });
  }
  return value;
}

export function validateEmailInput(raw) {
  const email = trimStr(raw).toLowerCase();
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    throw new AuthError('Enter a valid email address.', { code: 'INVALID_INPUT' });
  }
  return email;
}
