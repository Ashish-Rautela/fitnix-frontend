import { useEffect, useState } from 'react';
import { createPlan, deactivatePlan, listPlans, updatePlan } from '../api/members.js';
import { SAMPLE_PLANS } from '../data/sampleGymData.js';
import {
  Alert,
  Field,
  GlowCard,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  StatusBadge,
} from './ui.jsx';

function makeEmptyPlanForm(currency = 'INR') {
  return {
    name: '',
    durationDays: '30',
    price: '',
    currency: currency || 'INR',
    description: '',
    features: '',
    status: 'ACTIVE',
  };
}

export function formatMoney(amount, currency = 'INR') {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—';
  const code = currency || 'INR';
  const locale = code === 'INR' ? 'en-IN' : undefined;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: code }).format(
      Number(amount)
    );
  } catch {
    return `${code} ${amount}`;
  }
}

export default function PlansSection({
  idToken,
  gymId,
  gymCurrency = 'INR',
  canManagePlans,
  sampleMode = false,
  onPlansChanged,
  onSessionExpired,
}) {
  const [plans, setPlans] = useState([]);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [panel, setPanel] = useState(null);
  const [form, setForm] = useState(() => makeEmptyPlanForm(gymCurrency));
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState('');
  const [busyPlanId, setBusyPlanId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadPlans(nextIncludeInactive = includeInactive) {
    if (sampleMode) {
      setError('');
      setLoading(false);
      setPlans(
        nextIncludeInactive
          ? SAMPLE_PLANS
          : SAMPLE_PLANS.filter((p) => p.status === 'ACTIVE')
      );
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await listPlans(idToken, gymId, { includeInactive: nextIncludeInactive });
      setPlans(data?.plans || []);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to load membership plans.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPlans(includeInactive);
  }, [gymId, includeInactive, sampleMode]);

  function openCreate() {
    setError('');
    setNotice('');
    setConfirmDeactivateId('');
    setForm(makeEmptyPlanForm(gymCurrency));
    setPanel({ type: 'create' });
  }

  function openEdit(plan) {
    setError('');
    setNotice('');
    setConfirmDeactivateId('');
    setForm({
      name: plan.name || '',
      durationDays: String(plan.durationDays ?? ''),
      price: String(plan.price ?? ''),
      currency: plan.currency || gymCurrency || 'INR',
      description: plan.description || '',
      features: Array.isArray(plan.features) ? plan.features.join('\n') : '',
      status: plan.status || 'ACTIVE',
    });
    setPanel({ type: 'edit', plan });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setNotice('');
    setSubmitting(true);

    try {
      if (sampleMode) {
        const nextFeatures = String(form.features || '')
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (panel?.type === 'create') {
          const created = {
            planId: `sample-plan-${Date.now()}`,
            name: form.name.trim(),
            durationDays: Number(form.durationDays),
            price: Number(form.price),
            currency: form.currency.trim().toUpperCase() || 'INR',
            description: form.description.trim() || null,
            features: nextFeatures,
            status: 'ACTIVE',
          };
          setPlans((prev) => [created, ...prev]);
          setNotice(`Added sample plan "${created.name}".`);
        } else if (panel?.type === 'edit') {
          const updated = {
            ...panel.plan,
            name: form.name.trim(),
            durationDays: Number(form.durationDays),
            price: Number(form.price),
            currency: form.currency.trim().toUpperCase() || 'INR',
            description: form.description.trim() || null,
            features: nextFeatures,
            status: form.status,
          };
          setPlans((prev) => prev.map((p) => (p.planId === updated.planId ? updated : p)));
          setNotice(`Updated sample plan "${updated.name}".`);
        }
        setPanel(null);
        return;
      }

      if (panel?.type === 'create') {
        const created = await createPlan(idToken, gymId, form);
        setNotice(`Created plan "${created.name}".`);
      } else if (panel?.type === 'edit') {
        const updated = await updatePlan(idToken, gymId, panel.plan.planId, form);
        setNotice(`Updated plan "${updated.name}".`);
      }
      setPanel(null);
      await loadPlans(includeInactive);
      onPlansChanged();
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to save membership plan.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeactivate(plan) {
    if (busyPlanId) return;
    setError('');
    setNotice('');
    setBusyPlanId(plan.planId);
    try {
      if (sampleMode) {
        setPlans((prev) =>
          includeInactive
            ? prev.map((p) => (p.planId === plan.planId ? { ...p, status: 'INACTIVE' } : p))
            : prev.filter((p) => p.planId !== plan.planId)
        );
        setConfirmDeactivateId('');
        setNotice(`Deactivated sample plan "${plan.name}".`);
        return;
      }

      await deactivatePlan(idToken, gymId, plan.planId);
      setConfirmDeactivateId('');
      if (panel?.plan?.planId === plan.planId) setPanel(null);
      setNotice(`Deactivated plan "${plan.name}".`);
      await loadPlans(includeInactive);
      onPlansChanged();
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to deactivate plan.');
    } finally {
      setBusyPlanId('');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="text-base font-semibold text-white">
            Membership plans ({plans.length})
          </h2>
          <label className="flex items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="rounded border-white/20 bg-[#16161C] accent-[#F25E18]"
            />
            Show inactive plans
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadPlans(includeInactive)}
            disabled={loading}
            className={secondaryBtnClass}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          {canManagePlans && (
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              Add plan
            </button>
          )}
        </div>
      </div>

      <Alert type="success">{notice}</Alert>
      <Alert type="error">{error}</Alert>

      {panel && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-white/12 bg-[#111116] p-4 space-y-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              {panel.type === 'create' ? 'Create membership plan' : `Edit ${panel.plan.name}`}
            </h3>
            <button
              type="button"
              onClick={() => setPanel(null)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="plan-name" label="Plan name *">
              <input
                id="plan-name"
                type="text"
                minLength={2}
                maxLength={100}
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Monthly Gold"
                className={inputClass}
              />
            </Field>

            <Field id="plan-duration" label="Duration (days) *">
              <input
                id="plan-duration"
                type="number"
                min={1}
                max={3650}
                step={1}
                required
                value={form.durationDays}
                onChange={(e) => setForm((p) => ({ ...p, durationDays: e.target.value }))}
                className={inputClass}
              />
            </Field>

            <Field id="plan-price" label="Price *">
              <input
                id="plan-price"
                type="number"
                min={0}
                max={10000000}
                step="0.01"
                required
                value={form.price}
                onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                placeholder="1500"
                className={inputClass}
              />
            </Field>

            <Field id="plan-currency" label="Currency (3-letter ISO)">
              <input
                id="plan-currency"
                type="text"
                minLength={3}
                maxLength={3}
                value={form.currency}
                onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value.toUpperCase() }))}
                placeholder={gymCurrency || 'INR'}
                className={inputClass}
              />
            </Field>
          </div>

          {panel.type === 'edit' && (
            <Field id="plan-status" label="Status">
              <select
                id="plan-status"
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                className={inputClass}
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </Field>
          )}

          <Field id="plan-description" label="Description">
            <input
              id="plan-description"
              type="text"
              maxLength={500}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Full gym floor and locker access"
              className={inputClass}
            />
          </Field>

          <Field id="plan-features" label="Features" hint="One feature per line (max 25)">
            <textarea
              id="plan-features"
              rows={3}
              value={form.features}
              onChange={(e) => setForm((p) => ({ ...p, features: e.target.value }))}
              placeholder={'Gym floor access\nLocker room'}
              className={inputClass}
            />
          </Field>

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setPanel(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className={primaryBtnClass}>
              {submitting ? 'Saving...' : panel.type === 'create' ? 'Create plan' : 'Save changes'}
            </button>
          </div>
        </form>
      )}

      {loading && plans.length === 0 ? (
        <p className="rounded-2xl border border-white/12 bg-[#111116] p-6 text-sm text-zinc-400">
          Loading membership plans...
        </p>
      ) : plans.length === 0 ? (
        <p className="rounded-2xl border border-white/12 bg-[#111116] p-6 text-sm text-zinc-400">
          No membership plans found.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {plans.map((plan, idx) => (
            <GlowCard
              key={plan.planId}
              variantIdx={idx}
              innerClassName="p-4 sm:p-5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-white break-words">{plan.name}</h3>
                    <p className="text-sm font-medium text-[#FFB380]">
                      {formatMoney(plan.price, plan.currency || gymCurrency)} · {plan.durationDays} days
                    </p>
                  </div>
                  <StatusBadge value={plan.status} />
                </div>

                {plan.description && <p className="text-xs text-zinc-300">{plan.description}</p>}

                {Array.isArray(plan.features) && plan.features.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-4 text-xs text-zinc-300">
                    {plan.features.map((feat, fIdx) => (
                      <li key={`${plan.planId}-feat-${fIdx}`}>{feat}</li>
                    ))}
                  </ul>
                )}
              </div>

              {canManagePlans && (
                <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => openEdit(plan)}
                    className={secondaryBtnClass}
                  >
                    Edit
                  </button>

                  {plan.status === 'ACTIVE' &&
                    (confirmDeactivateId === plan.planId ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDeactivate(plan)}
                          disabled={busyPlanId === plan.planId}
                          className="rounded-full border border-rose-400/35 bg-rose-500/15 px-3.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                        >
                          {busyPlanId === plan.planId ? 'Deactivating...' : 'Confirm deactivate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeactivateId('')}
                          className={secondaryBtnClass}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeactivateId(plan.planId)}
                        className={secondaryBtnClass}
                      >
                        Deactivate
                      </button>
                    ))}
                </div>
              )}
            </GlowCard>
          ))}
        </div>
      )}
    </div>
  );
}
