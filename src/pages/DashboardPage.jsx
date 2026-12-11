import { useEffect, useRef, useState } from 'react';
import { DASHBOARD_PERIODS, getDashboardAnalytics } from '../api/analytics.js';
import {
  BarChartIcon,
  QrCodeIcon,
  TrendingUpIcon,
  UsersIcon,
  WalletIcon,
} from '../components/Icons.jsx';
import { formatMoney } from '../components/PlansSection.jsx';
import { Alert, GlowCard, secondaryBtnClass } from '../components/ui.jsx';

function formatShortDate(dateIso) {
  if (!dateIso) return '—';
  const d = new Date(`${dateIso}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return dateIso;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatMonthLabel(monthIso) {
  if (!monthIso) return '—';
  const d = new Date(`${monthIso}-01T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return monthIso;
  return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function GlowStatCard({ title, value, subtext, Icon, variantIdx }) {
  return (
    <GlowCard variantIdx={variantIdx} innerClassName="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">{title}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            {value}
          </p>
          <p className="mt-1.5 text-xs text-zinc-300">{subtext}</p>
        </div>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.3)]">
          <Icon className="h-5 w-5" />
        </span>
      </div>
    </GlowCard>
  );
}

export default function DashboardPage({ idToken, activeGym, gymCurrency = 'INR', onSessionExpired }) {
  const gymId = activeGym?.gymId;
  const [days, setDays] = useState(30);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(Boolean(gymId));
  const [error, setError] = useState('');
  const requestSeqRef = useRef(0);

  async function fetchDashboard(selectedDays = days, signal = undefined) {
    if (!gymId) return;
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError('');

    try {
      const data = await getDashboardAnalytics(
        idToken,
        gymId,
        { days: selectedDays },
        signal ? { signal } : {}
      );
      if (seq !== requestSeqRef.current || signal?.aborted) return;
      setAnalytics(data);
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted || seq !== requestSeqRef.current) return;
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to load dashboard analytics.');
    } finally {
      if (!signal?.aborted && seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    if (!gymId) return undefined;
    const controller = new AbortController();
    fetchDashboard(days, controller.signal);
    return () => controller.abort();
  }, [gymId, days]);

  if (!gymId) {
    return (
      <div className="rounded-2xl border border-white/12 bg-[#111116] p-6">
        <Alert type="error">No active gym selected. Select or create a gym in Account.</Alert>
      </div>
    );
  }

  const summary = analytics?.summary || {};
  const revenue = analytics?.revenue || {};
  const attendanceTrend = analytics?.attendanceTrend || [];
  const planBreakdown = analytics?.planBreakdown || [];
  const isUnsetUsdDefault =
    revenue.currency === 'USD' &&
    gymCurrency &&
    gymCurrency !== 'USD' &&
    !(revenue.totalAssignedRevenue > 0) &&
    !(revenue.estimatedActivePlanValue > 0);
  const currency =
    gymCurrency && (!revenue.currency || isUnsetUsdDefault)
      ? gymCurrency
      : revenue.currency || gymCurrency || 'INR';
  const expiringSoon = analytics?.expiringSoon || {};
  const expiringIn7Days = expiringSoon.expiringIn7Days || [];
  const memberGrowthTrend = analytics?.memberGrowthTrend || [];

  const maxCheckIns = Math.max(0, ...attendanceTrend.map((d) => d.checkIns || 0));
  const totalPlanActiveMembers = planBreakdown.reduce(
    (sum, p) => sum + (p.activeMembers || 0),
    0
  );
  const growthPrefix = (summary.memberGrowthPercent || 0) > 0 ? '+' : '';

  const kpis = [
    {
      title: 'Total Members',
      value: summary.totalMembers ?? 0,
      subtext: `${summary.activeMemberships ?? 0} active · ${summary.expiredMemberships ?? 0} expired · +${summary.newMembersThisMonth ?? 0} this month`,
      Icon: UsersIcon,
    },
    {
      title: 'Daily Attendance',
      value: summary.todayCheckIns ?? 0,
      subtext: `Avg ${summary.avgDailyCheckIns ?? 0}/day · ${summary.retentionRate ?? 0}% retention`,
      Icon: QrCodeIcon,
    },
    {
      title: 'Month Revenue',
      value: formatMoney(revenue.revenueThisMonth ?? 0, currency),
      subtext: `Last month ${formatMoney(revenue.revenueLastMonth ?? 0, currency)} · Growth ${growthPrefix}${summary.memberGrowthPercent ?? 0}%`,
      Icon: WalletIcon,
    },
    {
      title: 'Active Plan Value',
      value: formatMoney(revenue.estimatedActivePlanValue ?? 0, currency),
      subtext: `${summary.activeAttendanceRate30d ?? 0}% 30d check-in rate · ${formatMoney(revenue.totalAssignedRevenue ?? 0, currency)} total`,
      Icon: TrendingUpIcon,
    },
  ];

  const compactTrend = attendanceTrend.length > 14;
  const midTrendIdx = Math.floor(attendanceTrend.length / 2);

  return (
    <div className="space-y-6">
      {/* Header + Period Toggle + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/12 bg-[#111116] p-4 sm:px-6 sm:py-5">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-white">Business Dashboard</h1>
          <p className="mt-1 text-xs text-zinc-400">
            {activeGym?.gymName ? `${activeGym.gymName} · Last ${days} days` : `Last ${days} days`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-full border border-white/12 bg-[#16161C] p-1">
            {DASHBOARD_PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setDays(p)}
                className={`rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
                  days === p ? 'bg-[#F25E18] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {p}D
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => fetchDashboard(days)}
            disabled={loading}
            className={secondaryBtnClass}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      <Alert
        type="error"
        action={
          <button
            type="button"
            onClick={() => fetchDashboard(days)}
            className="text-xs font-medium underline hover:text-white"
          >
            Retry
          </button>
        }
      >
        {error}
      </Alert>

      {loading && !analytics ? (
        <div className="rounded-2xl border border-white/12 bg-[#111116] p-6 text-sm text-zinc-400">
          Loading dashboard analytics...
        </div>
      ) : !analytics ? null : (
        <>
          {/* Top 4 Luminous Rim-Lit KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {kpis.map((kpi, idx) => (
              <GlowStatCard key={kpi.title} {...kpi} variantIdx={idx} />
            ))}
          </div>

          {/* Attendance Trend + Plan Revenue Breakdown */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 sm:p-6 lg:col-span-7">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-white">Attendance Trend</h2>
                  <p className="text-xs text-zinc-400">
                    {summary.periodCheckIns ?? 0} total check-ins over the last {days} days
                  </p>
                </div>
                <BarChartIcon className="h-5 w-5 shrink-0 text-[#FF8A4C]" />
              </div>

              {attendanceTrend.length === 0 ? (
                <p className="mt-6 rounded-xl border border-white/10 bg-[#0A0A0D] p-6 text-xs text-zinc-400">
                  No attendance data available for this period.
                </p>
              ) : (
                <div className="mt-5 rounded-xl border border-white/10 bg-[#0A0A0D] px-2.5 pb-3 pt-5 sm:mt-6 sm:px-4 sm:pb-4 sm:pt-6">
                  <div
                    className={`flex h-44 items-end sm:h-52 ${
                      compactTrend ? 'gap-0.5 sm:gap-1' : 'gap-1.5 sm:gap-3'
                    }`}
                  >
                    {attendanceTrend.map((point) => {
                      const heightStyle =
                        maxCheckIns === 0 || !point.checkIns
                          ? '3px'
                          : `${Math.max(8, Math.round((point.checkIns / maxCheckIns) * 100))}%`;
                      return (
                        <div
                          key={point.date}
                          title={`${formatShortDate(point.date)}: ${point.checkIns} check-ins`}
                          className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                        >
                          {!compactTrend && (
                            <span className="text-[10px] font-medium text-zinc-400 group-hover:text-[#FFB380] sm:text-[11px]">
                              {point.checkIns}
                            </span>
                          )}
                          <div
                            style={{ height: heightStyle }}
                            className={`w-full rounded-t bg-gradient-to-t from-[#B83208] via-[#F25E18] to-[#FFA06B] transition-all duration-300 group-hover:brightness-110 ${
                              compactTrend ? 'min-w-[2px]' : 'max-w-10 rounded-t-lg'
                            } ${point.checkIns ? 'opacity-100' : 'opacity-25'}`}
                          />
                          {!compactTrend && (
                            <span className="truncate text-[10px] text-zinc-400 sm:text-[11px]">
                              {formatShortDate(point.date)}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {compactTrend && (
                    <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-400">
                      <span>{formatShortDate(attendanceTrend[0]?.date)}</span>
                      <span>{formatShortDate(attendanceTrend[midTrendIdx]?.date)}</span>
                      <span>{formatShortDate(attendanceTrend[attendanceTrend.length - 1]?.date)}</span>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 sm:p-6 lg:col-span-5">
              <h2 className="text-base font-semibold text-white">Plan Breakdown</h2>
              <p className="text-xs text-zinc-400">Active members and assigned revenue by plan</p>

              {planBreakdown.length === 0 ? (
                <p className="mt-5 rounded-xl border border-white/10 bg-[#0B0B0F] p-4 text-xs text-zinc-400">
                  No membership plans created yet.
                </p>
              ) : (
                <div className="mt-5 space-y-4">
                  {planBreakdown.map((plan) => {
                    const share =
                      totalPlanActiveMembers > 0
                        ? Math.round(((plan.activeMembers || 0) / totalPlanActiveMembers) * 100)
                        : 0;
                    return (
                      <div key={plan.planId} className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-medium text-white">
                            {plan.planName}
                            {plan.status && plan.status !== 'ACTIVE' ? ` (${plan.status})` : ''}
                          </span>
                          <span className="text-zinc-300">
                            {plan.activeMembers} active ·{' '}
                            <span className="text-[#FF8A4C]">
                              {formatMoney(
                                plan.revenue ?? 0,
                                plan.currency === 'USD' && !(plan.revenue > 0) && currency !== 'USD'
                                  ? currency
                                  : plan.currency || currency
                              )}
                            </span>
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-white/10">
                          <div
                            style={{ width: `${share}%` }}
                            className="h-full rounded-full bg-gradient-to-r from-[#D9420D] to-[#FF945C]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Upcoming Renewals + 6-Month Growth Trend */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-white">Expiring Soon</h2>
                  <p className="text-xs text-zinc-400">Memberships ending in the next 7 days</p>
                </div>
                <span className="rounded-full border border-white/15 bg-white/5 px-3 py-0.5 text-xs font-medium text-zinc-300">
                  {expiringSoon.expiringIn30DaysCount ?? 0} in 30d
                </span>
              </div>

              {expiringIn7Days.length === 0 ? (
                <p className="mt-4 rounded-xl border border-white/10 bg-[#0B0B0F] p-4 text-xs text-zinc-400">
                  No memberships expiring within the next 7 days.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-white/10 rounded-xl border border-white/10 bg-[#0B0B0F]">
                  {expiringIn7Days.map((item) => (
                    <li
                      key={item.memberId}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-sm sm:px-4"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-white">{item.fullName}</p>
                        <p className="text-xs text-zinc-400">
                          {item.currentPlanName || 'Active plan'}
                          {item.membershipEndDate ? ` · Ends ${formatShortDate(item.membershipEndDate)}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-0.5 text-xs font-medium text-amber-200">
                        {item.daysRemaining === 0 ? 'Today' : `${item.daysRemaining}d left`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-white/12 bg-[#111116] p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-white">Member &amp; Revenue Growth</h2>
                  <p className="text-xs text-zinc-400">Last 6 months new registrations and plan revenue</p>
                </div>
                <TrendingUpIcon className="h-5 w-5 shrink-0 text-[#E7B882]" />
              </div>

              {memberGrowthTrend.length === 0 ? (
                <p className="mt-4 rounded-xl border border-white/10 bg-[#0B0B0F] p-4 text-xs text-zinc-400">
                  No monthly growth data recorded yet.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-white/10 rounded-xl border border-white/10 bg-[#0B0B0F]">
                  {memberGrowthTrend.map((entry) => (
                    <li
                      key={entry.month}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-sm sm:px-4"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-white">{formatMonthLabel(entry.month)}</p>
                        <p className="text-xs text-zinc-400">
                          {entry.newMembers} new {entry.newMembers === 1 ? 'member' : 'members'}
                        </p>
                      </div>
                      <p className="shrink-0 font-medium text-[#FFB380]">
                        {formatMoney(entry.revenue ?? 0, currency)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
