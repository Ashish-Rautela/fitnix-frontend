import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getMemberAttendance } from '../api/attendance.js';
import {
  archiveMember,
  assignMembershipPlan,
  buildCreateMemberPayload,
  createMember,
  GENDERS,
  getDefaultMemberPasswordSettings,
  getMember,
  importMembers,
  listMembers,
  listPlans,
  MEMBERSHIP_STATUSES,
  resetMemberPassword,
  updateDefaultMemberPasswordSettings,
  updateMember,
} from '../api/members.js';
import AttendanceHeatmap from '../components/AttendanceHeatmap.jsx';
import {
  ChevronLeftIcon,
  LayersIcon,
  UserCheckIcon,
  UsersIcon,
  WalletIcon,
} from '../components/Icons.jsx';
import PlansSection, { formatMoney } from '../components/PlansSection.jsx';
import SpreadsheetImportPanel from '../components/SpreadsheetImportPanel.jsx';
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
import { SAMPLE_MEMBERS, SAMPLE_PLANS } from '../data/sampleGymData.js';
import {
  normalizeBooleanValue,
  normalizeGenderValue,
  normalizeImportDate,
} from '../utils/spreadsheetImport.js';

const MEMBER_WRITE_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', 'STAFF']);
const MEMBER_ADMIN_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER']);

const EMPTY_MEMBER_FORM = {
  fullName: '',
  phone: '',
  email: '',
  gender: '',
  dateOfBirth: '',
  address: '',
  emergencyContact: '',
  notes: '',
  planId: '',
  startDate: '',
  status: 'ACTIVE',
  allowMultipleCheckins: false,
};

function memberToForm(member) {
  return {
    fullName: member.fullName || '',
    phone: member.phone || '',
    email: member.email || '',
    gender: member.gender || '',
    dateOfBirth: member.dateOfBirth || '',
    address: member.address || '',
    emergencyContact: member.emergencyContact || '',
    notes: member.notes || '',
    planId: '',
    startDate: '',
    status: member.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    allowMultipleCheckins: Boolean(member.allowMultipleCheckins),
  };
}

function formatReadableDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatPlanOption(plan, fallbackCurrency = 'INR') {
  return `${plan.name} (${formatMoney(plan.price, plan.currency || fallbackCurrency)} / ${plan.durationDays}d)`;
}

