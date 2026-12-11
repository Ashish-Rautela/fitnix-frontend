import { useEffect, useState } from 'react';
import { completeOnboarding, getCurrentUser } from '../api/auth.js';
import { acceptStaffInvite, listMyStaffInvites } from '../api/staff.js';
import {
  Alert,
  Field,
  inputClass,
  PageCard,
  primaryBtnClass,
  secondaryBtnClass,
  StatusBadge,
} from '../components/ui.jsx';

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
  const [invites, setInvites] = useState([]);
  const [acceptingGymId, setAcceptingGymId] = useState('');

  useEffect(() => {
    let active = true;
    const idToken = session?.tokens?.idToken;
    if (!idToken) return undefined;
    listMyStaffInvites(idToken)
      .then((res) => {
        if (active) setInvites(res?.invites || []);
      })
      .catch((err) => {
        if (active && err?.status === 401) onSessionExpired();
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.tokens?.idToken]);

  async function handleAcceptInvite(invite) {
    if (acceptingGymId || submitting) return;
    setError('');
    setAcceptingGymId(invite.gymId);
    const idToken = session.tokens.idToken;
    try {
      await acceptStaffInvite(idToken, invite.gymId);
      const me = await getCurrentUser(idToken);
      onCompleted(me);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to accept staff invitation.');
    } finally {
      setAcceptingGymId('');
    }
  }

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
      onCompleted(me, form.currency);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      if (err?.code === 'DUPLICATE_ONBOARDING') {
        try {
          const me = await getCurrentUser(idToken);
          onCompleted(me, form.currency);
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
        <button type="button" onClick={onSignOut} className={secondaryBtnClass}>
          Sign out
        </button>
      }
    >
      <Alert type="error">{error}</Alert>

      {invites.length > 0 && (
        <section className="mb-6 rounded-xl border border-[#F25E18]/40 bg-[#16161C] p-4 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Pending staff invitation{invites.length > 1 ? 's' : ''}
            </h2>
            <p className="text-xs text-zinc-400">
              Join an invited gym workspace directly instead of creating a new gym.
            </p>
          </div>
          <ul className="space-y-2">
            {invites.map((invite) => (
              <li
                key={invite.gymId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#111116] p-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-white break-words">
                      {invite.gymName || invite.gymId}
                    </span>
                    <StatusBadge value={invite.role} />
                  </div>
                  <p className="text-xs text-zinc-400">
                    {invite.fullName} · {invite.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleAcceptInvite(invite)}
                  disabled={Boolean(acceptingGymId)}
                  className={primaryBtnClass}
                >
                  {acceptingGymId === invite.gymId ? 'Joining...' : 'Accept & join gym'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-white">Gym info</h2>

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

        <div className="space-y-4 border-t border-white/10 pt-4">
          <h2 className="text-sm font-semibold text-white">Location</h2>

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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-300">Coordinates (optional)</span>
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={locating || submitting}
                className="text-xs text-[#FF8A4C] underline hover:text-white disabled:opacity-50"
              >
                {locating ? 'Getting location...' : 'Use current location'}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

        <div className="space-y-4 border-t border-white/10 pt-4">
          <h2 className="text-sm font-semibold text-white">Preferences</h2>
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
          className={`w-full py-2.5 text-sm ${primaryBtnClass}`}
        >
          {submitting ? 'Saving gym...' : 'Complete onboarding'}
        </button>
      </form>
    </PageCard>
  );
}
