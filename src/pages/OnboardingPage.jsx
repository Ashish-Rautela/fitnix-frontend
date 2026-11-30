import { useState } from 'react';
import { completeOnboarding, getCurrentUser } from '../api/auth.js';
import { Alert, Field, inputClass, PageCard } from '../components/ui.jsx';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'];

function getDefaultTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function createIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `onboard-${Date.now()}`;
}

export default function OnboardingPage({ session, onCompleted, onSessionExpired, onSignOut }) {
  const user = session?.me?.user;
  const [idempotencyKey] = useState(createIdempotencyKey);
  const [form, setForm] = useState({
    gymName: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    country: 'IN',
    postalCode: '',
    lat: '',
    lng: '',
    timezone: getDefaultTimezone(),
    currency: 'INR',
  });
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');

  function updateField(field) {
    return (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));
  }

  function handleUseCurrentLocation() {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    setError('');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
        }));
        setLocating(false);
      },
      (geoErr) => {
        setError(geoErr?.message || 'Unable to get current location.');
        setLocating(false);
      },
      { timeout: 10000 }
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);

    const idToken = session.tokens.idToken;
    try {
      await completeOnboarding(idToken, { ...form, idempotencyKey });
      const me = await getCurrentUser(idToken);
      onCompleted(me);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      if (err?.code === 'DUPLICATE_ONBOARDING') {
        try {
          const me = await getCurrentUser(idToken);
          onCompleted(me);
          return;
        } catch (refreshErr) {
          if (refreshErr?.status === 401) {
            onSessionExpired();
            return;
          }
        }
      }
      setError(err?.message || 'Unable to complete onboarding.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageCard
      title="Set up your gym"
      subtitle={`Signed in as ${user?.email || user?.username || user?.userId}`}
      maxWidth="max-w-lg"
      headerRight={
        <button
          type="button"
          onClick={onSignOut}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          Sign out
        </button>
      }
    >
      <Alert type="error">{error}</Alert>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-gray-900">Gym info</h2>

          <Field id="onboard-gym-name" label="Gym name *">
            <input
              id="onboard-gym-name"
              type="text"
              minLength={2}
              maxLength={100}
              required
              value={form.gymName}
              onChange={updateField('gymName')}
              placeholder="Iron Forge Gym"
              className={inputClass}
            />
          </Field>

          <Field id="onboard-phone" label="Phone number *" hint="6–25 characters (e.g. +91 98765 43210)">
            <input
              id="onboard-phone"
              type="tel"
              autoComplete="tel"
              minLength={6}
              maxLength={25}
              required
              value={form.phone}
              onChange={updateField('phone')}
              placeholder="+91 98765 43210"
              className={inputClass}
            />
          </Field>
        </div>

        <div className="space-y-4 border-t border-gray-200 pt-4">
          <h2 className="text-sm font-semibold text-gray-900">Location</h2>

          <Field id="onboard-address" label="Street address">
            <input
              id="onboard-address"
              type="text"
              autoComplete="street-address"
              maxLength={200}
              value={form.address}
              onChange={updateField('address')}
              placeholder="12 MG Road"
              className={inputClass}
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="onboard-city" label="City *">
              <input
                id="onboard-city"
                type="text"
                minLength={2}
                maxLength={100}
                required
                value={form.city}
                onChange={updateField('city')}
                placeholder="Bengaluru"
                className={inputClass}
              />
            </Field>

            <Field id="onboard-state" label="State / Region">
              <input
                id="onboard-state"
                type="text"
                maxLength={100}
                value={form.state}
                onChange={updateField('state')}
                placeholder="Karnataka"
                className={inputClass}
              />
            </Field>

            <Field id="onboard-country" label="Country" hint="2-letter code (e.g. IN) or name">
              <input
                id="onboard-country"
                type="text"
                maxLength={100}
                value={form.country}
                onChange={updateField('country')}
                placeholder="IN"
                className={inputClass}
              />
            </Field>

            <Field id="onboard-postal" label="Postal code">
              <input
                id="onboard-postal"
                type="text"
                autoComplete="postal-code"
                maxLength={20}
                value={form.postalCode}
                onChange={updateField('postalCode')}
                placeholder="560001"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-gray-700">Coordinates (optional)</span>
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={locating || submitting}
                className="text-xs text-gray-700 underline hover:text-gray-900 disabled:opacity-50"
              >
                {locating ? 'Getting location...' : 'Use current location'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field id="onboard-lat" label="Latitude">
                <input
                  id="onboard-lat"
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  value={form.lat}
                  onChange={updateField('lat')}
                  placeholder="12.971599"
                  className={inputClass}
                />
              </Field>
              <Field id="onboard-lng" label="Longitude">
                <input
                  id="onboard-lng"
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  value={form.lng}
                  onChange={updateField('lng')}
                  placeholder="77.594563"
                  className={inputClass}
                />
              </Field>
            </div>
          </div>
        </div>

        <div className="space-y-4 border-t border-gray-200 pt-4">
          <h2 className="text-sm font-semibold text-gray-900">Preferences</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="onboard-timezone" label="Timezone">
              <input
                id="onboard-timezone"
                type="text"
                minLength={2}
                maxLength={60}
                value={form.timezone}
                onChange={updateField('timezone')}
                placeholder="Asia/Kolkata"
                className={inputClass}
              />
            </Field>

            <Field id="onboard-currency" label="Currency">
              <select
                id="onboard-currency"
                value={form.currency}
                onChange={updateField('currency')}
                className={inputClass}
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          aria-busy={submitting}
          className="w-full rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Saving gym...' : 'Complete onboarding'}
        </button>
      </form>
    </PageCard>
  );
}
