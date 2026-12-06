import { useEffect, useRef, useState } from 'react';
import {
  convertLead,
  CREATE_LEAD_STATUSES,
  createLead,
  deleteLead,
  getLead,
  LEAD_SOURCES,
  LEAD_STATUSES,
  listLeads,
  UPDATE_LEAD_STATUSES,
  updateLead,
} from '../api/crm.js';
import { GENDERS, listMembers, listPlans } from '../api/members.js';
import { listStaff } from '../api/staff.js';
import { CheckCircleIcon, TrendingUpIcon, UsersIcon, ZapIcon } from '../components/Icons.jsx';
import { formatMoney } from '../components/PlansSection.jsx';
import {
  Alert,
  Field,
  GlowCard,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  StatusBadge,
} from '../components/ui.jsx';

const WRITE_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', 'STAFF']);
const ADMIN_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER']);

const EMPTY_LEAD_FORM = {
  fullName: '',
  phone: '',
  email: '',
  source: 'WALK_IN',
  status: 'NEW',
  interestedPlanId: '',
  assignedStaffId: '',
  referredByMemberId: '',
  followUpDate: '',
  notes: '',
};

const EMPTY_CONVERT_FORM = {
  planId: '',
  startDate: '',
  gender: '',
  dateOfBirth: '',
  address: '',
  emergencyContact: '',
  notes: '',
  allowMultipleCheckins: false,
};

