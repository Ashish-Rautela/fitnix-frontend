import { useEffect, useRef, useState } from 'react';
import { getCurrentUser, getUserGyms, switchGym } from '../api/auth.js';
import {
  CHECKIN_MODES,
  GYM_STATUSES,
  createGym,
  getGym,
  updateGym,
  updateGymSettings,
} from '../api/gym.js';
import { acceptStaffInvite, listMyStaffInvites } from '../api/staff.js';
import { formatInr } from '../api/payments.js';
import { BuildingIcon, CreditCardIcon, ShieldIcon, ZapIcon } from '../components/Icons.jsx';
import {
  Alert,
  Field,
  GlowCard,
  PasswordInput,
  StatusBadge,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui.jsx';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'];

const CHECKIN_MODE_LABELS = {
  QR_AND_MANUAL: 'QR & Manual',
  QR_ONLY: 'QR Only',
  MANUAL_ONLY: 'Desk Only',
};

function formatCheckinMode(mode) {
  return CHECKIN_MODE_LABELS[mode] || mode || '—';
}

function getBrowserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function emptyCreateGymForm() {
  return {
    gymName: '',
    phone: '',
    city: '',
    address: '',
    state: '',
    country: 'IN',
    postalCode: '',
    description: '',
    operatingHours: '',
    timezone: getBrowserTimezone(),
    currency: 'INR',
    checkinMode: 'QR_AND_MANUAL',
    autoRenewReminderDays: '7',
    setAsDefault: true,
  };
}

function gymToProfileForm(gym) {
  const loc = gym?.location || {};
  return {
    gymName: gym?.gymName || '',
    phone: gym?.phone || '',
    description: gym?.description || '',
    operatingHours: gym?.operatingHours || '',
    address: loc.address || '',
    city: loc.city || '',
    state: loc.state || '',
    country: loc.country || 'IN',
    postalCode: loc.postalCode || '',
    status: gym?.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
  };
}

function settingsToForm(settings) {
  return {
    checkinMode: settings?.checkinMode || 'QR_AND_MANUAL',
    timezone: settings?.timezone || getBrowserTimezone(),
    currency: settings?.currency || 'INR',
    autoRenewReminderDays: String(settings?.autoRenewReminderDays ?? 7),
    defaultMemberPassword: '',
    clearDefaultPassword: false,
  };
}

