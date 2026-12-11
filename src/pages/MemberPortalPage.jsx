import { useCallback, useEffect, useRef, useState } from 'react';
import { verifyQrCode } from '../api/attendance.js';
import { isJwtExpired } from '../api/auth.js';
import {
  changeMemberPassword,
  getMemberSelf,
  getMyAttendanceProgress,
  memberLogin,
  scanQrCheckIn,
} from '../api/memberPortal.js';
import AttendanceHeatmap from '../components/AttendanceHeatmap.jsx';
import {
  CheckCircleIcon,
  LayersIcon,
  QrCodeIcon,
  TrendingUpIcon,
} from '../components/Icons.jsx';
import { formatMoney } from '../components/PlansSection.jsx';
import {
  Alert,
  DeadliftMark,
  Field,
  GlowCard,
  inputClass,
  PageCard,
  PasswordInput,
  primaryBtnClass,
  secondaryBtnClass,
  StatusBadge,
} from '../components/ui.jsx';

const PORTAL_STORAGE_KEY = 'deadlift.member_portal.v1';

function loadStoredMemberSession() {
  try {
    const raw = window.localStorage.getItem(PORTAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || isJwtExpired(parsed.token)) {
      window.localStorage.removeItem(PORTAL_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveStoredMemberSession(data) {
  try {
    if (!data) {
      window.localStorage.removeItem(PORTAL_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // Ignore storage quota or private mode failures.
  }
}

function formatTimeStamp(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function formatLocation(loc) {
  if (!loc) return '';
  return [loc.address, loc.city, loc.state, loc.country].filter(Boolean).join(', ');
}

export default function MemberPortalPage({
  initialQrParams = null,
  onBackHome,
  onGoStaffLogin,
}) {
  const [portalSession, setPortalSession] = useState(loadStoredMemberSession);
  const [qrParams, setQrParams] = useState(
    initialQrParams?.gymId && initialQrParams?.code ? initialQrParams : null
  );
  const [qrInfo, setQrInfo] = useState(null);
  const [qrVerifyLoading, setQrVerifyLoading] = useState(
    Boolean(initialQrParams?.gymId && initialQrParams?.code)
  );
  const [qrVerifyError, setQrVerifyError] = useState('');
  const isMountedRef = useRef(true);
  const autoCheckInKeyRef = useRef('');

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Login form state
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [gymChoices, setGymChoices] = useState([]);
  const [loggingIn, setLoggingIn] = useState(false);

  // Change password state
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);

  // Portal dashboard data
  const [profile, setProfile] = useState(null);
  const [progress, setProgress] = useState(null);
  const [loadingPortal, setLoadingPortal] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkInResult, setCheckInResult] = useState(null);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (initialQrParams?.gymId && initialQrParams?.code) {
      setQrParams(initialQrParams);
    }
  }, [initialQrParams]);

  // Verify scanned QR code before & after sign-in.
  useEffect(() => {
    if (!qrParams?.gymId || !qrParams?.code) {
      setQrInfo(null);
      setQrVerifyError('');
      return undefined;
    }
    let active = true;
    setQrVerifyLoading(true);
    setQrVerifyError('');
    verifyQrCode({ gymId: qrParams.gymId, code: qrParams.code })
      .then((info) => {
        if (active) setQrInfo(info);
      })
      .catch((err) => {
        if (active) {
          setQrInfo(null);
          setQrVerifyError(err?.message || 'Unable to verify this gym QR code.');
        }
      })
      .finally(() => {
        if (active) setQrVerifyLoading(false);
      });
    return () => {
      active = false;
    };
  }, [qrParams?.gymId, qrParams?.code]);

  const handlePortalSignOut = useCallback((message = '') => {
    autoCheckInKeyRef.current = '';
    saveStoredMemberSession(null);
    setPortalSession(null);
    setProfile(null);
    setProgress(null);
    setCheckInResult(null);
    setShowChangePassword(false);
    setGymChoices([]);
    setPassword('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    setNotice(message);
  }, []);

  const loadPortalData = useCallback(async () => {
    if (!portalSession?.token || portalSession?.mustChangePassword) return;
    setLoadingPortal(true);
    setError('');
    try {
      const [selfRes, progRes] = await Promise.all([
        getMemberSelf(portalSession.token),
        getMyAttendanceProgress(portalSession.token),
      ]);
      setProfile(selfRes);
      setProgress(progRes);
    } catch (err) {
      if (err?.status === 401) {
        handlePortalSignOut('Your member session has expired. Please sign in again.');
        return;
      }
      setError(err?.message || 'Unable to load your member profile.');
    } finally {
      setLoadingPortal(false);
    }
  }, [portalSession?.token, portalSession?.mustChangePassword, handlePortalSignOut]);

  useEffect(() => {
    loadPortalData();
  }, [loadPortalData]);

  async function handleLoginSubmit(event, selectedGymId = '') {
    event?.preventDefault();
    if (loggingIn) return;
    setError('');
    setNotice('');
    setLoggingIn(true);
    try {
      const targetGymId = selectedGymId || qrParams?.gymId || undefined;
      const res = await memberLogin({ phone, password, gymId: targetGymId });

      if (res?.requiresGymSelection) {
        setGymChoices(res.gyms || []);
        setNotice('Multiple gyms matched this phone number. Select your gym below.');
        return;
      }

      const nextSession = {
        token: res.token,
        mustChangePassword: Boolean(res.mustChangePassword),
        member: res.member || null,
      };
      saveStoredMemberSession(nextSession);
      setPortalSession(nextSession);
      setGymChoices([]);
      setPassword('');
      if (nextSession.mustChangePassword) {
        setCurrentPassword(password);
      }
    } catch (err) {
      setError(err?.message || 'Unable to sign in to member portal.');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleChangePasswordSubmit(event) {
    event.preventDefault();
    if (changingPwd) return;
    setError('');
    setNotice('');
    if (newPassword.length < 4 || newPassword.length > 128) {
      setError('New password must be between 4 and 128 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setChangingPwd(true);
    try {
      await changeMemberPassword(portalSession.token, { currentPassword, newPassword });
      const updated = { ...portalSession, mustChangePassword: false };
      saveStoredMemberSession(updated);
      setPortalSession(updated);
      setShowChangePassword(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Password updated cleanly.');
    } catch (err) {
      if (err?.status === 401 && err?.code !== 'INVALID_CREDENTIALS') {
        handlePortalSignOut('Session expired. Please sign in again.');
        return;
      }
      setError(err?.message || 'Unable to update password.');
    } finally {
      setChangingPwd(false);
    }
  }

  const runQrCheckIn = useCallback(
    async (codeToSubmit, gymIdToSubmit = undefined, { auto = false } = {}) => {
      if (!portalSession?.token) return;
      if (!auto) {
        setError('');
        setNotice('');
        setCheckInResult(null);
      }
      setCheckingIn(true);
      try {
        const checkIn = await scanQrCheckIn(portalSession.token, {
          code: codeToSubmit,
          gymId: gymIdToSubmit,
        });
        if (!isMountedRef.current) return;
        setCheckInResult(checkIn);
        setManualCode('');
        setNotice(
          `${auto ? 'Attendance marked automatically' : 'Checked in'} at ${formatTimeStamp(checkIn?.checkedInAt)} (${checkIn?.date || 'today'}).`
        );
        loadPortalData();
      } catch (err) {
        if (!isMountedRef.current) return;
        if (err?.status === 401) {
          handlePortalSignOut('Session expired. Please sign in again.');
          return;
        }
        if (err?.status === 409 || err?.code === 'ALREADY_CHECKED_IN') {
          setNotice(err?.message || 'Attendance is already marked for today.');
          return;
        }
        setError(err?.message || 'Unable to complete QR check-in.');
      } finally {
        if (isMountedRef.current) {
          setCheckingIn(false);
        }
      }
    },
    [portalSession?.token, handlePortalSignOut, loadPortalData]
  );

  async function handleQrCheckIn(codeToSubmit, gymIdToSubmit = undefined) {
    if (checkingIn) return;
    await runQrCheckIn(codeToSubmit, gymIdToSubmit, { auto: false });
  }

  const activeSessionGymId = profile?.gym?.gymId || portalSession?.member?.gymId;
  const gymMismatch = Boolean(
    qrParams?.gymId && activeSessionGymId && qrParams.gymId !== activeSessionGymId
  );

  useEffect(() => {
    if (
      !portalSession?.token ||
      portalSession.mustChangePassword ||
      showChangePassword ||
      !qrParams?.gymId ||
      !qrParams?.code ||
      qrVerifyLoading ||
      qrVerifyError ||
      !qrInfo?.valid ||
      qrInfo.gymId !== qrParams.gymId ||
      gymMismatch
    ) {
      return;
    }

    const attemptKey = `${portalSession.token}:${qrParams.gymId}:${qrParams.code}`;
    if (autoCheckInKeyRef.current === attemptKey) {
      return;
    }
    autoCheckInKeyRef.current = attemptKey;
    runQrCheckIn(qrParams.code, qrParams.gymId, { auto: true });
  }, [
    portalSession?.token,
    portalSession?.mustChangePassword,
    showChangePassword,
    qrParams?.gymId,
    qrParams?.code,
    qrVerifyLoading,
    qrVerifyError,
    qrInfo?.valid,
    qrInfo?.gymId,
    gymMismatch,
    runQrCheckIn,
  ]);

  function renderQrBanner() {
    if (!qrParams) return null;
    if (qrVerifyLoading) {
      return (
        <div className="mb-4 rounded-xl border border-white/10 bg-[#16161C] p-3.5 text-xs text-zinc-400">
          Verifying gym QR code...
        </div>
      );
    }
    if (qrVerifyError) {
      return <Alert type="error">{qrVerifyError}</Alert>;
    }
    if (!qrInfo) return null;

    const statusReason = !qrInfo.qrEnabled
      ? 'QR check-in is currently paused by this gym.'
      : qrInfo.checkinMode === 'MANUAL_ONLY'
        ? 'This gym is currently set to manual desk check-ins only.'
        : !qrInfo.valid
          ? 'This QR code is invalid or was rotated. Scan the latest desk standee.'
          : portalSession?.token
            ? 'QR standee verified and ready for check-in.'
            : 'QR standee verified — sign in below to mark attendance automatically.';

    return (
      <div
        className={`mb-4 rounded-xl border p-3.5 text-xs space-y-1.5 ${
          qrInfo.valid
            ? 'border-[#F25E18]/40 bg-[#F25E18]/10 text-[#FFD0B5]'
            : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-white">{qrInfo.gymName}</span>
          <StatusBadge value={qrInfo.valid ? 'QR' : 'INACTIVE'} />
        </div>
        {qrInfo.location && (
          <p className="text-zinc-300">{formatLocation(qrInfo.location)}</p>
        )}
        <p>{statusReason}</p>
        {!portalSession?.token && (
          <button
            type="button"
            onClick={() => {
              setQrParams(null);
              setQrInfo(null);
            }}
            className="pt-0.5 text-[11px] font-medium underline hover:text-white"
          >
            Signing in to a different gym? Clear QR link
          </button>
        )}
      </div>
    );
  }

  // 1. Login screen
  if (!portalSession?.token) {
    return (
      <PageCard
        title="Member Portal"
        subtitle={
          qrInfo?.gymName
            ? `Sign in to check in at ${qrInfo.gymName}`
            : 'Check in via QR, track your streak, and view your membership plan'
        }
        maxWidth="max-w-md"
        headerRight={
          onBackHome && (
            <button type="button" onClick={onBackHome} className={secondaryBtnClass}>
              Home
            </button>
          )
        }
      >
        {renderQrBanner()}
        <Alert type="success">{notice}</Alert>
        <Alert type="error">{error}</Alert>

        <form onSubmit={(e) => handleLoginSubmit(e)} className="space-y-4">
          <Field
            id="member-portal-phone"
            label="Registered phone number"
            hint="Enter with or without +91 (e.g. 9876543210, 919876543210, or +91 98765 43210)."
          >
            <input
              id="member-portal-phone"
              type="tel"
              required
              autoComplete="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (gymChoices.length > 0) setGymChoices([]);
              }}
              placeholder="+91 98765 43210"
              className={inputClass}
            />
          </Field>

          <PasswordInput
            id="member-portal-password"
            label="Password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            hint="First sign-in? Enter your gym name or the default password provided by your gym."
          />

          {gymChoices.length > 0 && (
            <div className="rounded-xl border border-[#F25E18]/35 bg-[#16161C] p-3 space-y-2">
              <p className="text-xs font-medium text-white">Choose your gym workspace:</p>
              <div className="space-y-2">
                {gymChoices.map((g) => (
                  <button
                    key={g.gymId}
                    type="button"
                    disabled={loggingIn}
                    onClick={() => handleLoginSubmit(null, g.gymId)}
                    className="flex w-full items-center justify-between rounded-lg border border-white/12 bg-[#111116] px-3 py-2 text-left text-xs text-white transition hover:border-[#F25E18]/60"
                  >
                    <span className="font-medium">{g.gymName}</span>
                    <span className="text-[#F25E18]">Continue →</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <button type="submit" disabled={loggingIn} className={`${primaryBtnClass} w-full`}>
            {loggingIn ? 'Signing in...' : 'Sign in as Member'}
          </button>
        </form>

        {onGoStaffLogin && (
          <div className="mt-5 border-t border-white/10 pt-4 text-center text-xs text-zinc-400">
            Gym owner or staff?{' '}
            <button
              type="button"
              onClick={onGoStaffLogin}
              className="font-medium text-white hover:text-[#F25E18]"
            >
              Sign in to Workspace
            </button>
          </div>
        )}
      </PageCard>
    );
  }

  // 2. Forced or voluntary password change screen
  if (portalSession.mustChangePassword || showChangePassword) {
    const forced = Boolean(portalSession.mustChangePassword);
    return (
      <PageCard
        title={forced ? 'Create your member password' : 'Change member password'}
        subtitle={
          forced
            ? 'For your security, replace the gym default password before continuing.'
            : 'Update the password used for your Deadlift member account.'
        }
        maxWidth="max-w-md"
        headerRight={
          <button
            type="button"
            onClick={() => handlePortalSignOut()}
            className={secondaryBtnClass}
          >
            Sign out
          </button>
        }
      >
        <Alert type="error">{error}</Alert>
        <form onSubmit={handleChangePasswordSubmit} className="space-y-4">
          <PasswordInput
            id="member-cur-pwd"
            label="Current password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />

          <PasswordInput
            id="member-new-pwd"
            label="New password"
            hint="4–128 characters"
            required
            minLength={4}
            maxLength={128}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />

          <PasswordInput
            id="member-confirm-pwd"
            label="Confirm new password"
            required
            minLength={4}
            maxLength={128}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />

          <div className="flex flex-wrap justify-end gap-2">
            {!forced && (
              <button
                type="button"
                onClick={() => {
                  setShowChangePassword(false);
                  setError('');
                }}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
            )}
            <button type="submit" disabled={changingPwd} className={primaryBtnClass}>
              {changingPwd ? 'Updating...' : 'Save password'}
            </button>
          </div>
        </form>
      </PageCard>
    );
  }

  // 3. Authenticated Member Portal Dashboard
  const member = profile?.member || portalSession.member || {};
  const gym = profile?.gym || null;
  const history = profile?.membershipHistory || [];
  const stats = progress?.stats || {};

  return (
    <div className="min-h-screen bg-[#050507] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#050507]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <DeadliftMark alt="Deadlift" className="h-6 w-auto" />
            <span className="hidden h-4 w-px bg-white/15 sm:inline-block" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">
                {member.fullName || 'Member Portal'}
              </p>
              <p className="truncate text-[11px] text-zinc-400">
                {gym?.gymName || 'Deadlift Gym'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowChangePassword(true)}
              className={secondaryBtnClass}
            >
              Change password
            </button>
            <button
              type="button"
              onClick={() => handlePortalSignOut('Signed out of Member Portal.')}
              className={secondaryBtnClass}
            >
              Sign out
            </button>
            {onBackHome && (
              <button type="button" onClick={onBackHome} className={secondaryBtnClass}>
                Website
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
        <Alert type="success">{notice}</Alert>
        <Alert type="error">{error}</Alert>

        {/* Scanned or Manual QR Check-In Card */}
        <section className="rounded-2xl border border-[#F25E18]/35 bg-[#111116] p-4 space-y-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#F25E18]/40 bg-[#F25E18]/15 text-[#FFB380]">
                <QrCodeIcon className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-base font-semibold text-white">QR Check-In</h1>
                <p className="text-xs text-zinc-400">
                  Log your gym visit instantly using the desk QR standee.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadPortalData}
              disabled={loadingPortal}
              className={secondaryBtnClass}
            >
              {loadingPortal ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          {renderQrBanner()}

          {gymMismatch && (
            <Alert type="error">
              You are signed in to {gym.gymName}, but this QR link belongs to a different gym. Sign
              out and sign in under the matching gym if you have memberships at both.
            </Alert>
          )}

          {checkInResult && (
            <div className="flex items-center gap-2 rounded-xl border border-[#E7B882]/35 bg-[#E7B882]/10 p-3 text-xs text-[#FFE3C2]">
              <CheckCircleIcon className="h-4 w-4 shrink-0 text-[#FF8A4C]" />
              <span>
                Visit recorded for {checkInResult.date} at{' '}
                {formatTimeStamp(checkInResult.checkedInAt)}.
              </span>
            </div>
          )}

          {qrParams?.code && !gymMismatch && (
            <button
              type="button"
              onClick={() => handleQrCheckIn(qrParams.code, qrParams.gymId)}
              disabled={checkingIn || (qrInfo && !qrInfo.valid)}
              className={`${primaryBtnClass} w-full py-3 text-sm`}
            >
              {checkingIn
                ? 'Checking in...'
                : `Check in now at ${qrInfo?.gymName || gym?.gymName || 'Gym'}`}
            </button>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleQrCheckIn(manualCode);
            }}
            className="flex flex-wrap items-end gap-2 border-t border-white/10 pt-3"
          >
            <div className="min-w-[180px] flex-1">
              <label htmlFor="manual-qr-code" className="block text-xs font-medium text-zinc-300">
                Or enter gym QR code
              </label>
              <input
                id="manual-qr-code"
                type="text"
                minLength={4}
                maxLength={256}
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Paste code from gym standee"
                className={inputClass}
              />
            </div>
            <button
              type="submit"
              disabled={checkingIn || manualCode.trim().length < 4}
              className={qrParams?.code ? secondaryBtnClass : primaryBtnClass}
            >
              {checkingIn ? 'Checking in...' : 'Check in'}
            </button>
          </form>
        </section>

        {/* Member Plan, Validity & Streak GlowCards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <GlowCard variantIdx={0} innerClassName="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  Current Plan
                </p>
                <p className="mt-1.5 truncate text-lg font-semibold text-white">
                  {member.currentPlanName || 'No active plan'}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge value={member.membershipStatus || 'NONE'} />
                  {member.planPrice !== null && member.planPrice !== undefined && (
                    <span className="text-xs text-zinc-300">
                      {formatMoney(member.planPrice, member.currency)}
                    </span>
                  )}
                </div>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white">
                <LayersIcon className="h-4 w-4" />
              </span>
            </div>
          </GlowCard>

          <GlowCard variantIdx={1} innerClassName="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  Plan Validity
                </p>
                <p className="mt-1.5 text-lg font-semibold text-white">
                  {member.membershipEndDate || '—'}
                </p>
                <p className="mt-0.5 text-xs text-zinc-300">
                  {member.membershipStartDate
                    ? `Started ${member.membershipStartDate}`
                    : 'No membership assigned'}
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white">
                <CheckCircleIcon className="h-4 w-4" />
              </span>
            </div>
          </GlowCard>

          <GlowCard variantIdx={2} innerClassName="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  Visit Streak
                </p>
                <p className="mt-1.5 text-lg font-semibold text-white">
                  {stats.currentStreak ?? 0} day{stats.currentStreak === 1 ? '' : 's'}
                </p>
                <p className="mt-0.5 text-xs text-zinc-300">
                  Best {stats.longestStreak ?? 0}d · {stats.totalCheckIns ?? 0} total check-ins
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white">
                <TrendingUpIcon className="h-4 w-4" />
              </span>
            </div>
          </GlowCard>
        </div>

        {/* Attendance Heatmap */}
        <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 sm:p-5">
          <AttendanceHeatmap
            data={progress}
            loading={loadingPortal}
            error={null}
            onRetry={loadPortalData}
          />
        </section>

        {/* Membership History */}
        <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-3 sm:p-5">
          <h2 className="text-sm font-semibold text-white">
            Membership History ({history.length})
          </h2>
          {history.length === 0 ? (
            <p className="rounded-xl border border-white/10 bg-[#16161C] p-3 text-xs text-zinc-400">
              No past or active plan assignments recorded yet.
            </p>
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {history.map((item) => (
                  <div
                    key={item.assignmentId}
                    className="rounded-xl border border-white/10 bg-[#16161C] p-3.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">{item.planName}</span>
                      <span className="font-medium text-[#FFB380]">
                        {formatMoney(item.price, item.currency)}
                      </span>
                    </div>
                    <p className="text-zinc-300">
                      {item.startDate} to {item.endDate} ({item.durationDays}d)
                    </p>
                    {item.notes && <p className="text-zinc-400">{item.notes}</p>}
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto rounded-xl border border-white/10 bg-[#16161C] sm:block">
                <table className="min-w-full divide-y divide-white/10 text-left text-xs">
                  <thead className="bg-white/[0.03] uppercase tracking-wider text-zinc-400">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Plan</th>
                      <th className="px-4 py-2.5 font-medium">Amount</th>
                      <th className="px-4 py-2.5 font-medium">Duration</th>
                      <th className="px-4 py-2.5 font-medium">Dates</th>
                      <th className="px-4 py-2.5 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10 text-zinc-200">
                    {history.map((item) => (
                      <tr key={item.assignmentId}>
                        <td className="px-4 py-2.5 font-medium text-white">{item.planName}</td>
                        <td className="px-4 py-2.5 text-[#FFB380]">
                          {formatMoney(item.price, item.currency)}
                        </td>
                        <td className="px-4 py-2.5 text-zinc-300">{item.durationDays} days</td>
                        <td className="px-4 py-2.5 text-zinc-300">
                          {item.startDate} → {item.endDate}
                        </td>
                        <td className="px-4 py-2.5 text-zinc-400">{item.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
