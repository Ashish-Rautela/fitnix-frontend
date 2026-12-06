import { Alert, GlowCard, StatusBadge } from './ui.jsx';

const LEVEL_COLORS = [
  'bg-white/[0.06] border border-white/5',
  'bg-[#7C2208] border border-[#9E2E0C]/60',
  'bg-[#B83208] border border-[#D9420D]/60',
  'bg-[#F25E18] border border-[#FF7B3D]/60',
  'bg-[#FFA06B] border border-[#FFC39E]/70',
];

function formatStamp(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function AttendanceHeatmap({ data, loading, error, onRetry, compact = false }) {
  if (loading && !data) {
    return (
      <div className="rounded-xl border border-white/10 bg-[#16161C] p-4 text-xs text-zinc-400">
        Loading attendance history...
      </div>
    );
  }

  if (error && !data) {
    return (
      <Alert
        type="error"
        action={
          onRetry && (
            <button type="button" onClick={onRetry} className="text-xs font-medium underline">
              Retry
            </button>
          )
        }
      >
        {error}
      </Alert>
    );
  }

  if (!data) return null;

  const stats = data.stats || {};
  const heatmap = data.heatmap || [];
  const recentCheckIns = data.recentCheckIns || [];

  // Pad leading days so columns align vertically by weekday (Sun=0..Sat=6).
  const firstDay = heatmap[0]?.date ? new Date(`${heatmap[0].date}T00:00:00.000Z`).getUTCDay() : 0;
  const cells = [
    ...Array.from({ length: firstDay }, (_, idx) => ({ pad: true, key: `pad-${idx}` })),
    ...heatmap,
  ];

  const statItems = [
    { label: 'Total Check-Ins', value: stats.totalCheckIns ?? 0 },
    { label: 'Active Days', value: stats.activeDays ?? 0 },
    { label: 'Current Streak', value: `${stats.currentStreak ?? 0}d` },
    { label: 'Longest Streak', value: `${stats.longestStreak ?? 0}d` },
  ];

  return (
    <div className="space-y-4">
      <div className={`grid gap-3 ${compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 lg:grid-cols-4'}`}>
        {statItems.map((s, idx) =>
          compact ? (
            <div key={s.label} className="rounded-xl border border-white/10 bg-[#16161C] p-3">
              <p className="text-[11px] uppercase tracking-wider text-zinc-400">{s.label}</p>
              <p className="mt-1 text-lg font-semibold text-white">{s.value}</p>
            </div>
          ) : (
            <GlowCard key={s.label} variantIdx={idx} innerClassName="p-4">
              <p className="text-[11px] uppercase tracking-wider text-zinc-400">{s.label}</p>
              <p className="mt-1.5 text-2xl font-semibold text-white">{s.value}</p>
            </GlowCard>
          )
        )}
      </div>

      <div className="rounded-xl border border-white/10 bg-[#0D0D12] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-white">Attendance Heatmap</span>
          <span className="text-zinc-400">
            {data.startDate} to {data.endDate}
          </span>
        </div>

        <div className="overflow-x-auto pb-1 no-scrollbar">
          <div className="inline-grid grid-flow-col grid-rows-7 gap-1">
            {cells.map((cell) =>
              cell.pad ? (
                <span key={cell.key} className="h-3 w-3 rounded-[2px]" />
              ) : (
                <span
                  key={cell.date}
                  title={`${cell.date}: ${cell.count} check-in${cell.count === 1 ? '' : 's'}`}
                  className={`h-3 w-3 rounded-[2px] ${LEVEL_COLORS[cell.level] || LEVEL_COLORS[0]}`}
                />
              )
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span>
            Last check-in: {stats.lastCheckInAt ? `${stats.lastCheckInAt.slice(0, 10)} (${formatStamp(stats.lastCheckInAt)})` : 'None yet'}
          </span>
          <div className="flex items-center gap-1">
            <span>Less</span>
            {LEVEL_COLORS.map((cls, idx) => (
              <span key={idx} className={`h-2.5 w-2.5 rounded-[2px] ${cls}`} />
            ))}
            <span>More</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#16161C] p-4 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Recent Check-Ins ({recentCheckIns.length})
        </p>
        {recentCheckIns.length === 0 ? (
          <p className="text-xs text-zinc-400">No check-ins recorded in this window.</p>
        ) : (
          <ul className="divide-y divide-white/10">
            {recentCheckIns.slice(0, compact ? 5 : 15).map((entry) => (
              <li
                key={entry.checkInId}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs first:pt-0 last:pb-0"
              >
                <div>
                  <span className="font-medium text-white">{entry.date}</span>
                  <span className="ml-2 text-zinc-400">
                    In {formatStamp(entry.checkedInAt)}
                    {entry.checkedOutAt ? ` · Out ${formatStamp(entry.checkedOutAt)}` : ''}
                  </span>
                  {entry.notes && <p className="mt-0.5 text-zinc-400">{entry.notes}</p>}
                </div>
                <StatusBadge value={entry.method} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