function computeSampleEndDate(startIso, durationDays) {
  const dt = new Date(`${startIso}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + durationDays);
  return dt.toISOString().slice(0, 10);
}

const compactInputClass =
  'mt-1 block w-full rounded-lg border border-white/15 bg-[#16161C] px-2.5 py-2 text-base text-white focus:border-[#F25E18] focus:outline-none sm:py-1.5 sm:text-sm';

export default function MembersPage({
  idToken,
  activeGym,
  gymCurrency = 'INR',
  onSessionExpired,
  initialSampleMode = false,
  initialSection = 'members',
}) {
  const gymId = activeGym?.gymId;
  const role = activeGym?.role;
  const canWrite = MEMBER_WRITE_ROLES.has(role);
  const canAdmin = MEMBER_ADMIN_ROLES.has(role);

  const [section, setSection] = useState(initialSection);
  const [sampleMode, setSampleMode] = useState(initialSampleMode);
  const [sampleMembersStore, setSampleMembersStore] = useState(SAMPLE_MEMBERS);
  const [activePlans, setActivePlans] = useState([]);

  const [members, setMembers] = useState([]);
  const [nextToken, setNextToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    status: '',
    membershipStatus: '',
    includeArchived: false,
    limit: 25,
  });

  const [panel, setPanel] = useState(null);
  const [createMode, setCreateMode] = useState('single');
  const [importDefaults, setImportDefaults] = useState({
    planId: '',
    startDate: '',
    allowMultipleCheckins: false,
  });
  const [form, setForm] = useState(EMPTY_MEMBER_FORM);
  const [assignForm, setAssignForm] = useState({ planId: '', startDate: '', notes: '' });
  const [submitting, setSubmitting] = useState(false);
  const [confirmArchiveId, setConfirmArchiveId] = useState('');
  const [archivingId, setArchivingId] = useState('');
  const [confirmResetId, setConfirmResetId] = useState('');
  const [resettingPasswordId, setResettingPasswordId] = useState('');
  const [defaultPwdSettings, setDefaultPwdSettings] = useState(null);
  const [loadingDefaultPwd, setLoadingDefaultPwd] = useState(false);
  const [defaultPwdInput, setDefaultPwdInput] = useState('');
  const [savingDefaultPwd, setSavingDefaultPwd] = useState(false);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const requestSeqRef = useRef(0);

  async function loadActivePlans() {
    if (sampleMode) {
      setActivePlans(SAMPLE_PLANS.filter((p) => p.status === 'ACTIVE'));
      return;
    }
    if (!gymId) return;
    try {
      const data = await listPlans(idToken, gymId, { includeInactive: false });
      setActivePlans(data?.plans || []);
    } catch (err) {
      if (err?.status === 401) onSessionExpired();
    }
  }

  function applySampleFilters(list, activeFilters) {
    const search = (activeFilters.search || '').trim().toLowerCase();
    return list.filter((m) => {
      if (activeFilters.status) {
        if (m.status !== activeFilters.status) return false;
      } else if (!activeFilters.includeArchived && m.status === 'ARCHIVED') {
        return false;
      }
      if (activeFilters.membershipStatus && m.membershipStatus !== activeFilters.membershipStatus) {
        return false;
      }
      if (
        search &&
        !(
          (m.fullName && m.fullName.toLowerCase().includes(search)) ||
          (m.phone && m.phone.toLowerCase().includes(search)) ||
          (m.email && m.email.toLowerCase().includes(search))
        )
      ) {
        return false;
      }
      return true;
    });
  }

  async function fetchMembers({ append = false, cursor = null, activeFilters = filters } = {}) {
    if (sampleMode) {
      setError('');
      setLoading(false);
      setLoadingMore(false);
      setMembers(applySampleFilters(sampleMembersStore, activeFilters));
      setNextToken(null);
      return;
    }
    if (!gymId) return;
    const seq = ++requestSeqRef.current;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const data = await listMembers(idToken, gymId, {
        ...activeFilters,
        nextToken: cursor || undefined,
      });
      if (seq !== requestSeqRef.current) return;
      const incoming = data?.members || [];
      setMembers((prev) => (append ? [...prev, ...incoming] : incoming));
      setNextToken(data?.nextToken || null);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to load members.');
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }

  useEffect(() => {
    if (!gymId && !sampleMode) return;
    loadActivePlans();
  }, [gymId, sampleMode]);

  useEffect(() => {
    if (!gymId && !sampleMode) return;
    fetchMembers({ append: false, activeFilters: filters });
  }, [gymId, filters, sampleMode, sampleMembersStore]);

  const memberImportFields = useMemo(() => {
    const fields = [
      {
        key: 'fullName',
        label: 'Full name',
        required: true,
        aliases: ['name', 'member name', 'member', 'client name', 'first name'],
      },
      {
        key: 'phone',
        label: 'Phone',
        required: true,
        aliases: ['phone number', 'mobile', 'mobile no', 'mobile number', 'contact', 'whatsapp', 'tel'],
      },
      {
        key: 'email',
        label: 'Email',
        aliases: ['email address', 'e-mail', 'mail'],
      },
      {
        key: 'gender',
        label: 'Gender',
        aliases: ['sex'],
        hint: 'MALE, FEMALE, or OTHER',
      },
      {
        key: 'dateOfBirth',
        label: 'Date of birth',
        aliases: ['dob', 'birth date', 'birthdate', 'birthday'],
        hint: 'YYYY-MM-DD, DD/MM/YYYY, or Excel date',
      },
      {
        key: 'address',
        label: 'Address',
        aliases: ['street', 'location', 'city', 'residence'],
      },
      {
        key: 'emergencyContact',
        label: 'Emergency contact',
        aliases: ['emergency', 'emergency phone', 'guardian', 'ice'],
      },
      {
        key: 'notes',
        label: 'Notes',
        aliases: ['note', 'remarks', 'comment', 'comments'],
      },
      {
        key: 'planName',
        label: 'Membership plan',
        hasFallback: true,
        aliases: ['plan', 'membership', 'membership plan', 'plan id', 'package'],
        hint: 'Matches active plan name or ID',
      },
      {
        key: 'startDate',
        label: 'Plan start date',
        hasFallback: true,
        aliases: ['plan start', 'membership start', 'join date', 'valid from'],
      },
    ];
    if (canAdmin) {
      fields.push({
        key: 'allowMultipleCheckins',
        label: 'Multi check-in/day',
        hasFallback: true,
        aliases: ['multi checkin', 'multiple checkins', 'allow multiple checkins'],
        hint: 'Yes/No or True/False',
      });
    }
    return fields;
  }, [canAdmin]);

  const mapAndValidateMemberRows = useCallback(
    ({ rows, mapping }) => {
      const planByKey = new Map();
      for (const p of activePlans) {
        if (p.planId) planByKey.set(String(p.planId).trim().toLowerCase(), p);
        if (p.name) planByKey.set(String(p.name).trim().toLowerCase(), p);
      }

      const getVal = (row, key) => {
        const col = mapping[key];
        return col !== undefined && col !== '' ? row[Number(col)] || '' : '';
      };

      const validRows = [];
      const rowErrors = [];
      const previewRows = [];

      rows.forEach((rawRow, idx) => {
        const rowIndex = idx + 2;
        const rawPlan = getVal(rawRow, 'planName');
        const matchedPlan = rawPlan ? planByKey.get(rawPlan.trim().toLowerCase()) || null : null;
        const resolvedPlanId = rawPlan ? matchedPlan?.planId || '' : importDefaults.planId || '';
        const rawStart = getVal(rawRow, 'startDate');
        const resolvedStart = resolvedPlanId
          ? normalizeImportDate(rawStart) || importDefaults.startDate || ''
          : '';
        const rawMulti = canAdmin ? getVal(rawRow, 'allowMultipleCheckins') : '';
        const parsedMulti = canAdmin
          ? normalizeBooleanValue(rawMulti) ?? Boolean(importDefaults.allowMultipleCheckins)
          : undefined;

        const candidate = {
          rowIndex,
          fullName: getVal(rawRow, 'fullName'),
          phone: getVal(rawRow, 'phone'),
          email: getVal(rawRow, 'email'),
          gender: normalizeGenderValue(getVal(rawRow, 'gender')),
          dateOfBirth: normalizeImportDate(getVal(rawRow, 'dateOfBirth')),
          address: getVal(rawRow, 'address'),
          emergencyContact: getVal(rawRow, 'emergencyContact'),
          notes: getVal(rawRow, 'notes'),
          planId: resolvedPlanId,
          startDate: resolvedStart,
          ...(canAdmin ? { allowMultipleCheckins: parsedMulti } : {}),
        };

        const previewValues = {
          fullName: candidate.fullName,
          phone: candidate.phone,
          email: candidate.email,
          gender: candidate.gender,
          dateOfBirth: candidate.dateOfBirth,
          planName: rawPlan || activePlans.find((p) => p.planId === resolvedPlanId)?.name || '',
        };

        let rowError = '';
        if (rawPlan && !matchedPlan) {
          rowError = `Unknown or inactive plan "${rawPlan}"`;
        } else if (canAdmin && rawMulti && normalizeBooleanValue(rawMulti) === undefined) {
          rowError = `Invalid Multi check-in value "${rawMulti}" (use Yes/No)`;
        } else {
          try {
            const validated = buildCreateMemberPayload(candidate);
            validRows.push({ ...validated, rowIndex });
          } catch (err) {
            rowError = err?.message || 'Invalid member row';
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
    [activePlans, canAdmin, importDefaults]
  );

  function toggleSampleMode(enabled) {
    setError('');
    setNotice('');
    setPanel(null);
    setConfirmArchiveId('');
    setSampleMode(enabled);
  }

  if (!gymId && !sampleMode) {
    return (
      <div className="rounded-2xl border border-white/12 bg-[#111116] p-6">
        <Alert type="error">No active gym selected. Select or create a gym in Gym &amp; Account.</Alert>
      </div>
    );
  }

  function updateField(field) {
    return (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));
  }

  function replaceMemberInState(updated) {
    setMembers((prev) => prev.map((m) => (m.memberId === updated.memberId ? updated : m)));
  }

  function openCreate(mode = 'single') {
    setError('');
    setNotice('');
    setConfirmArchiveId('');
    setConfirmResetId('');
    setForm(EMPTY_MEMBER_FORM);
    setImportDefaults({ planId: '', startDate: '', allowMultipleCheckins: false });
    setCreateMode(mode === 'import' ? 'import' : 'single');
    setPanel({ type: 'create' });
  }

  async function handleImportMembersBatch(validRows, { skipDuplicates, onProgress }) {
    setError('');
    setNotice('');

    if (sampleMode) {
      const nowIso = new Date().toISOString();
      const seenPhones = new Set(
        sampleMembersStore.map((m) => String(m.phone || '').replace(/\D/g, '').slice(-10)).filter(Boolean)
      );
      const added = [];
      let skippedCount = 0;

      for (const row of validRows) {
        const phoneKey = String(row.phone || '').replace(/\D/g, '').slice(-10);
        if (skipDuplicates && phoneKey && seenPhones.has(phoneKey)) {
          skippedCount += 1;
          continue;
        }
        if (phoneKey) seenPhones.add(phoneKey);
        const chosenPlan = activePlans.find((p) => p.planId === row.planId);
        const startDate = row.startDate || nowIso.slice(0, 10);
        added.push({
          memberId: `sample-${Date.now()}-${added.length + 1}`,
          fullName: row.fullName,
          phone: row.phone,
          email: row.email || null,
          gender: row.gender || null,
          dateOfBirth: row.dateOfBirth || null,
          address: row.address || null,
          emergencyContact: row.emergencyContact || null,
          notes: row.notes || null,
          status: 'ACTIVE',
          allowMultipleCheckins: canAdmin ? Boolean(row.allowMultipleCheckins) : false,
          currentPlanId: chosenPlan?.planId || null,
          currentPlanName: chosenPlan?.name || null,
          planPrice: chosenPlan?.price ?? null,
          currency: chosenPlan?.currency || null,
          membershipStartDate: chosenPlan ? startDate : null,
          membershipEndDate: chosenPlan ? computeSampleEndDate(startDate, chosenPlan.durationDays) : null,
          membershipStatus: chosenPlan ? 'ACTIVE' : 'NONE',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (added.length > 0) {
        setSampleMembersStore((prev) => [...added, ...prev]);
      }
      setNotice(`Imported ${added.length} sample member${added.length === 1 ? '' : 's'}${skippedCount ? ` (${skippedCount} duplicate skipped)` : ''}.`);
      setPanel(null);
      return { createdCount: added.length, skippedCount, failedCount: 0, errors: [] };
    }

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
        const res = await importMembers(idToken, gymId, { members: chunk, skipDuplicates });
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
      await fetchMembers({ append: false, activeFilters: filters });
    }
    setNotice(
      `Imported ${createdCount} member${createdCount === 1 ? '' : 's'}${
        skippedCount ? `, skipped ${skippedCount} duplicate(s)` : ''
      }${failedCount ? `, ${failedCount} failed` : ''}.`
    );
    if (failedCount === 0) {
      setPanel(null);
    }
    return { createdCount, skippedCount, failedCount, errors: allErrors };
  }

  async function retryMemberAttendance(memberId) {
    setPanel((prev) =>
      prev?.type === 'view' && prev.member?.memberId === memberId
        ? { ...prev, loadingAttendance: true, attendanceError: '' }
        : prev
    );
    try {
      const att = await getMemberAttendance(idToken, gymId, memberId);
      setPanel((prev) =>
        prev?.type === 'view' && prev.member?.memberId === memberId
          ? { ...prev, loadingAttendance: false, attendance: att, attendanceError: '' }
          : prev
      );
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setPanel((prev) =>
        prev?.type === 'view' && prev.member?.memberId === memberId
          ? {
              ...prev,
              loadingAttendance: false,
              attendanceError: err?.message || 'Unable to load attendance history.',
            }
          : prev
      );
    }
  }

  async function openView(member) {
    setError('');
    setNotice('');
    setConfirmArchiveId('');
    setConfirmResetId('');
    if (sampleMode) {
      setPanel({ type: 'view', member, loadingDetail: false });
      return;
    }

    setPanel({
      type: 'view',
      member,
      loadingDetail: true,
      loadingAttendance: true,
      attendance: null,
      attendanceError: '',
    });

    const [memberRes, attRes] = await Promise.allSettled([
      getMember(idToken, gymId, member.memberId),
      getMemberAttendance(idToken, gymId, member.memberId),
    ]);

    if (
      (memberRes.status === 'rejected' && memberRes.reason?.status === 401) ||
      (attRes.status === 'rejected' && attRes.reason?.status === 401)
    ) {
      onSessionExpired();
      return;
    }

    const freshMember = memberRes.status === 'fulfilled' && memberRes.value ? memberRes.value : null;
    if (freshMember) {
      replaceMemberInState(freshMember);
    }
    if (memberRes.status === 'rejected') {
      setError(memberRes.reason?.message || 'Unable to fetch member details.');
    }

    setPanel((prev) =>
      prev?.type === 'view' && prev.member?.memberId === member.memberId
        ? {
            ...prev,
            member: freshMember || prev.member,
            loadingDetail: false,
            loadingAttendance: false,
            attendance: attRes.status === 'fulfilled' ? attRes.value : null,
            attendanceError:
              attRes.status === 'rejected'
                ? attRes.reason?.message || 'Unable to load attendance history.'
                : '',
          }
        : prev
    );
  }

  function openEdit(member) {
    setError('');
    setNotice('');
    setConfirmArchiveId('');
    setConfirmResetId('');
    setForm(memberToForm(member));
    setPanel({ type: 'edit', member });
  }

  function openAssignPlan(member) {
    setError('');
    setNotice('');
    setConfirmArchiveId('');
    setConfirmResetId('');
    setAssignForm({
      planId: activePlans.some((p) => p.planId === member.currentPlanId)
        ? member.currentPlanId
        : activePlans[0]?.planId || '',
      startDate: '',
      notes: '',
    });
    setPanel({ type: 'assign', member });
  }

  async function openDefaultPasswordSettings() {
    setError('');
    setNotice('');
    setConfirmArchiveId('');
    setConfirmResetId('');
    setDefaultPwdInput('');
    setPanel({ type: 'default-password' });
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

  async function handleResetMemberPassword(member) {
    if (resettingPasswordId) return;
    setError('');
    setNotice('');
    setResettingPasswordId(member.memberId);
    try {
      const res = await resetMemberPassword(idToken, gymId, member.memberId);
      setConfirmResetId('');
      const targetLabel =
        res?.resetTo === 'CUSTOM_DEFAULT' ? 'the gym custom default password' : 'the gym name';
      setNotice(
        `Reset portal password for "${member.fullName}" to ${targetLabel}. They must change it on next sign-in.`
      );
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to reset member portal password.');
    } finally {
      setResettingPasswordId('');
    }
  }

  async function handleSaveMember(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setNotice('');
    setSubmitting(true);

    try {
      if (sampleMode) {
        const nowIso = new Date().toISOString();
        if (panel?.type === 'create') {
          const chosenPlan = activePlans.find((p) => p.planId === form.planId);
          const startDate = form.startDate || nowIso.slice(0, 10);
          const created = {
            memberId: `sample-${Date.now()}`,
            fullName: form.fullName.trim(),
            phone: form.phone.trim(),
            email: form.email.trim() || null,
            gender: form.gender || null,
            dateOfBirth: form.dateOfBirth || null,
            address: form.address.trim() || null,
            emergencyContact: form.emergencyContact.trim() || null,
            notes: form.notes.trim() || null,
            status: 'ACTIVE',
            allowMultipleCheckins: canAdmin ? Boolean(form.allowMultipleCheckins) : false,
            currentPlanId: chosenPlan?.planId || null,
            currentPlanName: chosenPlan?.name || null,
            planPrice: chosenPlan?.price ?? null,
            currency: chosenPlan?.currency || null,
            membershipStartDate: chosenPlan ? startDate : null,
            membershipEndDate: chosenPlan
              ? computeSampleEndDate(startDate, chosenPlan.durationDays)
              : null,
            membershipStatus: chosenPlan ? 'ACTIVE' : 'NONE',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          setSampleMembersStore((prev) => [created, ...prev]);
          setNotice(`Added sample member "${created.fullName}".`);
          setPanel(null);
        } else if (panel?.type === 'edit') {
          const updated = {
            ...panel.member,
            fullName: form.fullName.trim(),
            phone: form.phone.trim(),
            email: form.email.trim() || null,
            gender: form.gender || null,
            dateOfBirth: form.dateOfBirth || null,
            address: form.address.trim() || null,
            emergencyContact: form.emergencyContact.trim() || null,
            notes: form.notes.trim() || null,
            status: form.status,
            allowMultipleCheckins: canAdmin
              ? Boolean(form.allowMultipleCheckins)
              : Boolean(panel.member.allowMultipleCheckins),
            updatedAt: nowIso,
          };
          setSampleMembersStore((prev) =>
            prev.map((m) => (m.memberId === updated.memberId ? updated : m))
          );
          setNotice(`Updated sample member "${updated.fullName}".`);
          setPanel({ type: 'view', member: updated, loadingDetail: false });
        }
        return;
      }

      if (panel?.type === 'create') {
        const created = await createMember(idToken, gymId, {
          ...form,
          allowMultipleCheckins: canAdmin ? Boolean(form.allowMultipleCheckins) : undefined,
        });
        setNotice(`Added member "${created.fullName}".`);
        setPanel(null);
        await fetchMembers({ append: false, activeFilters: filters });
      } else if (panel?.type === 'edit') {
        const updated = await updateMember(idToken, gymId, panel.member.memberId, {
          fullName: form.fullName,
          phone: form.phone,
          email: form.email,
          gender: form.gender,
          dateOfBirth: form.dateOfBirth,
          address: form.address,
          emergencyContact: form.emergencyContact,
          notes: form.notes,
          status: form.status,
          allowMultipleCheckins: canAdmin ? Boolean(form.allowMultipleCheckins) : undefined,
        });
        replaceMemberInState(updated);
        setNotice(`Updated member "${updated.fullName}".`);
        setPanel({
          type: 'view',
          member: updated,
          loadingDetail: false,
          loadingAttendance: true,
          attendance: null,
          attendanceError: '',
        });
        retryMemberAttendance(updated.memberId);
      }
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to save member.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssignPlanSubmit(event) {
    event.preventDefault();
    if (submitting || !panel?.member) return;
    setError('');
    setNotice('');
    setSubmitting(true);

    try {
      if (sampleMode) {
        const plan = activePlans.find((p) => p.planId === assignForm.planId);
        if (!plan) return;
        const startDate = assignForm.startDate || new Date().toISOString().slice(0, 10);
        const endDate = computeSampleEndDate(startDate, plan.durationDays);
        const updated = {
          ...panel.member,
          currentPlanId: plan.planId,
          currentPlanName: plan.name,
          planPrice: plan.price,
          currency: plan.currency,
          membershipStartDate: startDate,
          membershipEndDate: endDate,
          membershipStatus: 'ACTIVE',
          updatedAt: new Date().toISOString(),
        };
        setSampleMembersStore((prev) =>
          prev.map((m) => (m.memberId === updated.memberId ? updated : m))
        );
        setNotice(`Assigned "${plan.name}" (${startDate} to ${endDate}) to ${updated.fullName}.`);
        setPanel({ type: 'view', member: updated, loadingDetail: false });
        return;
      }

      const res = await assignMembershipPlan(idToken, gymId, panel.member.memberId, assignForm);
      const updated = res.member;
      const assignment = res.assignment;
      replaceMemberInState(updated);
      setNotice(
        `Assigned "${assignment.planName}" (${assignment.startDate} to ${assignment.endDate}) to ${updated.fullName}.`
      );
      setPanel({ type: 'view', member: updated, loadingDetail: false });
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to assign membership plan.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleArchive(member) {
    if (archivingId) return;
    setError('');
    setNotice('');
    setArchivingId(member.memberId);

    try {
      if (sampleMode) {
        setSampleMembersStore((prev) =>
          prev.map((m) => (m.memberId === member.memberId ? { ...m, status: 'ARCHIVED' } : m))
        );
        setConfirmArchiveId('');
        if (panel?.member?.memberId === member.memberId) setPanel(null);
        setNotice(`Archived sample member "${member.fullName}".`);
        return;
      }

      await archiveMember(idToken, gymId, member.memberId);
      setConfirmArchiveId('');
      const showingArchived = filters.includeArchived || filters.status === 'ARCHIVED';
      if (showingArchived) {
        const archived = { ...member, status: 'ARCHIVED' };
        replaceMemberInState(archived);
        if (panel?.member?.memberId === member.memberId) {
          setPanel({ type: 'view', member: archived, loadingDetail: false });
        }
      } else {
        setMembers((prev) => prev.filter((m) => m.memberId !== member.memberId));
        if (panel?.member?.memberId === member.memberId) {
          setPanel(null);
        }
      }
      setNotice(`Archived member "${member.fullName}".`);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to archive member.');
    } finally {
      setArchivingId('');
    }
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    setFilters((prev) => ({ ...prev, search: searchInput.trim() }));
  }

  function handleClearSearch() {
    setSearchInput('');
    setFilters((prev) => ({ ...prev, search: '' }));
  }

  const activePlanCount = members.filter((m) => m.membershipStatus === 'ACTIVE').length;
  const expiredOrNoneCount = members.filter((m) => m.membershipStatus !== 'ACTIVE').length;

  function renderMemberActions(member, alignClass = 'justify-end') {
    const isArchived = member.status === 'ARCHIVED';
    return (
      <div className={`flex flex-wrap items-center gap-1.5 ${alignClass}`}>
        <button
          type="button"
          onClick={() => openView(member)}
          className={secondaryBtnClass}
        >
          View
        </button>
        {(canWrite || sampleMode) && !isArchived && (
          <>
            <button
              type="button"
              onClick={() => openEdit(member)}
              className={secondaryBtnClass}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => openAssignPlan(member)}
              className={secondaryBtnClass}
            >
              {member.currentPlanId ? 'Renew plan' : 'Assign plan'}
            </button>
          </>
        )}
        {(canAdmin || sampleMode) &&
          !isArchived &&
          (confirmArchiveId === member.memberId ? (
            <>
              <button
                type="button"
                onClick={() => handleArchive(member)}
                disabled={archivingId === member.memberId}
                className="inline-flex shrink-0 items-center justify-center rounded-full border border-rose-400/35 bg-rose-500/15 px-3.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
              >
                {archivingId === member.memberId ? 'Archiving...' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmArchiveId('')}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmArchiveId(member.memberId)}
              className={secondaryBtnClass}
            >
              Archive
            </button>
          ))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#111116] p-4 sm:px-5 sm:py-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-white">Members &amp; Plans</h1>
          <p className="text-xs text-zinc-400">
            {activeGym?.gymName || 'Gym Workspace'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-white/12 bg-[#16161C] p-1">
            <button
              type="button"
              onClick={() => setSection('members')}
              className={`rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
                section === 'members'
                  ? 'bg-[#F25E18] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Members
            </button>
            <button
              type="button"
              onClick={() => setSection('plans')}
              className={`rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
                section === 'plans'
                  ? 'bg-[#F25E18] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Plans
            </button>
          </div>
        </div>
      </div>

      {/* Luminous Rim-Lit Summary Cards matching Dashboard & Website Design Pattern */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Visible Members', value: members.length, note: sampleMode ? 'Sample roster' : 'Loaded records', Icon: UsersIcon },
          { label: 'Active Memberships', value: activePlanCount, note: 'Valid plan assigned', Icon: UserCheckIcon },
          { label: 'Expired / No Plan', value: expiredOrNoneCount, note: 'Needs renewal or plan', Icon: WalletIcon },
          { label: 'Active Plans', value: activePlans.length, note: 'Available for assignment', Icon: LayersIcon },
        ].map(({ label, value, note, Icon }, idx) => (
          <GlowCard key={label} variantIdx={idx} innerClassName="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">{label}</p>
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

      {section === 'plans' ? (
        <PlansSection
          idToken={idToken}
          gymId={gymId}
          gymCurrency={gymCurrency}
          canManagePlans={canAdmin || sampleMode}
          sampleMode={sampleMode}
          onPlansChanged={loadActivePlans}
          onSessionExpired={onSessionExpired}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-white">
              Members ({members.length}
              {nextToken ? '+' : ''})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {canAdmin && !sampleMode && (
                <button
                  type="button"
                  onClick={openDefaultPasswordSettings}
                  className={secondaryBtnClass}
                >
                  Portal password
                </button>
              )}
              <button
                type="button"
                onClick={() => fetchMembers({ append: false, activeFilters: filters })}
                disabled={loading}
                className={secondaryBtnClass}
              >
                {loading ? 'Refreshing...' : 'Refresh'}
              </button>
              {(canWrite || sampleMode) && (
                <>
                  <button
                    type="button"
                    onClick={() => openCreate('import')}
                    className={secondaryBtnClass}
                  >
                    Import CSV / Excel
                  </button>
                  <button type="button" onClick={() => openCreate('single')} className={primaryBtnClass}>
                    Add member
                  </button>
                </>
              )}
            </div>
          </div>

          <Alert type="success">{notice}</Alert>
          <Alert type="error">{error}</Alert>

          {panel?.type === 'default-password' && canAdmin && !sampleMode && (
            <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Member Portal Default Password
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Used when members first sign in or after you reset their portal password.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPanel(null)}
                  className={secondaryBtnClass}
                >
                  Close
                </button>
              </div>

              {loadingDefaultPwd ? (
                <p className="text-xs text-zinc-400">Loading current portal password policy...</p>
              ) : (
                <form onSubmit={(e) => handleSaveDefaultPassword(e)} className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-[#16161C] p-3.5 text-xs text-zinc-300 space-y-1">
                    <p>
                      <span className="text-zinc-400">Active policy:</span>{' '}
                      <span className="font-medium text-white">
                        {defaultPwdSettings?.usingCustomDefault
                          ? 'Custom gym default password'
                          : `Gym name (${defaultPwdSettings?.gymName || activeGym?.gymName || 'default'})`}
                      </span>
                    </p>
                    {defaultPwdSettings?.updatedAt && (
                      <p className="text-zinc-500">
                        Last updated: {formatReadableDate(defaultPwdSettings.updatedAt)}
                      </p>
                    )}
                  </div>

                  <Field
                    id="default-member-password"
                    label="Set new custom default password"
                    hint="2–100 characters. Members must still choose their own password after first login."
                  >
                    <PasswordInput
                      id="default-member-password"
                      value={defaultPwdInput}
                      onChange={(e) => setDefaultPwdInput(e.target.value)}
                      placeholder="Enter custom default password"
                      minLength={2}
                      maxLength={100}
                    />
                  </Field>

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
            </section>
          )}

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

                <div className="flex flex-wrap items-center gap-2">
                  {(canWrite || sampleMode) && panel.member.status !== 'ARCHIVED' && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(panel.member)}
                        className={secondaryBtnClass}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openAssignPlan(panel.member)}
                        className={secondaryBtnClass}
                      >
                        {panel.member.currentPlanId ? 'Renew / Change plan' : 'Assign plan'}
                      </button>
                    </>
                  )}
                  {(canAdmin || sampleMode) && panel.member.status !== 'ARCHIVED' && (
                    <>
                      {canAdmin && !sampleMode && (
                        <button
                          type="button"
                          onClick={() => setConfirmResetId(panel.member.memberId)}
                          disabled={resettingPasswordId === panel.member.memberId}
                          className={secondaryBtnClass}
                        >
                          {resettingPasswordId === panel.member.memberId
                            ? 'Resetting...'
                            : 'Reset portal password'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleArchive(panel.member)}
                        disabled={archivingId === panel.member.memberId}
                        className={secondaryBtnClass}
                      >
                        {archivingId === panel.member.memberId ? 'Archiving...' : 'Archive'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-white break-words">
                    {panel.member.fullName}
                  </h3>
                  <StatusBadge value={panel.member.status} />
                  {panel.member.membershipStatus &&
                    panel.member.membershipStatus !== panel.member.status && (
                      <StatusBadge value={panel.member.membershipStatus} />
                    )}
                  {panel.member.allowMultipleCheckins && (
                    <span className="rounded-full border border-[#F25E18]/35 bg-[#F25E18]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#FFB380]">
                      Multi check-in
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  {panel.loadingDetail ? 'Refreshing details...' : panel.member.phone || 'Member profile'}
                </p>
              </div>

              {confirmResetId === panel.member.memberId && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F25E18]/35 bg-[#F25E18]/10 px-3.5 py-2.5 text-xs text-[#FFB380]">
                  <span>
                    Reset portal password for {panel.member.fullName} to the gym default password?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleResetMemberPassword(panel.member)}
                      disabled={resettingPasswordId === panel.member.memberId}
                      className="rounded-full bg-[#F25E18] px-3 py-1 text-xs font-medium text-white hover:bg-[#d95111] disabled:opacity-50"
                    >
                      {resettingPasswordId === panel.member.memberId ? 'Resetting...' : 'Confirm reset'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetId('')}
                      className={secondaryBtnClass}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-[#16161C] p-4 space-y-1 break-words">
                  <p className="font-medium text-white">Profile</p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Phone:</span> {panel.member.phone}
                  </p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Email:</span> {panel.member.email || '—'}
                  </p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Gender:</span> {panel.member.gender || '—'}
                  </p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Date of birth:</span>{' '}
                    {panel.member.dateOfBirth || '—'}
                  </p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Address:</span> {panel.member.address || '—'}
                  </p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Emergency contact:</span>{' '}
                    {panel.member.emergencyContact || '—'}
                  </p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Notes:</span> {panel.member.notes || '—'}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#16161C] p-4 space-y-1">
                  <p className="font-medium text-white">Membership</p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Current plan:</span>{' '}
                    {panel.member.currentPlanName || 'None'}
                  </p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Price:</span>{' '}
                    {panel.member.planPrice !== null && panel.member.planPrice !== undefined
                      ? formatMoney(panel.member.planPrice, panel.member.currency || gymCurrency)
                      : '—'}
                  </p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Start date:</span>{' '}
                    {panel.member.membershipStartDate || '—'}
                  </p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">End date:</span>{' '}
                    {panel.member.membershipEndDate || '—'}
                  </p>
                  <p className="text-zinc-200">
                    <span className="text-zinc-400">Multi check-in/day:</span>{' '}
                    {panel.member.allowMultipleCheckins ? 'Allowed' : 'Single daily scan'}
                  </p>
                  <p className="pt-2 text-xs text-zinc-500">
                    Added: {formatReadableDate(panel.member.createdAt)}
                  </p>
                </div>
              </div>

              {!sampleMode && (
                <div className="border-t border-white/10 pt-4">
                  <AttendanceHeatmap
                    compact
                    data={panel.attendance}
                    loading={panel.loadingAttendance}
                    error={panel.attendanceError}
                    onRetry={() => retryMemberAttendance(panel.member.memberId)}
                  />
                </div>
              )}
            </section>
          )}

          {panel?.type === 'create' && createMode === 'import' ? (
            <section className="rounded-2xl border border-white/12 bg-[#111116] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-sm font-semibold text-white">Add members</h3>
                  <div className="flex items-center gap-1 rounded-full border border-white/12 bg-[#16161C] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setCreateMode('single')}
                      className="rounded-full px-3 py-1 font-medium text-zinc-400 hover:text-white"
                    >
                      Single member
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
                entityLabel="members"
                singularLabel="member"
                fields={memberImportFields}
                sampleFileName="deadlift-members-template.csv"
                sampleHeaders={[
                  'Full Name',
                  'Phone',
                  'Email',
                  'Gender',
                  'Date of Birth',
                  'Address',
                  'Emergency Contact',
                  'Notes',
                  'Membership Plan',
                  'Start Date',
                ]}
                sampleRows={[
                  [
                    'Aarav Sharma',
                    '+91 98765 43210',
                    'aarav@example.com',
                    'MALE',
                    '1998-05-12',
                    'Indiranagar, Bengaluru',
                    'Priya Sharma 9876500000',
                    'Morning batch',
                    activePlans[0]?.name || '',
                    '2026-12-10',
                  ],
                ]}
                mapAndValidateRows={mapAndValidateMemberRows}
                onImportRecords={handleImportMembersBatch}
                onCancel={() => setPanel(null)}
                renderDefaults={() => (
                  <div className="rounded-xl border border-white/10 bg-[#16161C] p-3.5 space-y-3">
                    <p className="text-xs font-medium text-zinc-300">
                      Default values when a file column is blank or unmapped
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field id="import-member-plan" label="Default initial plan (optional)">
                        <select
                          id="import-member-plan"
                          value={importDefaults.planId}
                          onChange={(e) =>
                            setImportDefaults((p) => ({ ...p, planId: e.target.value }))
                          }
                          className={inputClass}
                        >
                          <option value="">No plan</option>
                          {activePlans.map((plan) => (
                            <option key={plan.planId} value={plan.planId}>
                              {formatPlanOption(plan, gymCurrency)}
                            </option>
                          ))}
                        </select>
                      </Field>

                      <Field id="import-member-start" label="Default plan start date">
                        <input
                          id="import-member-start"
                          type="date"
                          value={importDefaults.startDate}
                          onChange={(e) =>
                            setImportDefaults((p) => ({ ...p, startDate: e.target.value }))
                          }
                          className={inputClass}
                        />
                      </Field>
                    </div>
                    {canAdmin && (
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                        <input
                          type="checkbox"
                          checked={importDefaults.allowMultipleCheckins}
                          onChange={(e) =>
                            setImportDefaults((p) => ({
                              ...p,
                              allowMultipleCheckins: e.target.checked,
                            }))
                          }
                          className="h-4 w-4 rounded border-white/25 bg-[#16161C] accent-[#F25E18]"
                        />
                        Allow multiple check-ins per day by default
                      </label>
                    )}
                  </div>
                )}
              />
            </section>
          ) : (panel?.type === 'create' || panel?.type === 'edit') && (
            <form
              onSubmit={handleSaveMember}
              className="rounded-2xl border border-white/12 bg-[#111116] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-sm font-semibold text-white">
                    {panel.type === 'create'
                      ? 'Add member'
                      : `Edit ${panel.member.fullName}`}
                  </h3>
                  {panel.type === 'create' && (
                    <div className="flex items-center gap-1 rounded-full border border-white/12 bg-[#16161C] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setCreateMode('single')}
                        className="rounded-full bg-[#F25E18] px-3 py-1 font-medium text-white"
                      >
                        Single member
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
                <Field id="member-fullName" label="Full name *">
                  <input
                    id="member-fullName"
                    type="text"
                    minLength={2}
                    maxLength={120}
                    required
                    value={form.fullName}
                    onChange={updateField('fullName')}
                    placeholder="Aarav Sharma"
                    className={inputClass}
                  />
                </Field>

                <Field id="member-phone" label="Phone *">
                  <input
                    id="member-phone"
                    type="tel"
                    minLength={7}
                    maxLength={20}
                    required
                    value={form.phone}
                    onChange={updateField('phone')}
                    placeholder="+91 98765 43210"
                    className={inputClass}
                  />
                </Field>

                <Field id="member-email" label="Email">
                  <input
                    id="member-email"
                    type="email"
                    value={form.email}
                    onChange={updateField('email')}
                    placeholder="member@example.com"
                    className={inputClass}
                  />
                </Field>

                <Field id="member-gender" label="Gender">
                  <select
                    id="member-gender"
                    value={form.gender}
                    onChange={updateField('gender')}
                    className={inputClass}
                  >
                    <option value="">Not specified</option>
                    {GENDERS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field id="member-dob" label="Date of birth">
                  <input
                    id="member-dob"
                    type="date"
                    value={form.dateOfBirth}
                    onChange={updateField('dateOfBirth')}
                    className={inputClass}
                  />
                </Field>

                <Field id="member-emergency" label="Emergency contact">
                  <input
                    id="member-emergency"
                    type="text"
                    maxLength={120}
                    value={form.emergencyContact}
                    onChange={updateField('emergencyContact')}
                    placeholder="Name / phone"
                    className={inputClass}
                  />
                </Field>
              </div>

              <Field id="member-address" label="Address">
                <input
                  id="member-address"
                  type="text"
                  maxLength={250}
                  value={form.address}
                  onChange={updateField('address')}
                  placeholder="Street, city"
                  className={inputClass}
                />
              </Field>

              <Field id="member-notes" label="Notes">
                <input
                  id="member-notes"
                  type="text"
                  maxLength={500}
                  value={form.notes}
                  onChange={updateField('notes')}
                  placeholder="Optional member notes"
                  className={inputClass}
                />
              </Field>

              {panel.type === 'edit' && (
                <Field id="member-status" label="Member status">
                  <select
                    id="member-status"
                    value={form.status}
                    onChange={updateField('status')}
                    className={inputClass}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </Field>
              )}

              {canAdmin && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/10 bg-[#16161C] p-3 text-sm text-zinc-200">
                  <input
                    type="checkbox"
                    checked={form.allowMultipleCheckins}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, allowMultipleCheckins: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/25 bg-[#16161C] accent-[#F25E18]"
                  />
                  <span>
                    <span className="block font-medium text-white">Allow multiple check-ins per day</span>
                    <span className="block text-xs text-zinc-400">
                      Override the daily single check-in limit for this member.
                    </span>
                  </span>
                </label>
              )}

              {panel.type === 'create' && (
                <div className="grid grid-cols-1 gap-4 border-t border-white/10 pt-4 sm:grid-cols-2">
                  <Field
                    id="member-plan"
                    label="Initial membership plan (optional)"
                    hint={activePlans.length === 0 ? 'No active plans yet. Create one in Plans tab.' : undefined}
                  >
                    <select
                      id="member-plan"
                      value={form.planId}
                      onChange={updateField('planId')}
                      className={inputClass}
                    >
                      <option value="">No plan yet</option>
                      {activePlans.map((plan) => (
                        <option key={plan.planId} value={plan.planId}>
                          {formatPlanOption(plan, gymCurrency)}
                        </option>
                      ))}
                    </select>
                  </Field>

                  {form.planId && (
                    <Field
                      id="member-plan-start"
                      label="Plan start date"
                      hint="Leave empty to start today"
                    >
                      <input
                        id="member-plan-start"
                        type="date"
                        value={form.startDate}
                        onChange={updateField('startDate')}
                        className={inputClass}
                      />
                    </Field>
                  )}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => setPanel(null)} className={secondaryBtnClass}>
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className={primaryBtnClass}>
                  {submitting
                    ? 'Saving...'
                    : panel.type === 'create'
                      ? 'Create member'
                      : 'Save changes'}
                </button>
              </div>
            </form>
          )}

          {panel?.type === 'assign' && panel.member && (
            <form
              onSubmit={handleAssignPlanSubmit}
              className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-white">
                    Assign plan to {panel.member.fullName}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Current plan: {panel.member.currentPlanName || 'None'} (
                    {panel.member.membershipStatus})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPanel(null)}
                  className={secondaryBtnClass}
                >
                  Cancel
                </button>
              </div>

              {activePlans.length === 0 ? (
                <p className="text-sm text-zinc-400">
                  No active membership plans available. Create an active plan in the Plans tab first.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field id="assign-plan-id" label="Membership plan *">
                      <select
                        id="assign-plan-id"
                        required
                        value={assignForm.planId}
                        onChange={(e) =>
                          setAssignForm((prev) => ({ ...prev, planId: e.target.value }))
                        }
                        className={inputClass}
                      >
                        <option value="">Select a plan</option>
                        {activePlans.map((plan) => (
                          <option key={plan.planId} value={plan.planId}>
                            {formatPlanOption(plan, gymCurrency)}
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field
                      id="assign-start-date"
                      label="Start date"
                      hint="Leave empty to start today"
                    >
                      <input
                        id="assign-start-date"
                        type="date"
                        value={assignForm.startDate}
                        onChange={(e) =>
                          setAssignForm((prev) => ({ ...prev, startDate: e.target.value }))
                        }
                        className={inputClass}
                      />
                    </Field>
                  </div>

                  <Field id="assign-notes" label="Assignment notes">
                    <input
                      id="assign-notes"
                      type="text"
                      maxLength={500}
                      value={assignForm.notes}
                      onChange={(e) =>
                        setAssignForm((prev) => ({ ...prev, notes: e.target.value }))
                      }
                      placeholder="e.g. Paid at front desk"
                      className={inputClass}
                    />
                  </Field>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPanel(null)}
                      className={secondaryBtnClass}
                    >
                      Cancel
                    </button>
                    <button type="submit" disabled={submitting} className={primaryBtnClass}>
                      {submitting ? 'Assigning...' : 'Assign plan'}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          <div className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-3">
            <form
              onSubmit={handleSearchSubmit}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end"
            >
              <div className="sm:col-span-2 lg:col-span-5">
                <label htmlFor="members-search" className="block text-xs font-medium text-zinc-400">
                  Search
                </label>
                <div className="mt-1 flex flex-wrap gap-2 sm:flex-nowrap">
                  <input
                    id="members-search"
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Name, phone, or email"
                    className="block min-w-0 flex-1 rounded-lg border border-white/15 bg-[#16161C] px-3 py-2 text-base text-white placeholder:text-zinc-500 focus:border-[#F25E18] focus:outline-none sm:py-1.5 sm:text-sm"
                  />
                  <button type="submit" className={secondaryBtnClass}>
                    Search
                  </button>
                  {filters.search && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      className={secondaryBtnClass}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-5 lg:grid-cols-3">
                <div>
                  <label htmlFor="filter-status" className="block text-xs font-medium text-zinc-400">
                    Member status
                  </label>
                  <select
                    id="filter-status"
                    value={filters.status}
                    onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}
                    className={compactInputClass}
                  >
                    <option value="">Default</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="filter-membership"
                    className="block text-xs font-medium text-zinc-400"
                  >
                    Membership
                  </label>
                  <select
                    id="filter-membership"
                    value={filters.membershipStatus}
                    onChange={(e) =>
                      setFilters((p) => ({ ...p, membershipStatus: e.target.value }))
                    }
                    className={compactInputClass}
                  >
                    <option value="">All</option>
                    {MEMBERSHIP_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2 lg:col-span-1">
                  <label htmlFor="filter-limit" className="block text-xs font-medium text-zinc-400">
                    Per page
                  </label>
                  <select
                    id="filter-limit"
                    value={filters.limit}
                    onChange={(e) =>
                      setFilters((p) => ({ ...p, limit: Number(e.target.value) }))
                    }
                    className={compactInputClass}
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-1.5 py-1.5 text-xs text-zinc-300 lg:col-span-2">
                <input
                  type="checkbox"
                  checked={filters.status === 'ARCHIVED' ? true : filters.includeArchived}
                  disabled={Boolean(filters.status)}
                  onChange={(e) =>
                    setFilters((p) => ({ ...p, includeArchived: e.target.checked }))
                  }
                  className="rounded border-white/20 bg-[#16161C] accent-[#F25E18]"
                />
                Include archived
              </label>
            </form>
          </div>

          <div className="overflow-hidden rounded-2xl border border-white/12 bg-[#111116]">
            {loading && members.length === 0 ? (
              <p className="p-6 text-sm text-zinc-400">Loading members...</p>
            ) : members.length === 0 ? (
              <p className="p-6 text-sm text-zinc-400">No members found.</p>
            ) : (
              <>
                <div className="divide-y divide-white/10 md:hidden">
                  {members.map((member) => (
                    <div key={member.memberId} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-white break-words">{member.fullName}</p>
                          <p className="mt-0.5 break-all text-xs text-zinc-400">
                            {member.phone}
                            {member.email ? ` · ${member.email}` : ''}
                          </p>
                        </div>
                        <StatusBadge value={member.status} />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {member.membershipStatus && member.membershipStatus !== 'ACTIVE' && (
                          <StatusBadge value={member.membershipStatus} />
                        )}
                        {member.currentPlanName ? (
                          <span className="font-medium text-zinc-200">{member.currentPlanName}</span>
                        ) : member.membershipStatus === 'ACTIVE' ? (
                          <span className="font-medium text-zinc-200">Active plan</span>
                        ) : null}
                        {member.membershipEndDate && (
                          <span className="text-zinc-500">
                            {member.membershipStartDate} → {member.membershipEndDate}
                          </span>
                        )}
                      </div>

                      {renderMemberActions(member, 'justify-start')}
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="min-w-full divide-y divide-white/10 text-sm">
                    <thead className="bg-[#16161C] text-left text-xs font-medium text-zinc-400">
                      <tr>
                        <th className="px-4 py-3">Member</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Membership</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {members.map((member) => (
                        <tr key={member.memberId} className="hover:bg-white/[0.03]">
                          <td className="px-4 py-3">
                            <p className="font-medium text-white">{member.fullName}</p>
                            <p className="text-xs text-zinc-400">
                              {member.phone}
                              {member.email ? ` · ${member.email}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusBadge value={member.status} />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              {member.membershipStatus && member.membershipStatus !== 'ACTIVE' && (
                                <StatusBadge value={member.membershipStatus} />
                              )}
                              {member.currentPlanName ? (
                                <span className="text-xs font-medium text-zinc-200">
                                  {member.currentPlanName}
                                </span>
                              ) : member.membershipStatus === 'ACTIVE' ? (
                                <span className="text-xs font-medium text-zinc-200">Active plan</span>
                              ) : null}
                            </div>
                            {member.membershipEndDate && (
                              <p className="mt-0.5 text-xs text-zinc-500">
                                {member.membershipStartDate} → {member.membershipEndDate}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {renderMemberActions(member, 'justify-end')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {nextToken && (
              <div className="border-t border-white/10 bg-[#16161C] px-4 py-3 text-center">
                <button
                  type="button"
                  onClick={() =>
                    fetchMembers({ append: true, cursor: nextToken, activeFilters: filters })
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
      )}
    </div>
  );
}
