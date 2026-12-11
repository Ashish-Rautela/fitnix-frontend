import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildCreateStaffPayload,
  createStaffMember,
  deleteStaffMember,
  getStaffMember,
  importStaffMembers,
  listStaff,
  STAFF_EDIT_STATUSES,
  STAFF_ROLES,
  STAFF_STATUSES,
  updateStaffMember,
} from '../api/staff.js';
import {
  CheckCircleIcon,
  ChevronLeftIcon,
  ShieldIcon,
  UserCheckIcon,
  UsersIcon,
} from '../components/Icons.jsx';
import { formatMoney } from '../components/PlansSection.jsx';
import SpreadsheetImportPanel from '../components/SpreadsheetImportPanel.jsx';
import {
  Alert,
  Field,
  GlowCard,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  StatusBadge,
} from '../components/ui.jsx';
import {
  normalizeBooleanValue,
  normalizeImportDate,
  parseSalaryValue,
} from '../utils/spreadsheetImport.js';

const EMPTY_STAFF_FORM = {
  fullName: '',
  phone: '',
  email: '',
  role: 'TRAINER',
  grantAccess: true,
  specialization: '',
  salary: '',
  joiningDate: '',
  status: 'ACTIVE',
};

export default function StaffPage({
  idToken,
  activeGym,
  currentUserId,
  gymCurrency = 'INR',
  onSessionExpired,
}) {
  const gymId = activeGym?.gymId;
  const callerRole = activeGym?.role;
  const isOwner = callerRole === 'OWNER';
  const canManage = callerRole === 'OWNER' || callerRole === 'ADMIN';

  const [staff, setStaff] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    role: '',
    status: '',
    includeArchived: false,
    limit: 25,
  });

  const [panel, setPanel] = useState(null);
  const [createMode, setCreateMode] = useState('single');
  const [importDefaults, setImportDefaults] = useState({
    role: 'TRAINER',
    inviteMode: 'AUTO',
  });
  const [form, setForm] = useState(EMPTY_STAFF_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState('');
  const [removingId, setRemovingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const seqRef = useRef(0);

  async function fetchStaffList({ append = false, cursor = null, activeFilters = filters } = {}) {
    if (!gymId) return;
    const seq = ++seqRef.current;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError('');
    try {
      const data = await listStaff(idToken, gymId, {
        ...activeFilters,
        cursor: cursor || undefined,
      });
      if (seq !== seqRef.current) return;
      const incoming = data?.staff || [];
      setStaff((prev) => (append ? [...prev, ...incoming] : incoming));
      setNextCursor(data?.nextCursor || null);
    } catch (err) {
      if (seq !== seqRef.current) return;
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to load staff directory.');
    } finally {
      if (seq === seqRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }

  useEffect(() => {
    if (!gymId) return;
    fetchStaffList({ append: false, activeFilters: filters });
  }, [gymId, filters]);

  const assignableRoles = useMemo(
    () => (isOwner ? STAFF_ROLES : STAFF_ROLES.filter((r) => r !== 'ADMIN')),
    [isOwner]
  );

  const staffImportFields = useMemo(
    () => [
      {
        key: 'fullName',
        label: 'Full name',
        required: true,
        aliases: ['name', 'staff name', 'employee name', 'trainer name'],
      },
      {
        key: 'phone',
        label: 'Phone',
        required: true,
        aliases: ['phone number', 'mobile', 'mobile no', 'mobile number', 'contact'],
      },
      {
        key: 'role',
        label: 'Role',
        required: true,
        hasFallback: true,
        aliases: ['designation', 'position', 'job title', 'type'],
        hint: assignableRoles.join(', '),
      },
      {
        key: 'email',
        label: 'Email',
        aliases: ['email address', 'e-mail', 'mail'],
      },
      {
        key: 'specialization',
        label: 'Specialization',
        aliases: ['specialisation', 'specialty', 'expertise', 'skills', 'department'],
      },
      {
        key: 'salary',
        label: 'Monthly salary',
        aliases: ['pay', 'compensation', 'ctc', 'wage'],
      },
      {
        key: 'joiningDate',
        label: 'Joining date',
        aliases: ['join date', 'date of joining', 'doj', 'start date'],
        hint: 'YYYY-MM-DD, DD/MM/YYYY, or Excel date',
      },
      {
        key: 'grantAccess',
        label: 'Grant portal access',
        hasFallback: true,
        aliases: ['portal access', 'send invite', 'invite', 'access'],
        hint: 'Yes/No or True/False',
      },
    ],
    [assignableRoles]
  );

  const mapAndValidateStaffRows = useCallback(
    ({ rows, mapping }) => {
      const getVal = (row, key) => {
        const col = mapping[key];
        return col !== undefined && col !== '' ? row[Number(col)] || '' : '';
      };

      const validRows = [];
      const rowErrors = [];
      const previewRows = [];

      rows.forEach((rawRow, idx) => {
        const rowIndex = idx + 2;
        const rawRole = getVal(rawRow, 'role');
        const resolvedRole = (rawRole || importDefaults.role || 'TRAINER').trim().toUpperCase();
        const email = getVal(rawRow, 'email').trim();
        const rawSalary = getVal(rawRow, 'salary');
        const salary = parseSalaryValue(rawSalary);
        const rawGrant = getVal(rawRow, 'grantAccess');
        const parsedGrant = rawGrant ? normalizeBooleanValue(rawGrant) : undefined;
        const resolvedGrant =
          parsedGrant !== undefined
            ? parsedGrant
            : importDefaults.inviteMode === 'ALWAYS'
              ? true
              : importDefaults.inviteMode === 'NEVER'
                ? false
                : Boolean(email);

        const candidate = {
          rowIndex,
          fullName: getVal(rawRow, 'fullName'),
          phone: getVal(rawRow, 'phone'),
          role: resolvedRole,
          email,
          grantAccess: resolvedGrant,
          specialization: getVal(rawRow, 'specialization'),
          salary,
          joiningDate: normalizeImportDate(getVal(rawRow, 'joiningDate')),
        };

        const previewValues = {
          fullName: candidate.fullName,
          phone: candidate.phone,
          role: candidate.role,
          email: candidate.email,
          specialization: candidate.specialization,
        };

        let rowError = '';
        if (resolvedRole === 'ADMIN' && !isOwner) {
          rowError = 'Only the gym owner can add ADMIN staff';
        } else if (rawGrant && parsedGrant === undefined) {
          rowError = `Invalid Grant portal access value "${rawGrant}" (use Yes/No)`;
        } else {
          try {
            const validated = buildCreateStaffPayload(candidate);
            validRows.push({ ...validated, rowIndex });
          } catch (err) {
            rowError = err?.message || 'Invalid staff row';
          }
        }

        if (rowError) {
          rowErrors.push({ rowIndex, message: rowError });
        }
        if (previewRows.length < 8) {
          previewRows.push({ rowIndex, values: previewValues, error: rowError });
        }
      });

      return { validRows, rowErrors, previewRows };
    },
    [importDefaults, isOwner]
  );

  if (!gymId) {
    return (
      <div className="rounded-2xl border border-white/12 bg-[#111116] p-6">
        <Alert type="error">No active gym selected. Select or create a gym in Gym &amp; Account.</Alert>
      </div>
    );
  }

  function openCreate(mode = 'single') {
    setError('');
    setNotice('');
    setConfirmRemoveId('');
    setForm(EMPTY_STAFF_FORM);
    setImportDefaults({ role: 'TRAINER', inviteMode: 'AUTO' });
    setCreateMode(mode === 'import' ? 'import' : 'single');
    setPanel({ type: 'create' });
  }

  async function handleImportStaffBatch(validRows, { skipDuplicates, onProgress }) {
    setError('');
    setNotice('');
    const BATCH_SIZE = 50;
    const totalBatches = Math.ceil(validRows.length / BATCH_SIZE);
    let createdCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const allErrors = [];

    for (let i = 0; i < totalBatches; i += 1) {
      const chunk = validRows.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE);
      onProgress?.(`Importing batch ${i + 1} of ${totalBatches}…`);
      try {
        const res = await importStaffMembers(idToken, gymId, { staff: chunk, skipDuplicates });
        createdCount += res?.createdCount || 0;
        skippedCount += res?.skippedCount || 0;
        failedCount += res?.failedCount || 0;
        if (Array.isArray(res?.errors)) {
          allErrors.push(...res.errors);
        }
      } catch (err) {
        if (err?.status === 401) {
          onSessionExpired();
          return null;
        }
        throw err;
      }
    }

    if (createdCount > 0) {
      await fetchStaffList({ append: false, activeFilters: filters });
    }
    setNotice(
      `Imported ${createdCount} staff member${createdCount === 1 ? '' : 's'}${
        skippedCount ? `, skipped ${skippedCount} duplicate(s)` : ''
      }${failedCount ? `, ${failedCount} failed` : ''}.`
    );
    if (failedCount === 0) {
      setPanel(null);
    }
    return { createdCount, skippedCount, failedCount, errors: allErrors };
  }

  function openEdit(member) {
    setError('');
    setNotice('');
    setConfirmRemoveId('');
    setForm({
      fullName: member.fullName || '',
      phone: member.phone || '',
      email: member.email || '',
      role: member.role || 'STAFF',
      grantAccess: false,
      specialization: member.specialization || '',
      salary: member.salary !== null && member.salary !== undefined ? String(member.salary) : '',
      joiningDate: member.joiningDate || '',
      status: member.status === 'INACTIVE' || member.status === 'SUSPENDED' ? member.status : 'ACTIVE',
    });
    setPanel({ type: 'edit', member });
  }

  async function openView(member) {
    setError('');
    setNotice('');
    setConfirmRemoveId('');
    setPanel({ type: 'view', member });
    try {
      const fresh = await getStaffMember(idToken, gymId, member.staffId);
      if (fresh) {
        setStaff((prev) => prev.map((s) => (s.staffId === fresh.staffId ? fresh : s)));
        setPanel((prev) =>
          prev?.type === 'view' && prev.member?.staffId === fresh.staffId
            ? { type: 'view', member: fresh }
            : prev
        );
      }
    } catch (err) {
      if (err?.status === 401) onSessionExpired();
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      if (panel?.type === 'create') {
        const res = await createStaffMember(idToken, gymId, form);
        setNotice(
          res?.invite
            ? `Added ${res.staff.fullName} and created portal invite for ${res.invite.email}.`
            : `Added ${res.staff.fullName} to directory (no portal invite).`
        );
      } else if (panel?.type === 'edit') {
        const updated = await updateStaffMember(idToken, gymId, panel.member.staffId, {
          fullName: form.fullName,
          phone: form.phone,
          role: form.role,
          status: form.status,
          specialization: form.specialization,
          salary: form.salary,
          joiningDate: form.joiningDate,
        });
        setNotice(`Updated ${updated.fullName}.`);
      }
      setPanel(null);
      await fetchStaffList({ append: false, activeFilters: filters });
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to save staff record.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemove(member) {
    if (removingId) return;
    setError('');
    setNotice('');
    setRemovingId(member.staffId);
    try {
      await deleteStaffMember(idToken, gymId, member.staffId);
      setConfirmRemoveId('');
      if (panel?.member?.staffId === member.staffId) setPanel(null);
      setNotice(`Removed ${member.fullName} and revoked gym access.`);
      await fetchStaffList({ append: false, activeFilters: filters });
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to remove staff member.');
    } finally {
      setRemovingId('');
    }
  }

  function canEditRecord(member) {
    if (!canManage || member.status === 'ARCHIVED' || member.role === 'OWNER') return false;
    if (member.role === 'ADMIN' && !isOwner) return false;
    return true;
  }

  function canRemoveRecord(member) {
    if (!canEditRecord(member)) return false;
    if (member.linkedUserId && member.linkedUserId === currentUserId) return false;
    return true;
  }

  function renderStaffActions(member, align = 'justify-end') {
    return (
      <div className={`flex flex-wrap items-center gap-1.5 ${align}`}>
        <button type="button" onClick={() => openView(member)} className={secondaryBtnClass}>
          View
        </button>
        {canEditRecord(member) && (
          <button type="button" onClick={() => openEdit(member)} className={secondaryBtnClass}>
            Edit
          </button>
        )}
        {canRemoveRecord(member) &&
          (confirmRemoveId === member.staffId ? (
            <>
              <button
                type="button"
                onClick={() => handleRemove(member)}
                disabled={removingId === member.staffId}
                className="inline-flex shrink-0 items-center justify-center rounded-full border border-rose-400/35 bg-rose-500/15 px-3.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
              >
                {removingId === member.staffId ? 'Removing...' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmRemoveId('')}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRemoveId(member.staffId)}
              className={secondaryBtnClass}
            >
              Remove
            </button>
          ))}
      </div>
    );
  }

  const activeCount = staff.filter((s) => s.status === 'ACTIVE').length;
  const linkedCount = staff.filter((s) => s.inviteStatus === 'LINKED').length;
  const pendingCount = staff.filter((s) => s.inviteStatus === 'PENDING').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#111116] p-4 sm:px-5">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-white">Staff &amp; Access</h1>
          <p className="text-xs text-zinc-400">
            {activeGym?.gymName || 'Gym Workspace'} · Manage trainers, front desk, and portal invites
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fetchStaffList({ append: false, activeFilters: filters })}
            disabled={loading}
            className={secondaryBtnClass}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          {canManage && (
            <>
              <button type="button" onClick={() => openCreate('import')} className={secondaryBtnClass}>
                Import CSV / Excel
              </button>
              <button type="button" onClick={() => openCreate('single')} className={primaryBtnClass}>
                Add staff
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Visible Staff', value: staff.length, note: 'Loaded profiles', Icon: UsersIcon },
          { label: 'Active Staff', value: activeCount, note: 'Active roster', Icon: UserCheckIcon },
          { label: 'Portal Linked', value: linkedCount, note: 'Signed-in accounts', Icon: ShieldIcon },
          { label: 'Pending Invites', value: pendingCount, note: 'Awaiting acceptance', Icon: CheckCircleIcon },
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

      {panel?.type === 'view' && panel.member && (
        <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3.5">
            <button
              type="button"
              onClick={() => setPanel(null)}
              className={`${secondaryBtnClass} gap-1.5`}
            >
              <ChevronLeftIcon className="h-3.5 w-3.5" />
              Back
            </button>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-white">{panel.member.fullName}</h2>
              <StatusBadge value={panel.member.status} />
              <StatusBadge value={panel.member.inviteStatus} />
            </div>
            <p className="mt-1 text-xs text-zinc-400">Role: {panel.member.role}</p>
          </div>

          <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-[#16161C] p-4 space-y-1 break-words">
              <p className="text-zinc-200">
                <span className="text-zinc-400">Phone:</span> {panel.member.phone}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Email:</span> {panel.member.email || '—'}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Specialization:</span>{' '}
                {panel.member.specialization || '—'}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#16161C] p-4 space-y-1">
              <p className="text-zinc-200">
                <span className="text-zinc-400">Joining date:</span>{' '}
                {panel.member.joiningDate || '—'}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Salary:</span>{' '}
                {panel.member.salary !== null && panel.member.salary !== undefined
                  ? formatMoney(panel.member.salary, gymCurrency)
                  : canManage
                    ? 'Not set'
                    : 'Hidden (Admin/Owner only)'}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Workspace access:</span>{' '}
                {panel.member.linkedUserId ? 'Active account' : 'Not linked'}
              </p>
            </div>
          </div>
        </section>
      )}

      {panel?.type === 'create' && createMode === 'import' ? (
        <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-sm font-semibold text-white">Add staff members</h2>
              <div className="flex items-center gap-1 rounded-full border border-white/12 bg-[#16161C] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setCreateMode('single')}
                  className="rounded-full px-3 py-1 font-medium text-zinc-400 hover:text-white"
                >
                  Single staff
                </button>
                <button
                  type="button"
                  onClick={() => setCreateMode('import')}
                  className="rounded-full bg-[#F25E18] px-3 py-1 font-medium text-white"
                >
                  Upload CSV / Excel
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPanel(null)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
          </div>

          <SpreadsheetImportPanel
            entityLabel="staff"
            singularLabel="staff member"
            fields={staffImportFields}
            sampleFileName="deadlift-staff-template.csv"
            sampleHeaders={[
              'Full Name',
              'Phone',
              'Role',
              'Email',
              'Specialization',
              'Monthly Salary',
              'Joining Date',
            ]}
            sampleRows={[
              [
                'Vikram Singh',
                '+91 98765 01234',
                'TRAINER',
                'vikram@example.com',
                'Strength & Conditioning',
                '25000',
                '2026-12-10',
              ],
            ]}
            mapAndValidateRows={mapAndValidateStaffRows}
            onImportRecords={handleImportStaffBatch}
            onCancel={() => setPanel(null)}
            renderDefaults={() => (
              <div className="rounded-xl border border-white/10 bg-[#16161C] p-3.5 space-y-3">
                <p className="text-xs font-medium text-zinc-300">
                  Default settings when columns are blank or unmapped
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field id="import-staff-role" label="Default role">
                    <select
                      id="import-staff-role"
                      value={importDefaults.role}
                      onChange={(e) => setImportDefaults((p) => ({ ...p, role: e.target.value }))}
                      className={inputClass}
                    >
                      {assignableRoles.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field id="import-staff-invite-mode" label="Portal invite policy">
                    <select
                      id="import-staff-invite-mode"
                      value={importDefaults.inviteMode}
                      onChange={(e) =>
                        setImportDefaults((p) => ({ ...p, inviteMode: e.target.value }))
                      }
                      className={inputClass}
                    >
                      <option value="AUTO">Send invite when Email is present (auto)</option>
                      <option value="ALWAYS">Require Email &amp; invite all rows</option>
                      <option value="NEVER">Directory only (no portal invites)</option>
                    </select>
                  </Field>
                </div>
              </div>
            )}
          />
        </section>
      ) : (panel?.type === 'create' || panel?.type === 'edit') && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-sm font-semibold text-white">
                {panel.type === 'create' ? 'Add staff member' : `Edit ${panel.member.fullName}`}
              </h2>
              {panel.type === 'create' && (
                <div className="flex items-center gap-1 rounded-full border border-white/12 bg-[#16161C] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setCreateMode('single')}
                    className="rounded-full bg-[#F25E18] px-3 py-1 font-medium text-white"
                  >
                    Single staff
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateMode('import')}
                    className="rounded-full px-3 py-1 font-medium text-zinc-400 hover:text-white"
                  >
                    Upload CSV / Excel
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPanel(null)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="staff-name" label="Full name *">
              <input
                id="staff-name"
                type="text"
                minLength={2}
                maxLength={120}
                required
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                placeholder="Vikram Singh"
                className={inputClass}
              />
            </Field>

            <Field id="staff-phone" label="Phone *">
              <input
                id="staff-phone"
                type="tel"
                minLength={7}
                maxLength={20}
                required
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+91 98765 01234"
                className={inputClass}
              />
            </Field>

            <Field id="staff-role" label="Role *">
              <select
                id="staff-role"
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                className={inputClass}
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </Field>

            {panel.type === 'create' ? (
              <Field
                id="staff-email"
                label="Email"
                hint="Required when granting portal access"
              >
                <input
                  id="staff-email"
                  type="email"
                  required={form.grantAccess}
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="vikram@example.com"
                  className={inputClass}
                />
              </Field>
            ) : (
              <Field id="staff-status" label="Status">
                <select
                  id="staff-status"
                  value={form.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                  className={inputClass}
                >
                  {STAFF_EDIT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field id="staff-spec" label="Specialization">
              <input
                id="staff-spec"
                type="text"
                maxLength={120}
                value={form.specialization}
                onChange={(e) => setForm((p) => ({ ...p, specialization: e.target.value }))}
                placeholder="Strength & Conditioning"
                className={inputClass}
              />
            </Field>

            <Field id="staff-salary" label="Monthly salary">
              <input
                id="staff-salary"
                type="number"
                min={0}
                max={10000000}
                step="0.01"
                value={form.salary}
                onChange={(e) => setForm((p) => ({ ...p, salary: e.target.value }))}
                placeholder="25000"
                className={inputClass}
              />
            </Field>

            <Field id="staff-join" label="Joining date">
              <input
                id="staff-join"
                type="date"
                value={form.joiningDate}
                onChange={(e) => setForm((p) => ({ ...p, joiningDate: e.target.value }))}
                className={inputClass}
              />
            </Field>
          </div>

          {panel.type === 'create' && (
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={form.grantAccess}
                onChange={(e) => setForm((p) => ({ ...p, grantAccess: e.target.checked }))}
                className="rounded border-white/20 bg-[#16161C] accent-[#F25E18]"
              />
              Grant portal access (sends pending invite matched by verified email)
            </label>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setPanel(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className={primaryBtnClass}>
              {submitting ? 'Saving...' : panel.type === 'create' ? 'Add staff' : 'Save changes'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="rounded-2xl border border-white/12 bg-[#111116] p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFilters((p) => ({ ...p, search: searchInput.trim() }));
          }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end"
        >
          <div className="sm:col-span-2 lg:col-span-5">
            <label htmlFor="staff-search" className="block text-xs font-medium text-zinc-400">
              Search
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="staff-search"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Name, phone, email, specialization"
                className="block min-w-0 flex-1 rounded-lg border border-white/15 bg-[#16161C] px-3 py-2 text-base text-white placeholder:text-zinc-500 focus:border-[#F25E18] focus:outline-none sm:py-1.5 sm:text-sm"
              />
              <button type="submit" className={secondaryBtnClass}>
                Search
              </button>
              {filters.search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setFilters((p) => ({ ...p, search: '' }));
                  }}
                  className={secondaryBtnClass}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-5 lg:grid-cols-2">
            <div>
              <label htmlFor="staff-filter-role" className="block text-xs font-medium text-zinc-400">
                Role
              </label>
              <select
                id="staff-filter-role"
                value={filters.role}
                onChange={(e) => setFilters((p) => ({ ...p, role: e.target.value }))}
                className={inputClass}
              >
                <option value="">All roles</option>
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="staff-filter-status" className="block text-xs font-medium text-zinc-400">
                Status
              </label>
              <select
                id="staff-filter-status"
                value={filters.status}
                onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}
                className={inputClass}
              >
                <option value="">Default</option>
                {STAFF_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-1.5 py-1.5 text-xs text-zinc-300 lg:col-span-2">
            <input
              type="checkbox"
              checked={filters.status === 'ARCHIVED' ? true : filters.includeArchived}
              disabled={Boolean(filters.status)}
              onChange={(e) => setFilters((p) => ({ ...p, includeArchived: e.target.checked }))}
              className="rounded border-white/20 bg-[#16161C] accent-[#F25E18]"
            />
            Include archived
          </label>
        </form>
      </div>

      {/* Staff List */}
      <div className="overflow-hidden rounded-2xl border border-white/12 bg-[#111116]">
        {loading && staff.length === 0 ? (
          <p className="p-6 text-sm text-zinc-400">Loading staff...</p>
        ) : staff.length === 0 ? (
          <p className="p-6 text-sm text-zinc-400">No staff members found.</p>
        ) : (
          <>
            <div className="divide-y divide-white/10 md:hidden">
              {staff.map((m) => (
                <div key={m.staffId} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-white">{m.fullName}</p>
                      <p className="text-xs text-zinc-400">
                        {m.role} · {m.phone}
                      </p>
                    </div>
                    <StatusBadge value={m.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <StatusBadge value={m.inviteStatus} />
                    {m.salary !== null && m.salary !== undefined && (
                      <span className="text-zinc-300">{formatMoney(m.salary, gymCurrency)}</span>
                    )}
                  </div>
                  {renderStaffActions(m, 'justify-start')}
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-white/10 text-sm">
                <thead className="bg-[#16161C] text-left text-xs font-medium text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Staff</th>
                    <th className="px-4 py-3">Role &amp; Access</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Salary</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {staff.map((m) => (
                    <tr key={m.staffId} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-white">{m.fullName}</p>
                        <p className="text-xs text-zinc-400">
                          {m.phone}
                          {m.email ? ` · ${m.email}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-white">{m.role}</span>
                          <StatusBadge value={m.inviteStatus} />
                        </div>
                        {m.specialization && (
                          <p className="mt-0.5 text-zinc-400">{m.specialization}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={m.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-300">
                        {m.salary !== null && m.salary !== undefined
                          ? formatMoney(m.salary, gymCurrency)
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {renderStaffActions(m, 'justify-end')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {nextCursor && (
          <div className="border-t border-white/10 bg-[#16161C] px-4 py-3 text-center">
            <button
              type="button"
              onClick={() =>
                fetchStaffList({ append: true, cursor: nextCursor, activeFilters: filters })
              }
              disabled={loadingMore}
              className={secondaryBtnClass}
            >
              {loadingMore ? 'Loading more...' : 'Load more'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