export default function AccountPage({
  session,
  billingOverview = null,
  isActive = true,
  onOpenBilling,
  onGymSettingsUpdated,
  onSessionUpdate,
  onSessionExpired,
}) {
  const idToken = session.tokens.idToken;
  const { user, gyms = [] } = session.me;
  const activeGymId = user?.defaultGymId || gyms[0]?.gymId || null;
  const activeGymSummary = gyms.find((g) => g.gymId === activeGymId) || gyms[0] || null;

  const [gymBundle, setGymBundle] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [invites, setInvites] = useState([]);
  const [acceptingGymId, setAcceptingGymId] = useState('');

  const [loadingGyms, setLoadingGyms] = useState(false);
  const [switchingGymId, setSwitchingGymId] = useState('');
  const [panel, setPanel] = useState(null); // null | 'edit-profile' | 'edit-settings' | 'create-gym'
  const [profileForm, setProfileForm] = useState(() => gymToProfileForm(null));
  const [settingsForm, setSettingsForm] = useState(() => settingsToForm(null));
  const [createForm, setCreateForm] = useState(emptyCreateGymForm);
  const [saving, setSaving] = useState(false);
  const [showDefaultPwd, setShowDefaultPwd] = useState(true);
  const wasActiveRef = useRef(isActive);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const gymProfile =
    gymBundle?.gym?.gymId === activeGymId ? gymBundle.gym : activeGymSummary;
  const gymSettings =
    gymBundle?.settings?.gymId === activeGymId ? gymBundle.settings : null;
  const activeRole =
    (gymBundle?.gym?.gymId === activeGymId && gymBundle?.role) ||
    activeGymSummary?.role ||
    '';
  const canEditGym = activeRole === 'OWNER' || activeRole === 'ADMIN';
  const isOwner = activeRole === 'OWNER';
  const ownerDefaultPassword =
    isOwner && gymSettings
      ? gymSettings.usingCustomDefaultMemberPassword
        ? gymSettings.defaultMemberPassword ?? null
        : gymProfile?.gymName || gymSettings.defaultMemberPassword || null
      : null;

  async function loadInvites() {
    try {
      const res = await listMyStaffInvites(idToken);
      setInvites(res?.invites || []);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
      }
    }
  }

  async function loadActiveGymDetail(targetGymId) {
    if (!targetGymId) {
      setGymBundle(null);
      return;
    }
    setLoadingDetail(true);
    try {
      const data = await getGym(idToken, targetGymId);
      setGymBundle(data);
      if (data?.settings) {
        onGymSettingsUpdated?.(data.settings);
      }
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to load gym details.');
    } finally {
      setLoadingDetail(false);
    }
  }

  useEffect(() => {
    loadInvites();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idToken]);

  useEffect(() => {
    setPanel((prev) => (prev === 'create-gym' ? prev : null));
    setShowDefaultPwd(true);
    loadActiveGymDetail(activeGymId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGymId]);

  useEffect(() => {
    if (isActive && !wasActiveRef.current && activeGymId) {
      loadActiveGymDetail(activeGymId);
    }
    wasActiveRef.current = isActive;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, activeGymId]);

  async function handleRefreshGyms() {
    if (loadingGyms) return;
    setError('');
    setNotice('');
    setLoadingGyms(true);
    try {
      const [gymsRes] = await Promise.all([getUserGyms(idToken), loadInvites()]);
      onSessionUpdate({
        ...session,
        me: {
          ...session.me,
          gyms: gymsRes?.gyms || [],
        },
      });
      if (activeGymId) await loadActiveGymDetail(activeGymId);
      setNotice(`Synced ${gymsRes?.count ?? (gymsRes?.gyms?.length || 0)} gym(s).`);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to refresh gyms.');
    } finally {
      setLoadingGyms(false);
    }
  }

  async function handleSwitchGym(gymId) {
    if (switchingGymId) return;
    setError('');
    setNotice('');
    setSwitchingGymId(gymId);
    try {
      const data = await switchGym(idToken, gymId);
      const nextGym = data?.activeGym || null;
      onSessionUpdate({
        ...session,
        me: {
          ...session.me,
          user: {
            ...user,
            defaultGymId: nextGym?.gymId || gymId,
          },
        },
      });
      setNotice(`Switched active gym to ${nextGym?.gymName || gymId}.`);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to switch active gym.');
    } finally {
      setSwitchingGymId('');
    }
  }

  async function handleAcceptInvite(invite) {
    if (acceptingGymId) return;
    setError('');
    setNotice('');
    setAcceptingGymId(invite.gymId);
    try {
      await acceptStaffInvite(idToken, invite.gymId);
      const me = await getCurrentUser(idToken);
      setInvites((prev) => prev.filter((item) => item.gymId !== invite.gymId));
      onSessionUpdate({ ...session, me });
      setNotice(`Joined ${invite.gymName || invite.gymId} as ${invite.role}.`);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to accept invitation.');
    } finally {
      setAcceptingGymId('');
    }
  }

  function openEditProfile() {
    setError('');
    setNotice('');
    setProfileForm(gymToProfileForm(gymProfile));
    setPanel('edit-profile');
  }

  function openEditSettings() {
    setError('');
    setNotice('');
    setSettingsForm(settingsToForm(gymSettings));
    setPanel('edit-settings');
  }

  function openCreateGym() {
    setError('');
    setNotice('');
    setCreateForm(emptyCreateGymForm());
    setPanel('create-gym');
  }

  function renderDefaultPasswordDisplay() {
    if (!gymSettings) return <span>—</span>;
    if (!isOwner) {
      return (
        <span>
          {gymSettings.usingCustomDefaultMemberPassword
            ? 'Custom password configured'
            : 'Using gym name'}
        </span>
      );
    }
    if (!ownerDefaultPassword) {
      return (
        <span className="text-zinc-300">
          Custom password set (save via Edit settings once to reveal)
        </span>
      );
    }
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <code className="rounded bg-white/[0.06] px-2 py-0.5 font-mono text-xs text-white">
          {showDefaultPwd ? ownerDefaultPassword : '••••••••'}
        </code>
        <button
          type="button"
          onClick={() => setShowDefaultPwd((v) => !v)}
          aria-label={
            showDefaultPwd ? 'Hide default member password' : 'Show default member password'
          }
          className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-white/10 hover:text-white"
        >
          {showDefaultPwd ? 'Hide' : 'Show'}
        </button>
        <span className="text-xs text-zinc-400">
          ({gymSettings.usingCustomDefaultMemberPassword ? 'custom' : 'gym name'})
        </span>
      </span>
    );
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    if (saving || !activeGymId) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const payload = {
        gymName: profileForm.gymName,
        phone: profileForm.phone,
        description: profileForm.description,
        operatingHours: profileForm.operatingHours,
        city: profileForm.city,
        address: profileForm.address,
        state: profileForm.state,
        country: profileForm.country,
        postalCode: profileForm.postalCode,
      };
      if (isOwner) payload.status = profileForm.status;

      const updatedGym = await updateGym(idToken, activeGymId, payload);
      setGymBundle((prev) => ({ ...(prev || {}), gym: updatedGym || prev?.gym }));
      onSessionUpdate({
        ...session,
        me: {
          ...session.me,
          gyms: gyms.map((g) =>
            g.gymId === activeGymId && updatedGym
              ? {
                  ...g,
                  gymName: updatedGym.gymName,
                  status: updatedGym.status,
                  location: updatedGym.location,
                }
              : g
          ),
        },
      });
      setPanel(null);
      setNotice('Updated gym profile.');
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to update gym profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSettings(event) {
    event.preventDefault();
    if (saving || !activeGymId) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const payload = {
        checkinMode: settingsForm.checkinMode,
        timezone: settingsForm.timezone,
        currency: settingsForm.currency,
        autoRenewReminderDays: settingsForm.autoRenewReminderDays,
      };
      if (settingsForm.clearDefaultPassword) {
        payload.defaultMemberPassword = null;
      } else if (settingsForm.defaultMemberPassword.trim()) {
        payload.defaultMemberPassword = settingsForm.defaultMemberPassword.trim();
      }

      const updatedSettings = await updateGymSettings(idToken, activeGymId, payload);
      setGymBundle((prev) => ({
        ...(prev || {}),
        settings: updatedSettings || prev?.settings,
      }));
      if (updatedSettings) {
        onGymSettingsUpdated?.(updatedSettings);
      }
      setPanel(null);
      setNotice(
        payload.defaultMemberPassword !== undefined
          ? 'Saved gym operational settings. Members who already set a personal password keep theirs until you click Reset portal password in Members → View.'
          : 'Saved gym operational settings.'
      );
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to save gym settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateGym(event) {
    event.preventDefault();
    if (saving) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const created = await createGym(idToken, createForm);
      if (created?.settings) {
        onGymSettingsUpdated?.(created.settings);
      }
      const me = await getCurrentUser(idToken);
      onSessionUpdate({ ...session, me });
      setPanel(null);
      setCreateForm(emptyCreateGymForm());
      setNotice(`Created "${created?.gym?.gymName || createForm.gymName}".`);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to create gym.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#111116] p-4 sm:px-5 sm:py-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-white">Gym &amp; Account</h1>
          <p className="mt-0.5 break-words text-xs text-zinc-400">
            {user?.email || user?.username || user?.userId}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRefreshGyms}
            disabled={loadingGyms}
            className={secondaryBtnClass}
          >
            {loadingGyms ? 'Syncing...' : 'Sync account'}
          </button>
          <button type="button" onClick={openCreateGym} className={primaryBtnClass}>
            New gym
          </button>
        </div>
      </div>

      <Alert type="success">{notice}</Alert>
      <Alert type="error">{error}</Alert>

      {/* Top Overview Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GlowCard variantIdx={0} innerClassName="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Active Role
              </p>
              <p className="mt-1.5 text-xl font-semibold text-white">{activeRole || 'NONE'}</p>
              <p className="mt-0.5 truncate text-xs text-zinc-300">
                {gymProfile?.gymName || 'No active gym'}
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white">
              <ShieldIcon className="h-4 w-4" />
            </span>
          </div>
        </GlowCard>

        <GlowCard variantIdx={1} innerClassName="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Check-In Mode
              </p>
              <p className="mt-1.5 text-lg font-semibold text-white">
                {gymSettings?.checkinMode
                  ? formatCheckinMode(gymSettings.checkinMode)
                  : loadingDetail
                    ? 'Loading...'
                    : '—'}
              </p>
              <p className="mt-0.5 text-xs text-zinc-300">
                {gymSettings
                  ? `${gymSettings.currency} · ${gymSettings.timezone}`
                  : 'Gym operational defaults'}
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white">
              <ZapIcon className="h-4 w-4" />
            </span>
          </div>
        </GlowCard>

        <GlowCard variantIdx={2} innerClassName="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Linked Gyms
              </p>
              <p className="mt-1.5 text-xl font-semibold text-white">{gyms.length}</p>
              <p className="mt-0.5 text-xs text-zinc-300">
                {invites.length > 0
                  ? `${invites.length} pending invite${invites.length === 1 ? '' : 's'}`
                  : 'No pending invites'}
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white">
              <BuildingIcon className="h-4 w-4" />
            </span>
          </div>
        </GlowCard>

        <GlowCard variantIdx={3} innerClassName="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Deadlift Plan
              </p>
              <p className="mt-1.5 text-lg font-semibold text-white">
                {billingOverview?.subscription?.hasActiveAccess
                  ? (() => {
                      const amt =
                        billingOverview?.subscription?.amountInr ??
                        billingOverview?.plans?.find((p) => p.planCode === 'BASIC')?.priceInr ??
                        null;
                      return amt != null ? `Basic (${formatInr(amt)}/mo)` : 'Basic';
                    })()
                  : 'Upgrade Needed'}
              </p>
              <div className="mt-1 flex items-center gap-2 text-xs text-zinc-300">
                <span>
                  {billingOverview?.subscription?.hasActiveAccess
                    ? 'Active'
                    : (() => {
                        const basicPrice =
                          billingOverview?.plans?.find((p) => p.planCode === 'BASIC')?.priceInr ?? null;
                        return basicPrice != null ? `Basic ${formatInr(basicPrice)}/mo` : 'View plans';
                      })()}
                </span>
                {onOpenBilling && (
                  <button
                    type="button"
                    onClick={onOpenBilling}
                    className="font-semibold text-[#FFB380] underline hover:text-white"
                  >
                    Manage
                  </button>
                )}
              </div>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white">
              <CreditCardIcon className="h-4 w-4" />
            </span>
          </div>
        </GlowCard>
      </div>

      {/* Pending Staff Invites */}
      {invites.length > 0 && (
        <section className="rounded-2xl border border-[#F25E18]/40 bg-[#111116] p-4 space-y-3 sm:p-5">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Pending Staff Invitations ({invites.length})
            </h2>
            <p className="text-xs text-zinc-400">
              You have been invited to join the gym workspaces below.
            </p>
          </div>
          <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#16161C]">
            {invites.map((invite) => (
              <li
                key={invite.gymId}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-white break-words">
                      {invite.gymName || invite.gymId}
                    </p>
                    <StatusBadge value={invite.role} />
                    <StatusBadge value={invite.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    {invite.fullName} · {invite.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleAcceptInvite(invite)}
                  disabled={acceptingGymId === invite.gymId}
                  className={primaryBtnClass}
                >
                  {acceptingGymId === invite.gymId ? 'Joining...' : 'Accept invite'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Create Gym Form */}
      {panel === 'create-gym' && (
        <form
          onSubmit={handleCreateGym}
          className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Create a new gym</h2>
            <button
              type="button"
              onClick={() => setPanel(null)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="new-gym-name" label="Gym name *">
              <input
                id="new-gym-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={createForm.gymName}
                onChange={(e) => setCreateForm((p) => ({ ...p, gymName: e.target.value }))}
                placeholder="Iron Forge Downtown"
                className={inputClass}
              />
            </Field>
            <Field id="new-gym-phone" label="Phone">
              <input
                id="new-gym-phone"
                type="tel"
                value={createForm.phone}
                onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+91 98765 43210"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field id="new-gym-city" label="City *">
              <input
                id="new-gym-city"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={createForm.city}
                onChange={(e) => setCreateForm((p) => ({ ...p, city: e.target.value }))}
                placeholder="Bengaluru"
                className={inputClass}
              />
            </Field>
            <Field id="new-gym-state" label="State">
              <input
                id="new-gym-state"
                type="text"
                value={createForm.state}
                onChange={(e) => setCreateForm((p) => ({ ...p, state: e.target.value }))}
                placeholder="Karnataka"
                className={inputClass}
              />
            </Field>
            <Field id="new-gym-country" label="Country">
              <input
                id="new-gym-country"
                type="text"
                maxLength={10}
                value={createForm.country}
                onChange={(e) => setCreateForm((p) => ({ ...p, country: e.target.value }))}
                placeholder="IN"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="new-gym-address" label="Address">
              <input
                id="new-gym-address"
                type="text"
                maxLength={200}
                value={createForm.address}
                onChange={(e) => setCreateForm((p) => ({ ...p, address: e.target.value }))}
                placeholder="12 MG Road"
                className={inputClass}
              />
            </Field>
            <Field id="new-gym-postal" label="Postal code">
              <input
                id="new-gym-postal"
                type="text"
                maxLength={20}
                value={createForm.postalCode}
                onChange={(e) => setCreateForm((p) => ({ ...p, postalCode: e.target.value }))}
                placeholder="560001"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field id="new-gym-currency" label="Currency">
              <select
                id="new-gym-currency"
                value={createForm.currency}
                onChange={(e) => setCreateForm((p) => ({ ...p, currency: e.target.value }))}
                className={inputClass}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="new-gym-mode" label="Check-in mode">
              <select
                id="new-gym-mode"
                value={createForm.checkinMode}
                onChange={(e) => setCreateForm((p) => ({ ...p, checkinMode: e.target.value }))}
                className={inputClass}
              >
                {CHECKIN_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="new-gym-tz" label="Timezone">
              <input
                id="new-gym-tz"
                type="text"
                value={createForm.timezone}
                onChange={(e) => setCreateForm((p) => ({ ...p, timezone: e.target.value }))}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="new-gym-hours" label="Operating hours">
              <input
                id="new-gym-hours"
                type="text"
                maxLength={250}
                value={createForm.operatingHours}
                onChange={(e) => setCreateForm((p) => ({ ...p, operatingHours: e.target.value }))}
                placeholder="Mon–Sat 5:30 AM – 10:30 PM"
                className={inputClass}
              />
            </Field>
            <Field id="new-gym-reminder" label="Renewal reminder (days before expiry)">
              <input
                id="new-gym-reminder"
                type="number"
                min="1"
                max="60"
                value={createForm.autoRenewReminderDays}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, autoRenewReminderDays: e.target.value }))
                }
                className={inputClass}
              />
            </Field>
          </div>

          <Field id="new-gym-desc" label="Description">
            <input
              id="new-gym-desc"
              type="text"
              maxLength={500}
              value={createForm.description}
              onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Strength & conditioning studio"
              className={inputClass}
            />
          </Field>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={createForm.setAsDefault}
              onChange={(e) => setCreateForm((p) => ({ ...p, setAsDefault: e.target.checked }))}
              className="h-4 w-4 rounded border-white/25 bg-[#16161C] accent-[#F25E18]"
            />
            Switch active workspace to this gym after creating it
          </label>

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setPanel(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Creating...' : 'Create gym'}
            </button>
          </div>
        </form>
      )}

      {/* Active Gym Profile & Settings */}
      {gymProfile && (
        <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-white">{gymProfile.gymName}</h2>
                <StatusBadge value={activeRole} />
                <StatusBadge value={gymProfile.status} />
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                {loadingDetail
                  ? 'Refreshing gym settings...'
                  : [gymProfile.location?.city, gymProfile.location?.state]
                      .filter(Boolean)
                      .join(', ') || 'Active gym workspace'}
              </p>
            </div>
            {canEditGym && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={openEditProfile} className={secondaryBtnClass}>
                  Edit profile
                </button>
                <button type="button" onClick={openEditSettings} className={secondaryBtnClass}>
                  Edit settings
                </button>
              </div>
            )}
          </div>

          {panel === 'edit-profile' && canEditGym && (
            <form
              onSubmit={handleSaveProfile}
              className="rounded-xl border border-[#F25E18]/30 bg-[#16161C] p-4 space-y-4"
            >
              <h3 className="text-sm font-semibold text-white">Update gym profile</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field id="edit-gym-name" label="Gym name *">
                  <input
                    id="edit-gym-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={profileForm.gymName}
                    onChange={(e) => setProfileForm((p) => ({ ...p, gymName: e.target.value }))}
                    className={inputClass}
                  />
                </Field>
                <Field id="edit-gym-phone" label="Phone">
                  <input
                    id="edit-gym-phone"
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field id="edit-gym-city" label="City *">
                  <input
                    id="edit-gym-city"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={profileForm.city}
                    onChange={(e) => setProfileForm((p) => ({ ...p, city: e.target.value }))}
                    className={inputClass}
                  />
                </Field>
                <Field id="edit-gym-state" label="State">
                  <input
                    id="edit-gym-state"
                    type="text"
                    value={profileForm.state}
                    onChange={(e) => setProfileForm((p) => ({ ...p, state: e.target.value }))}
                    className={inputClass}
                  />
                </Field>
                <Field id="edit-gym-country" label="Country">
                  <input
                    id="edit-gym-country"
                    type="text"
                    maxLength={10}
                    value={profileForm.country}
                    onChange={(e) => setProfileForm((p) => ({ ...p, country: e.target.value }))}
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field id="edit-gym-address" label="Address">
                  <input
                    id="edit-gym-address"
                    type="text"
                    value={profileForm.address}
                    onChange={(e) => setProfileForm((p) => ({ ...p, address: e.target.value }))}
                    className={inputClass}
                  />
                </Field>
                <Field id="edit-gym-postal" label="Postal code">
                  <input
                    id="edit-gym-postal"
                    type="text"
                    value={profileForm.postalCode}
                    onChange={(e) => setProfileForm((p) => ({ ...p, postalCode: e.target.value }))}
                    className={inputClass}
                  />
                </Field>
              </div>

              <Field id="edit-gym-hours" label="Operating hours">
                <input
                  id="edit-gym-hours"
                  type="text"
                  maxLength={250}
                  value={profileForm.operatingHours}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, operatingHours: e.target.value }))
                  }
                  placeholder="Mon–Sat 5:30 AM – 10:30 PM"
                  className={inputClass}
                />
              </Field>

              <Field id="edit-gym-desc" label="Description">
                <input
                  id="edit-gym-desc"
                  type="text"
                  maxLength={500}
                  value={profileForm.description}
                  onChange={(e) => setProfileForm((p) => ({ ...p, description: e.target.value }))}
                  className={inputClass}
                />
              </Field>

              {isOwner && (
                <Field id="edit-gym-status" label="Gym status (Owner only)">
                  <select
                    id="edit-gym-status"
                    value={profileForm.status}
                    onChange={(e) => setProfileForm((p) => ({ ...p, status: e.target.value }))}
                    className={inputClass}
                  >
                    {GYM_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </Field>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPanel(null)}
                  className={secondaryBtnClass}
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className={primaryBtnClass}>
                  {saving ? 'Saving...' : 'Save profile'}
                </button>
              </div>
            </form>
          )}

          {panel === 'edit-settings' && canEditGym && (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-xl border border-[#F25E18]/30 bg-[#16161C] p-4 space-y-4"
            >
              <h3 className="text-sm font-semibold text-white">Update operational settings</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field id="set-checkin-mode" label="Check-in mode">
                  <select
                    id="set-checkin-mode"
                    value={settingsForm.checkinMode}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, checkinMode: e.target.value }))
                    }
                    className={inputClass}
                  >
                    {CHECKIN_MODES.map((m) => (
                      <option key={m} value={m}>
                        {formatCheckinMode(m)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="set-currency" label="Currency">
                  <select
                    id="set-currency"
                    value={settingsForm.currency}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, currency: e.target.value }))}
                    className={inputClass}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="set-timezone" label="Timezone">
                  <input
                    id="set-timezone"
                    type="text"
                    required
                    value={settingsForm.timezone}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, timezone: e.target.value }))}
                    className={inputClass}
                  />
                </Field>
                <Field id="set-reminder-days" label="Auto-renew reminder (days, 1–60)">
                  <input
                    id="set-reminder-days"
                    type="number"
                    min="1"
                    max="60"
                    value={settingsForm.autoRenewReminderDays}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, autoRenewReminderDays: e.target.value }))
                    }
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="space-y-2 border-t border-white/10 pt-3">
                {isOwner && gymSettings && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                    <span className="text-zinc-400">Currently set password:</span>
                    {renderDefaultPasswordDisplay()}
                  </div>
                )}
                <PasswordInput
                  id="set-default-member-pwd"
                  label="Custom default member portal password (optional)"
                  hint="4–128 characters. Leave blank to keep current. Only affects new, first-login, or reset members."
                  required={false}
                  value={settingsForm.defaultMemberPassword}
                  onChange={(e) =>
                    setSettingsForm((p) => ({
                      ...p,
                      defaultMemberPassword: e.target.value,
                      clearDefaultPassword: false,
                    }))
                  }
                  placeholder="Enter new default password"
                  disabled={settingsForm.clearDefaultPassword}
                />
                {gymSettings?.usingCustomDefaultMemberPassword && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={settingsForm.clearDefaultPassword}
                      onChange={(e) =>
                        setSettingsForm((p) => ({
                          ...p,
                          clearDefaultPassword: e.target.checked,
                          defaultMemberPassword: e.target.checked ? '' : p.defaultMemberPassword,
                        }))
                      }
                      className="h-4 w-4 rounded border-white/25 bg-[#16161C] accent-[#F25E18]"
                    />
                    Clear custom default password (fall back to gym name)
                  </label>
                )}
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPanel(null)}
                  className={secondaryBtnClass}
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className={primaryBtnClass}>
                  {saving ? 'Saving...' : 'Save settings'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-[#16161C] p-4 space-y-1.5">
              <p className="font-semibold text-white">Profile Details</p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Phone:</span> {gymProfile.phone || '—'}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Operating hours:</span>{' '}
                {gymProfile.operatingHours || '—'}
              </p>
              <p className="text-zinc-200 break-words">
                <span className="text-zinc-400">Location:</span>{' '}
                {[
                  gymProfile.location?.address,
                  gymProfile.location?.city,
                  gymProfile.location?.state,
                  gymProfile.location?.country,
                  gymProfile.location?.postalCode,
                ]
                  .filter(Boolean)
                  .join(', ') || '—'}
              </p>
              <p className="text-zinc-200 break-words">
                <span className="text-zinc-400">Description:</span>{' '}
                {gymProfile.description || '—'}
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#16161C] p-4 space-y-1.5">
              <p className="font-semibold text-white">Operational Settings</p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Check-in mode:</span>{' '}
                {formatCheckinMode(gymSettings?.checkinMode)}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Timezone:</span> {gymSettings?.timezone || '—'}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Currency:</span> {gymSettings?.currency || '—'}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Renewal reminder window:</span>{' '}
                {gymSettings?.autoRenewReminderDays
                  ? `${gymSettings.autoRenewReminderDays} days before expiry`
                  : '—'}
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-zinc-200">
                <span className="text-zinc-400">Member portal default password:</span>
                {renderDefaultPasswordDisplay()}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Gym Switcher & User Profile */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-3 sm:p-5">
          <h2 className="text-sm font-semibold text-white">Your gyms ({gyms.length})</h2>
          {gyms.length === 0 ? (
            <p className="rounded-xl border border-white/10 bg-[#16161C] p-3 text-sm text-zinc-400">
              No gyms linked to this account yet.
            </p>
          ) : (
            <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#16161C]">
              {gyms.map((gym) => {
                const isActive = gym.gymId === activeGymId;
                return (
                  <li
                    key={gym.gymId}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-white break-words">{gym.gymName}</p>
                      <p className="text-xs text-zinc-400">
                        {gym.role} · {gym.status}
                      </p>
                    </div>
                    {isActive ? (
                      <span className="rounded-full bg-[#F25E18]/20 px-3 py-1 text-xs font-medium text-[#FF8A4C]">
                        Active
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSwitchGym(gym.gymId)}
                        disabled={Boolean(switchingGymId)}
                        className={secondaryBtnClass}
                      >
                        {switchingGymId === gym.gymId ? 'Switching...' : 'Switch'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-2 text-sm sm:p-5">
          <h2 className="font-semibold text-white">User profile</h2>
          <p className="text-zinc-200">
            <span className="text-zinc-400">Name:</span> {user?.name || user?.username || '—'}
          </p>
          <p className="text-zinc-200 break-words">
            <span className="text-zinc-400">Email:</span> {user?.email || '—'}
          </p>
          {activeRole && (
            <p className="text-zinc-200">
              <span className="text-zinc-400">Workspace role:</span> {activeRole}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
