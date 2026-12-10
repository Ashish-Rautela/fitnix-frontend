import { apiRequest, AuthError } from './auth.js';

export const DASHBOARD_PERIODS = [7, 30, 90];

export async function getDashboardAnalytics(idToken, gymId, { days = 30 } = {}, options = {}) {
  if (!idToken) {
    throw new AuthError('Authentication token is missing', { status: 401, code: 'UNAUTHORIZED' });
  }
  const normalizedGymId = String(gymId || '').trim();
  if (!normalizedGymId) {
    throw new AuthError('Active gym ID is missing.', { status: 400, code: 'INVALID_INPUT' });
  }

  const parsedDays = Number(days);
  if (!Number.isInteger(parsedDays) || parsedDays < 7 || parsedDays > 90) {
    throw new AuthError('Dashboard period must be an integer between 7 and 90 days.', {
      status: 400,
      code: 'INVALID_INPUT',
    });
  }

  const { data } = await apiRequest(
    `/gyms/${encodeURIComponent(normalizedGymId)}/analytics/dashboard?days=${parsedDays}`,
    {
      method: 'GET',
      token: idToken,
      networkErrorMessage:
        'Unable to load dashboard analytics. Check your internet connection and try again.',
      ...options,
    }
  );

  return data;
}
