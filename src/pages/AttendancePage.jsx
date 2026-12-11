import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  checkOutAttendance,
  getDailyAttendance,
  getQrAttendanceConfig,
  getStaffDailyAttendance,
  markAttendance,
  recordStaffAttendance,
  updateQrAttendanceConfig,
} from '../api/attendance.js';
import { getGym } from '../api/gym.js';
import {
  getDefaultMemberPasswordSettings,
  listMembers,
  updateDefaultMemberPasswordSettings,
} from '../api/members.js';
import { listStaff } from '../api/staff.js';
import { QrCodeIcon, UserCheckIcon, UsersIcon, ZapIcon } from '../components/Icons.jsx';
import {
  Alert,
  Field,
  GlowCard,
  inputClass,
  PasswordInput,
  primaryBtnClass,
  secondaryBtnClass,
  StatusBadge,
} from '../components/ui.jsx';

const WRITE_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', 'STAFF']);
const ADMIN_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER']);
const CHECKIN_MODE_LABELS = {
  QR_AND_MANUAL: 'QR & Manual',
  QR_ONLY: 'QR Only',
  MANUAL_ONLY: 'Desk Only',
};

function formatCheckinMode(mode) {
  return CHECKIN_MODE_LABELS[mode] || mode || 'QR & Manual';
}

function todayUtcIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function AttendancePage({
  idToken,
  activeGym,
  currentUserId,
  isActive = true,
  onSessionExpired,
}) {
  const gymId = activeGym?.gymId;
  const role = activeGym?.role;
  const canWrite = WRITE_ROLES.has(role);
  const canAdmin = ADMIN_ROLES.has(role);
  const isOwner = role === 'OWNER';

  const [tab, setTab] = useState('daily');
  const [dateMode, setDateMode] = useState('single');
  const [singleDate, setSingleDate] = useState(todayUtcIso);
  const [startDate, setStartDate] = useState(todayUtcIso);
  const [endDate, setEndDate] = useState(todayUtcIso);

  const [dailyData, setDailyData] = useState({ checkIns: [], count: 0 });
  const [loadingDaily, setLoadingDaily] = useState(true);
  const [members, setMembers] = useState([]);
  const [checkInForm, setCheckInForm] = useState({
    memberId: '',
    date: todayUtcIso(),
    notes: '',
    allowMultiple: false,
  });
  const [showCheckInPanel, setShowCheckInPanel] = useState(false);

  const [qrConfig, setQrConfig] = useState(null);
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [gymSettings, setGymSettings] = useState(null);

  const [staffDate, setStaffDate] = useState(todayUtcIso);
  const [staffRecords, setStaffRecords] = useState([]);
  const [staffProfiles, setStaffProfiles] = useState([]);
  const [loadingStaffAtt, setLoadingStaffAtt] = useState(false);
  const [staffCheckForm, setStaffCheckForm] = useState({ staffId: '', notes: '' });

  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [defaultPwdSettings, setDefaultPwdSettings] = useState(null);
  const [loadingDefaultPwd, setLoadingDefaultPwd] = useState(false);
  const [defaultPwdInput, setDefaultPwdInput] = useState('');
  const [savingDefaultPwd, setSavingDefaultPwd] = useState(false);
  const [showDefaultPwd, setShowDefaultPwd] = useState(true);
  const seqRef = useRef(0);
  const loadedRefsGymRef = useRef(null);

  async function loadDaily(overrideMode = dateMode) {
    if (!gymId) return;
    const seq = ++seqRef.current;
    setLoadingDaily(true);
    setError('');
    try {
      const params =
        overrideMode === 'range'
          ? { startDate, endDate }
          : { date: singleDate || todayUtcIso() };
      const data = await getDailyAttendance(idToken, gymId, params);
      if (seq !== seqRef.current) return;
      setDailyData(data || { checkIns: [], count: 0 });
    } catch (err) {
      if (seq !== seqRef.current) return;
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to load daily attendance.');
    } finally {
      if (seq === seqRef.current) setLoadingDaily(false);
    }
  }

  async function loadQrAndSettings() {
    if (!gymId) return;
    try {
      const [qr, gymData] = await Promise.all([
        getQrAttendanceConfig(idToken, gymId),
        getGym(idToken, gymId).catch(() => null),
      ]);
      setQrConfig(qr);
      if (gymData?.settings) setGymSettings(gymData.settings);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to load QR attendance settings.');
    }
  }

  async function loadReferenceLists() {
    if (!gymId) return;
    try {
      const [membersRes, staffRes] = await Promise.all([
        listMembers(idToken, gymId, { status: 'ACTIVE', limit: 100 }),
        listStaff(idToken, gymId, { status: 'ACTIVE', limit: 100 }),
      ]);
      const mList = membersRes?.members || [];
      const sList = staffRes?.staff || [];
      setMembers(mList);
      setStaffProfiles(sList);
      setCheckInForm((prev) => ({
        ...prev,
        memberId: prev.memberId || mList[0]?.memberId || '',
      }));
      const defaultStaff = canAdmin
        ? sList[0]
        : sList.find((s) => s.linkedUserId && s.linkedUserId === currentUserId);
      setStaffCheckForm((prev) => ({
        ...prev,
        staffId: prev.staffId || defaultStaff?.staffId || '',
      }));
    } catch (err) {
      if (err?.status === 401) onSessionExpired();
    }
  }

  async function loadStaffAttendance(nextDate = staffDate) {
    if (!gymId) return;
    setLoadingStaffAtt(true);
    try {
      const data = await getStaffDailyAttendance(idToken, gymId, { date: nextDate });
      setStaffRecords(data?.records || []);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to load staff attendance.');
    } finally {
      setLoadingStaffAtt(false);
    }
  }

  async function loadDefaultPasswordSettings() {
    if (!gymId || !canAdmin) return;
    setLoadingDefaultPwd(true);
    try {
      const data = await getDefaultMemberPasswordSettings(idToken, gymId);
      setDefaultPwdSettings(data);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to load member portal password settings.');
    } finally {
      setLoadingDefaultPwd(false);
    }
  }

  async function handleSaveDefaultPassword(event, { resetToGymName = false } = {}) {
    event?.preventDefault();
    if (savingDefaultPwd) return;
    setError('');
    setNotice('');
    setSavingDefaultPwd(true);
    try {
      const res = await updateDefaultMemberPasswordSettings(
        idToken,
        gymId,
        resetToGymName ? { resetToGymName: true } : { defaultPassword: defaultPwdInput }
      );
      setDefaultPwdSettings((prev) => ({ ...(prev || {}), ...res }));
      setDefaultPwdInput('');
      setNotice(
        resetToGymName
          ? 'Default member portal password reset to gym name.'
          : 'Updated custom default password for member portal accounts.'
      );
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to update default member password.');
    } finally {
      setSavingDefaultPwd(false);
    }
  }

  useEffect(() => {
    if (!gymId) return;
    loadedRefsGymRef.current = null;
    setDefaultPwdSettings(null);
    setDefaultPwdInput('');
    setShowDefaultPwd(true);
    loadDaily(dateMode);
    loadQrAndSettings();
    loadStaffAttendance(staffDate);
  }, [gymId]);

  useEffect(() => {
    if (!isActive || !gymId || !canAdmin || tab !== 'qr') return;
    loadDefaultPasswordSettings();
  }, [isActive, gymId, canAdmin, tab]);

  useEffect(() => {
    if (!gymId) return;
    if (!showCheckInPanel && tab !== 'staff') return;
    if (loadedRefsGymRef.current === gymId) return;
    loadedRefsGymRef.current = gymId;
    loadReferenceLists();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gymId, showCheckInPanel, tab]);

  const fullCheckInUrl =
    qrConfig?.checkInPath && typeof window !== 'undefined'
      ? `${window.location.origin}${qrConfig.checkInPath}`
      : qrConfig?.checkInPath || '';

  useEffect(() => {
    let cancelled = false;
    if (!fullCheckInUrl) {
      setQrImageUrl('');
      return;
    }
    QRCode.toDataURL(fullCheckInUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#050507', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrImageUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrImageUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [fullCheckInUrl]);

  if (!gymId) {
    return (
      <div className="rounded-2xl border border-white/12 bg-[#111116] p-6">
        <Alert type="error">No active gym selected. Select or create a gym in Gym &amp; Account.</Alert>
      </div>
    );
  }

  async function handleManualCheckIn(event) {
    event.preventDefault();
    if (busyKey) return;
    setError('');
    setNotice('');
    setBusyKey('manual-checkin');
    try {
      const payload = {
        memberId: checkInForm.memberId,
        date: checkInForm.date,
        notes: checkInForm.notes,
        ...(canAdmin ? { allowMultiple: checkInForm.allowMultiple } : {}),
      };
      const record = await markAttendance(idToken, gymId, payload);
      setNotice(`Checked in ${record?.memberName || record?.memberId} for ${record?.date}.`);
      setCheckInForm((prev) => ({ ...prev, notes: '', allowMultiple: false }));
      setShowCheckInPanel(false);
      await loadDaily(dateMode);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to record manual check-in.');
    } finally {
      setBusyKey('');
    }
  }

  async function handleCheckOut(entry) {
    if (busyKey) return;
    setError('');
    setNotice('');
    setBusyKey(`checkout-${entry.checkInId}`);
    try {
      const updated = await checkOutAttendance(idToken, gymId, {
        memberId: entry.memberId,
        date: entry.date,
        checkInId: entry.checkInId,
      });
      setNotice(`Checked out ${updated?.memberName || entry.memberId}.`);
      await loadDaily(dateMode);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to check out member.');
    } finally {
      setBusyKey('');
    }
  }

  async function handleUpdateQr(payload, okMsg) {
    if (busyKey) return;
    setError('');
    setNotice('');
    setBusyKey('qr-update');
    try {
      const next = await updateQrAttendanceConfig(idToken, gymId, payload);
      setQrConfig(next);
      setConfirmRotate(false);
      setNotice(okMsg);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to update QR configuration.');
    } finally {
      setBusyKey('');
    }
  }

  async function handleCopyQrLink() {
    if (!fullCheckInUrl) return;
    try {
      await navigator.clipboard.writeText(fullCheckInUrl);
      setNotice('Check-in link copied to clipboard.');
    } catch {
      setError('Unable to copy link automatically. Copy it manually from the box below.');
    }
  }

  async function handleStaffAction(staffId, action, dateOverride = staffDate) {
    if (busyKey) return;
    setError('');
    setNotice('');
    setBusyKey(`staff-${action}-${staffId}`);
    try {
      const record = await recordStaffAttendance(idToken, gymId, {
        staffId,
        action,
        date: dateOverride,
        notes: action === 'CHECK_IN' ? staffCheckForm.notes : '',
      });
      setNotice(
        action === 'CHECK_IN'
          ? `Checked in ${record?.staffName || staffId}.`
          : `Checked out ${record?.staffName || staffId}.`
      );
      if (action === 'CHECK_IN') {
        setStaffCheckForm((prev) => ({ ...prev, notes: '' }));
      }
      await loadStaffAttendance(dateOverride);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to update staff attendance.');
    } finally {
      setBusyKey('');
    }
  }

  const checkIns = dailyData?.checkIns || [];
  const currentlyInside = checkIns.filter((c) => !c.checkedOutAt).length;
  const selectableStaff = canAdmin
    ? staffProfiles
    : staffProfiles.filter((s) => s.linkedUserId && s.linkedUserId === currentUserId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#111116] p-4 sm:px-5">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-white">Attendance &amp; QR</h1>
          <p className="text-xs text-zinc-400">
            {activeGym?.gymName || 'Gym Workspace'} · Mode:{' '}
            {formatCheckinMode(gymSettings?.checkinMode)}
          </p>
        </div>

        <div className="flex w-full max-w-full items-center gap-1 overflow-x-auto no-scrollbar rounded-full border border-white/12 bg-[#16161C] p-1 sm:w-auto">
          {[
            { id: 'daily', label: 'Daily Check-Ins' },
            { id: 'qr', label: 'QR Standee' },
            { id: 'staff', label: 'Staff Attendance' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex-1 shrink-0 whitespace-nowrap rounded-full px-2.5 py-1.5 text-center text-xs font-medium transition-colors sm:flex-initial sm:px-3.5 sm:py-1 ${
                tab === item.id ? 'bg-[#F25E18] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Luminous Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Member Check-Ins',
            value: checkIns.length,
            note: dateMode === 'range' ? `${startDate} → ${endDate}` : singleDate,
            Icon: UsersIcon,
          },
          {
            label: 'Active On Floor',
            value: currentlyInside,
            note: 'Checked in, not checked out',
            Icon: ZapIcon,
          },
          {
            label: 'Gym QR Status',
            value: qrConfig?.configured ? (qrConfig.enabled ? 'Enabled' : 'Paused') : 'Not Setup',
            note: formatCheckinMode(gymSettings?.checkinMode),
            Icon: QrCodeIcon,
          },
          {
            label: 'Staff Records',
            value: staffRecords.length,
            note: `Staff date: ${staffDate}`,
            Icon: UserCheckIcon,
          },
        ].map(({ label, value, note, Icon }, idx) => (
          <GlowCard key={label} variantIdx={idx} innerClassName="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  {label}
                </p>
                <p className="mt-1.5 text-2xl font-semibold text-white">{value}</p>
                <p className="mt-0.5 text-xs text-zinc-300">{note}</p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white">
                <Icon className="h-4 w-4" />
              </span>
            </div>
          </GlowCard>
        ))}
      </div>

      <Alert type="success">{notice}</Alert>
      <Alert type="error">{error}</Alert>

      {tab === 'daily' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-white/12 bg-[#111116] p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400">View</label>
                <select
                  value={dateMode}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDateMode(next);
                    loadDaily(next);
                  }}
                  className={inputClass}
                >
                  <option value="single">Single date</option>
                  <option value="range">Date range</option>
                </select>
              </div>

              {dateMode === 'single' ? (
                <div>
                  <label htmlFor="att-date" className="block text-xs font-medium text-zinc-400">
                    Date
                  </label>
                  <input
                    id="att-date"
                    type="date"
                    value={singleDate}
                    onChange={(e) => setSingleDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="att-start" className="block text-xs font-medium text-zinc-400">
                      Start date
                    </label>
                    <input
                      id="att-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="att-end" className="block text-xs font-medium text-zinc-400">
                      End date
                    </label>
                    <input
                      id="att-end"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={() => loadDaily(dateMode)}
                disabled={loadingDaily}
                className={secondaryBtnClass}
              >
                {loadingDaily ? 'Loading...' : 'Load'}
              </button>
            </div>

            {canWrite && (
              <button
                type="button"
                onClick={() => setShowCheckInPanel((prev) => !prev)}
                className={primaryBtnClass}
              >
                {showCheckInPanel ? 'Close check-in' : 'Manual check-in'}
              </button>
            )}
          </div>

          {showCheckInPanel && canWrite && (
            <form
              onSubmit={handleManualCheckIn}
              className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Manual member check-in</h2>
                <button
                  type="button"
                  onClick={() => setShowCheckInPanel(false)}
                  className={secondaryBtnClass}
                >
                  Cancel
                </button>
              </div>

              {members.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  No active members loaded. Add an active member first in Members.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Field id="ci-member" label="Member *">
                      <select
                        id="ci-member"
                        required
                        value={checkInForm.memberId}
                        onChange={(e) =>
                          setCheckInForm((prev) => ({ ...prev, memberId: e.target.value }))
                        }
                        className={inputClass}
                      >
                        <option value="">Select member</option>
                        {members.map((m) => (
                          <option key={m.memberId} value={m.memberId}>
                            {m.fullName} ({m.phone})
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field id="ci-date" label="Date">
                      <input
                        id="ci-date"
                        type="date"
                        value={checkInForm.date}
                        onChange={(e) =>
                          setCheckInForm((prev) => ({ ...prev, date: e.target.value }))
                        }
                        className={inputClass}
                      />
                    </Field>

                    <Field id="ci-notes" label="Notes">
                      <input
                        id="ci-notes"
                        type="text"
                        maxLength={300}
                        value={checkInForm.notes}
                        onChange={(e) =>
                          setCheckInForm((prev) => ({ ...prev, notes: e.target.value }))
                        }
                        placeholder="Optional desk note"
                        className={inputClass}
                      />
                    </Field>
                  </div>

                  {canAdmin && (
                    <label className="flex items-center gap-2 text-xs text-zinc-300">
                      <input
                        type="checkbox"
                        checked={checkInForm.allowMultiple}
                        onChange={(e) =>
                          setCheckInForm((prev) => ({ ...prev, allowMultiple: e.target.checked }))
                        }
                        className="rounded border-white/20 bg-[#16161C] accent-[#F25E18]"
                      />
                      Allow multiple check-ins today (admin override)
                    </label>
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCheckInPanel(false)}
                      className={secondaryBtnClass}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busyKey === 'manual-checkin'}
                      className={primaryBtnClass}
                    >
                      {busyKey === 'manual-checkin' ? 'Checking in...' : 'Record check-in'}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          <div className="overflow-hidden rounded-2xl border border-white/12 bg-[#111116]">
            {loadingDaily && checkIns.length === 0 ? (
              <p className="p-6 text-sm text-zinc-400">Loading attendance...</p>
            ) : checkIns.length === 0 ? (
              <p className="p-6 text-sm text-zinc-400">No member check-ins for this date.</p>
            ) : (
              <>
                <div className="divide-y divide-white/10 md:hidden">
                  {checkIns.map((entry) => (
                    <div key={entry.checkInId} className="space-y-2 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium text-white">
                            {entry.memberName || entry.memberId}
                          </p>
                          <p className="text-xs text-zinc-400">
                            {entry.date} · In {formatTime(entry.checkedInAt)}
                            {entry.checkedOutAt ? ` · Out ${formatTime(entry.checkedOutAt)}` : ''}
                          </p>
                        </div>
                        <StatusBadge value={entry.method} />
                      </div>
                      {entry.notes && <p className="text-xs text-zinc-400">{entry.notes}</p>}
                      {canWrite && !entry.checkedOutAt && (
                        <button
                          type="button"
                          onClick={() => handleCheckOut(entry)}
                          disabled={busyKey === `checkout-${entry.checkInId}`}
                          className={secondaryBtnClass}
                        >
                          {busyKey === `checkout-${entry.checkInId}` ? 'Checking out...' : 'Check out'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="min-w-full divide-y divide-white/10 text-sm">
                    <thead className="bg-[#16161C] text-left text-xs font-medium text-zinc-400">
                      <tr>
                        <th className="px-4 py-3">Member</th>
                        <th className="px-4 py-3">Method</th>
                        <th className="px-4 py-3">Date &amp; Time</th>
                        <th className="px-4 py-3">Notes</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {checkIns.map((entry) => (
                        <tr key={entry.checkInId} className="hover:bg-white/[0.03]">
                          <td className="px-4 py-3 font-medium text-white">
                            {entry.memberName || entry.memberId}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge value={entry.method} />
                          </td>
                          <td className="px-4 py-3 text-xs text-zinc-300">
                            {entry.date} · In {formatTime(entry.checkedInAt)}
                            {entry.checkedOutAt ? ` → Out ${formatTime(entry.checkedOutAt)}` : ' (Inside)'}
                          </td>
                          <td className="px-4 py-3 text-xs text-zinc-400">{entry.notes || '—'}</td>
                          <td className="px-4 py-3 text-right">
                            {canWrite && !entry.checkedOutAt ? (
                              <button
                                type="button"
                                onClick={() => handleCheckOut(entry)}
                                disabled={busyKey === `checkout-${entry.checkInId}`}
                                className={secondaryBtnClass}
                              >
                                {busyKey === `checkout-${entry.checkInId}`
                                  ? 'Checking out...'
                                  : 'Check out'}
                              </button>
                            ) : (
                              <span className="text-xs text-zinc-500">Checked out</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'qr' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          <GlowCard variantIdx={0} className="lg:col-span-5" innerClassName="p-6">
            <div className="flex flex-col items-center gap-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FFB380]">
                Permanent Gym QR Standee
              </p>
              <h2 className="text-lg font-semibold text-white">{activeGym?.gymName || 'Deadlift Gym'}</h2>
              {qrConfig?.configured && qrImageUrl ? (
                <div className="inline-block rounded-2xl bg-white p-4 shadow-xl">
                  <img
                    src={qrImageUrl}
                    alt="Gym check-in QR code"
                    decoding="async"
                    className="mx-auto h-52 w-52 object-contain"
                  />
                </div>
              ) : (
                <div className="w-full rounded-2xl border border-dashed border-white/20 bg-[#0A0A0D] px-6 py-12 text-xs text-zinc-400">
                  {qrConfig?.configured
                    ? 'Preparing QR code preview...'
                    : 'QR check-in has not been generated for this gym yet.'}
                </div>
              )}
              <p className="text-xs text-zinc-300">
                Members scan with their phone camera to open your check-in page.
              </p>
              {qrImageUrl && (
                <a
                  href={qrImageUrl}
                  download={`${(activeGym?.gymName || 'deadlift-gym').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qr.png`}
                  className={secondaryBtnClass}
                >
                  Download QR PNG
                </a>
              )}
            </div>
          </GlowCard>

          <div className="space-y-5 lg:col-span-7">
            <div className="rounded-2xl border border-white/12 bg-[#111116] p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-white">QR Check-In Configuration</h2>
                  <p className="text-xs text-zinc-400">
                    Last rotated:{' '}
                    {qrConfig?.rotatedAt ? qrConfig.rotatedAt.slice(0, 10) : 'Not rotated yet'}
                  </p>
                </div>
                <StatusBadge value={qrConfig?.enabled ? 'ACTIVE' : 'INACTIVE'} />
              </div>

              {qrConfig?.configured ? (
                <div className="space-y-3 rounded-xl border border-white/10 bg-[#16161C] p-4 text-xs">
                  <div>
                    <p className="text-zinc-400">Direct Check-In URL</p>
                    <p className="mt-1 break-all font-mono text-zinc-200">{fullCheckInUrl}</p>
                  </div>
                  <div>
                    <p className="text-zinc-400">Check-In Code</p>
                    <p className="mt-1 break-all font-mono text-[#FFB380]">{qrConfig.qrCode}</p>
                  </div>
                  <button type="button" onClick={handleCopyQrLink} className={secondaryBtnClass}>
                    Copy check-in link
                  </button>
                </div>
              ) : null}

              {canAdmin ? (
                <div className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-4">
                  {!qrConfig?.configured ? (
                    <button
                      type="button"
                      disabled={busyKey === 'qr-update'}
                      onClick={() =>
                        handleUpdateQr({ enabled: true, rotate: true }, 'Gym QR code generated.')
                      }
                      className={primaryBtnClass}
                    >
                      {busyKey === 'qr-update' ? 'Generating...' : 'Generate gym QR'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busyKey === 'qr-update'}
                        onClick={() =>
                          handleUpdateQr(
                            { enabled: !qrConfig.enabled },
                            qrConfig.enabled ? 'QR check-in paused.' : 'QR check-in enabled.'
                          )
                        }
                        className={primaryBtnClass}
                      >
                        {qrConfig.enabled ? 'Pause QR check-ins' : 'Enable QR check-ins'}
                      </button>

                      {confirmRotate ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyKey === 'qr-update'}
                            onClick={() =>
                              handleUpdateQr(
                                { rotate: true },
                                'Rotated gym QR code. Print/share the updated standee.'
                              )
                            }
                            className="rounded-full border border-red-500/40 bg-red-500/15 px-3.5 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/25"
                          >
                            Confirm rotate (invalidates old QR)
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRotate(false)}
                            className={secondaryBtnClass}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRotate(true)}
                          className={secondaryBtnClass}
                        >
                          Rotate QR code
                        </button>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <p className="text-xs text-zinc-400">
                  Only OWNER, ADMIN, or MANAGER roles can enable, pause, or rotate QR settings.
                </p>
              )}
            </div>

            {canAdmin && (
              <div className="rounded-2xl border border-white/12 bg-[#111116] p-5 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-white">Member Portal Default Password</h2>
                  <p className="text-xs text-zinc-400">
                    Used when members first sign in via this QR standee or after you reset their portal password. Members who already chose a personal password keep theirs until you open View → Reset portal password in Members.
                  </p>
                </div>

                {loadingDefaultPwd && !defaultPwdSettings ? (
                  <p className="text-xs text-zinc-400">Loading current portal password policy...</p>
                ) : (
                  <form onSubmit={(e) => handleSaveDefaultPassword(e)} className="space-y-4">
                    <div className="rounded-xl border border-white/10 bg-[#16161C] p-3.5 text-xs text-zinc-300 space-y-1.5">
                      <p>
                        <span className="text-zinc-400">Active policy:</span>{' '}
                        <span className="font-medium text-white">
                          {defaultPwdSettings?.usingCustomDefault
                            ? 'Custom gym default password'
                            : `Gym name (${defaultPwdSettings?.gymName || activeGym?.gymName || 'default'})`}
                        </span>
                      </p>
                      {isOwner && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-zinc-400">Current password:</span>
                          {(() => {
                            const visiblePwd = defaultPwdSettings?.usingCustomDefault
                              ? defaultPwdSettings?.defaultPassword ?? null
                              : defaultPwdSettings?.defaultPassword ??
                                defaultPwdSettings?.gymName ??
                                activeGym?.gymName ??
                                null;
                            if (!visiblePwd) {
                              return (
                                <span className="text-zinc-300">
                                  Custom password set (save once below to reveal)
                                </span>
                              );
                            }
                            return (
                              <>
                                <code className="rounded bg-white/[0.06] px-2 py-0.5 font-mono text-xs text-white">
                                  {showDefaultPwd ? visiblePwd : '••••••••'}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => setShowDefaultPwd((v) => !v)}
                                  aria-label={
                                    showDefaultPwd
                                      ? 'Hide default member password'
                                      : 'Show default member password'
                                  }
                                  className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-white/10 hover:text-white"
                                >
                                  {showDefaultPwd ? 'Hide' : 'Show'}
                                </button>
                              </>
                            );
                          })()}
                        </div>
                      )}
                      {defaultPwdSettings?.updatedAt && (
                        <p className="text-zinc-500">
                          Last updated: {defaultPwdSettings.updatedAt.slice(0, 10)}
                        </p>
                      )}
                    </div>

                    <PasswordInput
                      id="default-member-password"
                      label="Set new custom default password"
                      hint="2–100 characters. Members must still choose their own password after first login."
                      value={defaultPwdInput}
                      onChange={(e) => setDefaultPwdInput(e.target.value)}
                      placeholder="Enter custom default password"
                      minLength={2}
                      maxLength={100}
                    />

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {defaultPwdSettings?.usingCustomDefault && (
                        <button
                          type="button"
                          onClick={() => handleSaveDefaultPassword(null, { resetToGymName: true })}
                          disabled={savingDefaultPwd}
                          className={secondaryBtnClass}
                        >
                          Reset to gym name
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={savingDefaultPwd || defaultPwdInput.trim().length < 2}
                        className={primaryBtnClass}
                      >
                        {savingDefaultPwd ? 'Saving...' : 'Save default password'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'staff' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label htmlFor="staff-att-date" className="block text-xs font-medium text-zinc-400">
                    Date
                  </label>
                  <input
                    id="staff-att-date"
                    type="date"
                    value={staffDate}
                    onChange={(e) => {
                      setStaffDate(e.target.value);
                      loadStaffAttendance(e.target.value);
                    }}
                    className={inputClass}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => loadStaffAttendance(staffDate)}
                  disabled={loadingStaffAtt}
                  className={secondaryBtnClass}
                >
                  {loadingStaffAtt ? 'Loading...' : 'Refresh'}
                </button>
              </div>
            </div>

            {selectableStaff.length > 0 && (
              <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-4 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-4">
                  <Field id="staff-ci-select" label="Staff member">
                    <select
                      id="staff-ci-select"
                      value={staffCheckForm.staffId}
                      onChange={(e) =>
                        setStaffCheckForm((prev) => ({ ...prev, staffId: e.target.value }))
                      }
                      className={inputClass}
                    >
                      {selectableStaff.map((s) => (
                        <option key={s.staffId} value={s.staffId}>
                          {s.fullName} ({s.role})
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                <div className="sm:col-span-4">
                  <Field id="staff-ci-notes" label="Shift notes">
                    <input
                      id="staff-ci-notes"
                      type="text"
                      maxLength={300}
                      value={staffCheckForm.notes}
                      onChange={(e) =>
                        setStaffCheckForm((prev) => ({ ...prev, notes: e.target.value }))
                      }
                      placeholder="Morning shift..."
                      className={inputClass}
                    />
                  </Field>
                </div>

                <div className="flex flex-wrap gap-2 sm:col-span-4">
                  <button
                    type="button"
                    disabled={!staffCheckForm.staffId || Boolean(busyKey)}
                    onClick={() => handleStaffAction(staffCheckForm.staffId, 'CHECK_IN')}
                    className={primaryBtnClass}
                  >
                    Check in staff
                  </button>
                  <button
                    type="button"
                    disabled={!staffCheckForm.staffId || Boolean(busyKey)}
                    onClick={() => handleStaffAction(staffCheckForm.staffId, 'CHECK_OUT')}
                    className={secondaryBtnClass}
                  >
                    Check out
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-2xl border border-white/12 bg-[#111116]">
            {loadingStaffAtt && staffRecords.length === 0 ? (
              <p className="p-6 text-sm text-zinc-400">Loading staff attendance...</p>
            ) : staffRecords.length === 0 ? (
              <p className="p-6 text-sm text-zinc-400">No staff check-ins on {staffDate}.</p>
            ) : (
              <ul className="divide-y divide-white/10">
                {staffRecords.map((rec) => {
                  const targetProfile = staffProfiles.find((s) => s.staffId === rec.staffId);
                  const canAct =
                    canAdmin ||
                    (targetProfile?.linkedUserId && targetProfile.linkedUserId === currentUserId);
                  return (
                    <li
                      key={rec.checkInId}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium text-white">
                          {rec.staffName || rec.staffId}{' '}
                          <span className="text-xs font-normal text-zinc-400">({rec.role})</span>
                        </p>
                        <p className="text-xs text-zinc-400">
                          In {formatTime(rec.checkedInAt)}
                          {rec.checkedOutAt ? ` · Out ${formatTime(rec.checkedOutAt)}` : ' (On duty)'}
                          {rec.notes ? ` · ${rec.notes}` : ''}
                        </p>
                      </div>
                      {!rec.checkedOutAt && canAct && (
                        <button
                          type="button"
                          onClick={() => handleStaffAction(rec.staffId, 'CHECK_OUT', rec.date)}
                          disabled={Boolean(busyKey)}
                          className={secondaryBtnClass}
                        >
                          Check out
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