export default function LeadsPage({ idToken, activeGym, onSessionExpired }) {
  const gymId = activeGym?.gymId;
  const role = activeGym?.role;
  const canWrite = WRITE_ROLES.has(role);
  const canAdmin = ADMIN_ROLES.has(role);

  const [leads, setLeads] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    byStatus: { NEW: 0, CONTACTED: 0, TRIAL: 0, CONVERTED: 0, LOST: 0 },
  });
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [plans, setPlans] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [membersList, setMembersList] = useState([]);

  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    status: '',
    source: '',
    assignedStaffId: '',
    followUpBefore: '',
    limit: 25,
  });

  const [panel, setPanel] = useState(null);
  const [form, setForm] = useState(EMPTY_LEAD_FORM);
  const [convertForm, setConvertForm] = useState(EMPTY_CONVERT_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const seqRef = useRef(0);

  async function loadReferenceData() {
    if (!gymId) return;
    try {
      const [plansRes, staffRes, membersRes] = await Promise.all([
        listPlans(idToken, gymId, { includeInactive: false }).catch(() => ({ plans: [] })),
        listStaff(idToken, gymId, { status: 'ACTIVE', limit: 100 }).catch(() => ({ staff: [] })),
        listMembers(idToken, gymId, { status: 'ACTIVE', limit: 100 }).catch(() => ({ members: [] })),
      ]);
      setPlans(plansRes?.plans || []);
      setStaffList(staffRes?.staff || []);
      setMembersList(membersRes?.members || []);
    } catch (err) {
      if (err?.status === 401) onSessionExpired();
    }
  }

  async function fetchLeads({ append = false, cursor = null, activeFilters = filters } = {}) {
    if (!gymId) return;
    const seq = ++seqRef.current;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError('');
    try {
      const data = await listLeads(idToken, gymId, {
        ...activeFilters,
        cursor: cursor || undefined,
      });
      if (seq !== seqRef.current) return;
      const incoming = data?.leads || [];
      setLeads((prev) => (append ? [...prev, ...incoming] : incoming));
      setNextCursor(data?.nextCursor || null);
      if (data?.pipelineSummary) {
        setSummary(data.pipelineSummary);
      }
    } catch (err) {
      if (seq !== seqRef.current) return;
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to load leads.');
    } finally {
      if (seq === seqRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }

  useEffect(() => {
    if (!gymId) return;
    loadReferenceData();
  }, [gymId]);

  useEffect(() => {
    if (!gymId) return;
    fetchLeads({ append: false, activeFilters: filters });
  }, [gymId, filters]);

  if (!gymId) {
    return (
      <div className="rounded-2xl border border-white/12 bg-[#111116] p-6">
        <Alert type="error">No active gym selected. Select or create a gym in Gym &amp; Account.</Alert>
      </div>
    );
  }

  const planMap = new Map(plans.map((p) => [p.planId, p]));
  const staffMap = new Map(staffList.map((s) => [s.staffId, s]));

  function openCreate() {
    setError('');
    setNotice('');
    setConfirmDeleteId('');
    setForm(EMPTY_LEAD_FORM);
    setPanel({ type: 'create' });
  }

  function openEdit(lead) {
    setError('');
    setNotice('');
    setConfirmDeleteId('');
    setForm({
      fullName: lead.fullName || '',
      phone: lead.phone || '',
      email: lead.email || '',
      source: lead.source || 'WALK_IN',
      status: lead.status || 'NEW',
      interestedPlanId: lead.interestedPlanId || '',
      assignedStaffId: lead.assignedStaffId || '',
      referredByMemberId: lead.referredByMemberId || '',
      followUpDate: lead.followUpDate || '',
      notes: lead.notes || '',
    });
    setPanel({ type: 'edit', lead });
  }

  async function openView(lead) {
    setError('');
    setNotice('');
    setConfirmDeleteId('');
    setPanel({ type: 'view', lead });
    try {
      const fresh = await getLead(idToken, gymId, lead.leadId);
      if (fresh) {
        setLeads((prev) => prev.map((l) => (l.leadId === fresh.leadId ? fresh : l)));
        setPanel((prev) =>
          prev?.type === 'view' && prev.lead?.leadId === fresh.leadId
            ? { type: 'view', lead: fresh }
            : prev
        );
      }
    } catch (err) {
      if (err?.status === 401) onSessionExpired();
    }
  }

  function openConvert(lead) {
    setError('');
    setNotice('');
    setConfirmDeleteId('');
    const preselectPlan =
      lead.interestedPlanId && planMap.has(lead.interestedPlanId) ? lead.interestedPlanId : '';
    setConvertForm({
      ...EMPTY_CONVERT_FORM,
      planId: preselectPlan,
      notes: lead.notes || '',
    });
    setPanel({ type: 'convert', lead });
  }

  async function handleSaveLead(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      if (panel?.type === 'create') {
        const created = await createLead(idToken, gymId, form);
        setNotice(`Added lead "${created.fullName}".`);
        setPanel(null);
      } else if (panel?.type === 'edit') {
        const payload = {
          fullName: form.fullName,
          phone: form.phone,
          email: form.email,
          source: form.source,
          interestedPlanId: form.interestedPlanId,
          assignedStaffId: form.assignedStaffId,
          followUpDate: form.followUpDate,
          notes: form.notes,
        };
        if (panel.lead.status !== 'CONVERTED') {
          payload.status = form.status;
        }
        const updated = await updateLead(idToken, gymId, panel.lead.leadId, payload);
        setNotice(`Updated lead "${updated.fullName}".`);
        setPanel(null);
      }
      await fetchLeads({ append: false, activeFilters: filters });
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to save lead.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConvertLead(event) {
    event.preventDefault();
    if (submitting || !panel?.lead) return;
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const payload = {
        ...convertForm,
        ...(canAdmin ? { allowMultipleCheckins: convertForm.allowMultipleCheckins } : { allowMultipleCheckins: undefined }),
      };
      const res = await convertLead(idToken, gymId, panel.lead.leadId, payload);
      setNotice(
        `Converted "${res.lead.fullName}" to member (${res.member.memberId})${
          res.member.currentPlanName ? ` on ${res.member.currentPlanName}` : ''
        }.`
      );
      setPanel(null);
      await fetchLeads({ append: false, activeFilters: filters });
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to convert lead.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteLead(lead) {
    if (deletingId) return;
    setError('');
    setNotice('');
    setDeletingId(lead.leadId);
    try {
      await deleteLead(idToken, gymId, lead.leadId);
      setConfirmDeleteId('');
      if (panel?.lead?.leadId === lead.leadId) setPanel(null);
      setNotice(`Deleted lead "${lead.fullName}".`);
      await fetchLeads({ append: false, activeFilters: filters });
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to delete lead.');
    } finally {
      setDeletingId('');
    }
  }

  function renderLeadActions(lead, align = 'justify-end') {
    const isConverted = lead.status === 'CONVERTED';
    return (
      <div className={`flex flex-wrap items-center gap-1.5 ${align}`}>
        <button type="button" onClick={() => openView(lead)} className={secondaryBtnClass}>
          View
        </button>
        {canWrite && (
          <button type="button" onClick={() => openEdit(lead)} className={secondaryBtnClass}>
            Edit
          </button>
        )}
        {canWrite && !isConverted && (
          <button type="button" onClick={() => openConvert(lead)} className={primaryBtnClass}>
            Convert
          </button>
        )}
        {canAdmin &&
          !isConverted &&
          (confirmDeleteId === lead.leadId ? (
            <>
              <button
                type="button"
                onClick={() => handleDeleteLead(lead)}
                disabled={deletingId === lead.leadId}
                className="inline-flex shrink-0 items-center justify-center rounded-full border border-red-500/40 bg-red-500/15 px-3 py-1 text-xs font-medium text-red-200 hover:bg-red-500/25 disabled:opacity-50"
              >
                {deletingId === lead.leadId ? 'Deleting...' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId('')}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteId(lead.leadId)}
              className="inline-flex shrink-0 items-center justify-center rounded-full border border-red-500/30 px-3 py-1 text-xs font-medium text-red-300 hover:bg-red-500/10"
            >
              Delete
            </button>
          ))}
      </div>
    );
  }

  const byStatus = summary?.byStatus || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#111116] p-4 sm:px-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Leads &amp; CRM Pipeline</h1>
          <p className="text-xs text-zinc-400">
            {activeGym?.gymName || 'Gym Workspace'} · Track walk-ins, trials, and member conversions
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchLeads({ append: false, activeFilters: filters })}
            disabled={loading}
            className={secondaryBtnClass}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          {canWrite && (
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              Add lead
            </button>
          )}
        </div>
      </div>

      {/* Pipeline Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Total Leads', value: summary.total ?? 0, note: 'All inquiries', Icon: UsersIcon },
          {
            label: 'New / Contacted',
            value: (byStatus.NEW || 0) + (byStatus.CONTACTED || 0),
            note: `${byStatus.NEW || 0} new · ${byStatus.CONTACTED || 0} contacted`,
            Icon: ZapIcon,
          },
          { label: 'In Trial', value: byStatus.TRIAL || 0, note: 'Active gym trials', Icon: TrendingUpIcon },
          {
            label: 'Converted',
            value: byStatus.CONVERTED || 0,
            note: `${byStatus.LOST || 0} lost`,
            Icon: CheckCircleIcon,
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

      {panel?.type === 'view' && panel.lead && (
        <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-white">{panel.lead.fullName}</h2>
                <StatusBadge value={panel.lead.status} />
                <StatusBadge value={panel.lead.source} />
              </div>
              <p className="mt-1 text-xs text-zinc-400">ID: {panel.lead.leadId}</p>
            </div>
            <button
              type="button"
              onClick={() => setPanel(null)}
              className="text-xs text-zinc-400 hover:text-white"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-[#16161C] p-4 space-y-1 break-words">
              <p className="text-zinc-200">
                <span className="text-zinc-400">Phone:</span> {panel.lead.phone}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Email:</span> {panel.lead.email || '—'}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Follow-up:</span> {panel.lead.followUpDate || '—'}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Notes:</span> {panel.lead.notes || '—'}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#16161C] p-4 space-y-1">
              <p className="text-zinc-200">
                <span className="text-zinc-400">Interested plan:</span>{' '}
                {planMap.get(panel.lead.interestedPlanId)?.name || panel.lead.interestedPlanId || '—'}
              </p>
              <p className="text-zinc-200">
                <span className="text-zinc-400">Assigned staff:</span>{' '}
                {staffMap.get(panel.lead.assignedStaffId)?.fullName || panel.lead.assignedStaffId || '—'}
              </p>
              {panel.lead.convertedMemberId && (
                <p className="text-emerald-300">
                  Converted member ID: {panel.lead.convertedMemberId}
                </p>
              )}
            </div>
          </div>
          {renderLeadActions(panel.lead, 'justify-start')}
        </section>
      )}

      {(panel?.type === 'create' || panel?.type === 'edit') && (
        <form
          onSubmit={handleSaveLead}
          className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              {panel.type === 'create' ? 'Create lead' : `Edit ${panel.lead.fullName}`}
            </h2>
            <button
              type="button"
              onClick={() => setPanel(null)}
              className="text-xs text-zinc-400 hover:text-white"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="lead-name" label="Full name *">
              <input
                id="lead-name"
                type="text"
                minLength={2}
                maxLength={120}
                required
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                placeholder="Riya Kapoor"
                className={inputClass}
              />
            </Field>
            <Field id="lead-phone" label="Phone *">
              <input
                id="lead-phone"
                type="tel"
                minLength={7}
                maxLength={20}
                required
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+91 98111 22334"
                className={inputClass}
              />
            </Field>
            <Field id="lead-email" label="Email">
              <input
                id="lead-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="riya@example.com"
                className={inputClass}
              />
            </Field>
            <Field id="lead-source" label="Source">
              <select
                id="lead-source"
                value={form.source}
                onChange={(e) => setForm((p) => ({ ...p, source: e.target.value }))}
                className={inputClass}
              >
                {LEAD_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>

            {(panel.type === 'create' || panel.lead.status !== 'CONVERTED') && (
              <Field id="lead-status" label="Status">
                <select
                  id="lead-status"
                  value={form.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                  className={inputClass}
                >
                  {(panel.type === 'create' ? CREATE_LEAD_STATUSES : UPDATE_LEAD_STATUSES).map(
                    (s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    )
                  )}
                </select>
              </Field>
            )}

            <Field id="lead-followup" label="Follow-up date">
              <input
                id="lead-followup"
                type="date"
                value={form.followUpDate}
                onChange={(e) => setForm((p) => ({ ...p, followUpDate: e.target.value }))}
                className={inputClass}
              />
            </Field>

            <Field id="lead-plan" label="Interested plan">
              <select
                id="lead-plan"
                value={form.interestedPlanId}
                onChange={(e) => setForm((p) => ({ ...p, interestedPlanId: e.target.value }))}
                className={inputClass}
              >
                <option value="">None selected</option>
                {plans.map((p) => (
                  <option key={p.planId} value={p.planId}>
                    {p.name} ({formatMoney(p.price, p.currency)})
                  </option>
                ))}
              </select>
            </Field>

            <Field id="lead-staff" label="Assigned staff">
              <select
                id="lead-staff"
                value={form.assignedStaffId}
                onChange={(e) => setForm((p) => ({ ...p, assignedStaffId: e.target.value }))}
                className={inputClass}
              >
                <option value="">Unassigned</option>
                {staffList.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    {s.fullName} ({s.role})
                  </option>
                ))}
              </select>
            </Field>

            {panel.type === 'create' && (
              <Field id="lead-referrer" label="Referred by member (optional)">
                <select
                  id="lead-referrer"
                  value={form.referredByMemberId}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, referredByMemberId: e.target.value }))
                  }
                  className={inputClass}
                >
                  <option value="">None</option>
                  {membersList.map((m) => (
                    <option key={m.memberId} value={m.memberId}>
                      {m.fullName} ({m.phone})
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>

          <Field id="lead-notes" label="Notes">
            <input
              id="lead-notes"
              type="text"
              maxLength={500}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Interested in morning personal training batch"
              className={inputClass}
            />
          </Field>

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setPanel(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className={primaryBtnClass}>
              {submitting ? 'Saving...' : panel.type === 'create' ? 'Create lead' : 'Save changes'}
            </button>
          </div>
        </form>
      )}

      {panel?.type === 'convert' && panel.lead && (
        <form
          onSubmit={handleConvertLead}
          className="rounded-2xl border border-[#F25E18]/35 bg-[#111116] p-4 space-y-4 sm:p-5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Convert {panel.lead.fullName} to Member
              </h2>
              <p className="text-xs text-zinc-400">
                Phone: {panel.lead.phone} · Creates active member profile atomically
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPanel(null)}
              className="text-xs text-zinc-400 hover:text-white"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="conv-plan" label="Membership plan (optional)">
              <select
                id="conv-plan"
                value={convertForm.planId}
                onChange={(e) => setConvertForm((p) => ({ ...p, planId: e.target.value }))}
                className={inputClass}
              >
                <option value="">No initial plan</option>
                {plans.map((p) => (
                  <option key={p.planId} value={p.planId}>
                    {p.name} ({formatMoney(p.price, p.currency)} / {p.durationDays}d)
                  </option>
                ))}
              </select>
            </Field>

            {convertForm.planId && (
              <Field id="conv-start" label="Plan start date" hint="Defaults to today">
                <input
                  id="conv-start"
                  type="date"
                  value={convertForm.startDate}
                  onChange={(e) => setConvertForm((p) => ({ ...p, startDate: e.target.value }))}
                  className={inputClass}
                />
              </Field>
            )}

            <Field id="conv-gender" label="Gender">
              <select
                id="conv-gender"
                value={convertForm.gender}
                onChange={(e) => setConvertForm((p) => ({ ...p, gender: e.target.value }))}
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

            <Field id="conv-dob" label="Date of birth">
              <input
                id="conv-dob"
                type="date"
                value={convertForm.dateOfBirth}
                onChange={(e) => setConvertForm((p) => ({ ...p, dateOfBirth: e.target.value }))}
                className={inputClass}
              />
            </Field>

            <Field id="conv-address" label="Address">
              <input
                id="conv-address"
                type="text"
                maxLength={250}
                value={convertForm.address}
                onChange={(e) => setConvertForm((p) => ({ ...p, address: e.target.value }))}
                className={inputClass}
              />
            </Field>

            <Field id="conv-ec" label="Emergency contact">
              <input
                id="conv-ec"
                type="text"
                maxLength={120}
                value={convertForm.emergencyContact}
                onChange={(e) =>
                  setConvertForm((p) => ({ ...p, emergencyContact: e.target.value }))
                }
                className={inputClass}
              />
            </Field>
          </div>

          <Field id="conv-notes" label="Member notes">
            <input
              id="conv-notes"
              type="text"
              maxLength={500}
              value={convertForm.notes}
              onChange={(e) => setConvertForm((p) => ({ ...p, notes: e.target.value }))}
              className={inputClass}
            />
          </Field>

          {canAdmin && (
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={convertForm.allowMultipleCheckins}
                onChange={(e) =>
                  setConvertForm((p) => ({ ...p, allowMultipleCheckins: e.target.checked }))
                }
                className="rounded border-white/20 bg-[#16161C] accent-[#F25E18]"
              />
              Allow multiple daily QR/manual check-ins
            </label>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setPanel(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className={primaryBtnClass}>
              {submitting ? 'Converting...' : 'Convert to member'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Controls */}
      <div className="rounded-2xl border border-white/12 bg-[#111116] p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFilters((p) => ({ ...p, search: searchInput.trim() }));
          }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end"
        >
          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="leads-search" className="block text-xs font-medium text-zinc-400">
              Search
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="leads-search"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Name, phone, or notes"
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

          <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-8 lg:grid-cols-4">
            <div>
              <label htmlFor="lead-filter-status" className="block text-xs font-medium text-zinc-400">
                Status
              </label>
              <select
                id="lead-filter-status"
                value={filters.status}
                onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}
                className={inputClass}
              >
                <option value="">All</option>
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="lead-filter-source" className="block text-xs font-medium text-zinc-400">
                Source
              </label>
              <select
                id="lead-filter-source"
                value={filters.source}
                onChange={(e) => setFilters((p) => ({ ...p, source: e.target.value }))}
                className={inputClass}
              >
                <option value="">All</option>
                {LEAD_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="lead-filter-staff" className="block text-xs font-medium text-zinc-400">
                Assigned staff
              </label>
              <select
                id="lead-filter-staff"
                value={filters.assignedStaffId}
                onChange={(e) => setFilters((p) => ({ ...p, assignedStaffId: e.target.value }))}
                className={inputClass}
              >
                <option value="">All</option>
                {staffList.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="lead-filter-fup" className="block text-xs font-medium text-zinc-400">
                Follow-up before
              </label>
              <input
                id="lead-filter-fup"
                type="date"
                value={filters.followUpBefore}
                onChange={(e) => setFilters((p) => ({ ...p, followUpBefore: e.target.value }))}
                className={inputClass}
              />
            </div>
          </div>
        </form>
      </div>

      {/* Leads List */}
      <div className="overflow-hidden rounded-2xl border border-white/12 bg-[#111116]">
        {loading && leads.length === 0 ? (
          <p className="p-6 text-sm text-zinc-400">Loading leads...</p>
        ) : leads.length === 0 ? (
          <p className="p-6 text-sm text-zinc-400">No leads found matching current filters.</p>
        ) : (
          <>
            <div className="divide-y divide-white/10 md:hidden">
              {leads.map((lead) => (
                <div key={lead.leadId} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-white">{lead.fullName}</p>
                      <p className="text-xs text-zinc-400">
                        {lead.phone} · {lead.source}
                      </p>
                    </div>
                    <StatusBadge value={lead.status} />
                  </div>
                  {(lead.followUpDate || lead.interestedPlanId) && (
                    <p className="text-xs text-zinc-400">
                      {lead.followUpDate ? `Follow-up: ${lead.followUpDate}` : ''}
                      {lead.followUpDate && lead.interestedPlanId ? ' · ' : ''}
                      {lead.interestedPlanId
                        ? `Plan: ${planMap.get(lead.interestedPlanId)?.name || lead.interestedPlanId}`
                        : ''}
                    </p>
                  )}
                  {renderLeadActions(lead, 'justify-start')}
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-white/10 text-sm">
                <thead className="bg-[#16161C] text-left text-xs font-medium text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Lead</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Source &amp; Plan</th>
                    <th className="px-4 py-3">Follow-Up</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {leads.map((lead) => (
                    <tr key={lead.leadId} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-white">{lead.fullName}</p>
                        <p className="text-xs text-zinc-400">
                          {lead.phone}
                          {lead.email ? ` · ${lead.email}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={lead.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-300">
                        <p>{lead.source}</p>
                        {lead.interestedPlanId && (
                          <p className="text-zinc-400">
                            {planMap.get(lead.interestedPlanId)?.name || lead.interestedPlanId}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-300">
                        {lead.followUpDate || '—'}
                        {lead.assignedStaffId && (
                          <p className="text-zinc-500">
                            {staffMap.get(lead.assignedStaffId)?.fullName || lead.assignedStaffId}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {renderLeadActions(lead, 'justify-end')}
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
              onClick={() => fetchLeads({ append: true, cursor: nextCursor, activeFilters: filters })}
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
