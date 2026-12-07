import { useState } from 'react';

export const inputClass =
  'mt-1 block w-full min-w-0 rounded-lg border border-white/15 bg-[#16161C] px-3 py-2 text-base text-white placeholder:text-zinc-500 focus:border-[#F25E18] focus:outline-none sm:text-sm';

export const primaryBtnClass =
  'inline-flex shrink-0 items-center justify-center rounded-full bg-[#F25E18] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#FF6D29] disabled:cursor-not-allowed disabled:opacity-55';

export const secondaryBtnClass =
  'inline-flex shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/35 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50';

const BADGE_STYLES = {
  ACTIVE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  LINKED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  CONVERTED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  EXPIRED: 'bg-red-500/15 text-red-300 border-red-500/30',
  LOST: 'bg-red-500/15 text-red-300 border-red-500/30',
  SUSPENDED: 'bg-red-500/15 text-red-300 border-red-500/30',
  INACTIVE: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  PENDING: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  CANCELLED: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  HALTED: 'bg-red-500/15 text-red-300 border-red-500/30',
  CAPTURED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  PAID: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  VOIDED: 'bg-red-500/15 text-red-300 border-red-500/30',
  COMING_SOON: 'bg-[#E7B882]/15 text-[#FFE3C2] border-[#E7B882]/35',
  NEW: 'bg-[#F25E18]/15 text-[#FFB380] border-[#F25E18]/35',
  CONTACTED: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  TRIAL: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  QR: 'bg-[#F25E18]/15 text-[#FFB380] border-[#F25E18]/35',
  MANUAL: 'bg-white/10 text-zinc-200 border-white/20',
  DIRECTORY_ONLY: 'bg-white/10 text-zinc-300 border-white/15',
  ARCHIVED: 'bg-white/10 text-zinc-400 border-white/15',
  NONE: 'bg-white/10 text-zinc-400 border-white/15',
};

export function FitnixMark({ className = 'h-5 w-5' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 28 28" fill="none" className={className}>
      <path
        d="M5 17.5C6.5 9.5 13 5 21.5 5.5C16.5 8 13 11.5 11.5 17.5H5Z"
        fill="currentColor"
      />
      <path
        d="M8.5 22.5C11 16 15.5 13 23 13.5C19.5 15.5 16.5 18 15 22.5H8.5Z"
        fill="#F25E18"
      />
    </svg>
  );
}

export function StatusBadge({ value }) {
  const key = String(value || 'NONE').toUpperCase();
  const style = BADGE_STYLES[key] || BADGE_STYLES.NONE;
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${style}`}>
      {key}
    </span>
  );
}

const GLOW_VARIANTS = [
  {
    rim: '#FF6B1A',
    glow: 'rgba(255, 107, 26, 0.5)',
    wash: 'rgba(255, 107, 26, 0.22)',
    flare: 'bg-[#FF6B1A]/30',
    bar: 'from-transparent via-[#FFB380] to-transparent',
  },
  {
    rim: '#E7B882',
    glow: 'rgba(231, 184, 130, 0.45)',
    wash: 'rgba(231, 184, 130, 0.2)',
    flare: 'bg-[#E7B882]/25',
    bar: 'from-transparent via-[#FFE3C2] to-transparent',
  },
  {
    rim: '#DF4710',
    glow: 'rgba(223, 71, 16, 0.48)',
    wash: 'rgba(223, 71, 16, 0.22)',
    flare: 'bg-[#DF4710]/30',
    bar: 'from-transparent via-[#FF996B] to-transparent',
  },
  {
    rim: '#FF8A4C',
    glow: 'rgba(255, 138, 76, 0.48)',
    wash: 'rgba(255, 138, 76, 0.22)',
    flare: 'bg-[#FF8A4C]/30',
    bar: 'from-transparent via-[#FFD2B3] to-transparent',
  },
];

export function GlowCard({ variantIdx = 0, className = '', innerClassName = '', children }) {
  const v = GLOW_VARIANTS[variantIdx % GLOW_VARIANTS.length];
  return (
    <div
      className={`glow-card ${className}`}
      style={{
        '--card-rim': v.rim,
        '--card-glow': v.glow,
        '--card-wash': v.wash,
      }}
    >
      <div className={`glow-card-inner ${innerClassName}`}>
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -left-8 -top-8 h-28 w-28 rounded-full blur-2xl ${v.flare}`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -bottom-10 inset-x-4 h-20 rounded-full blur-2xl ${v.flare}`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 inset-x-6 h-[2px] bg-gradient-to-r ${v.bar}`}
        />
        <div className="relative z-10 h-full">{children}</div>
      </div>
    </div>
  );
}

export function PageCard({ title, subtitle, maxWidth = 'max-w-sm', headerRight, children }) {
  return (
    <main className="relative min-h-screen overflow-x-clip bg-[#050507] text-white flex items-center justify-center px-4 py-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[40rem] max-w-full -translate-x-1/2 rounded-full bg-[#F25E18]/20 blur-3xl"
      />
      <div
        className={`relative w-full ${maxWidth} rounded-2xl border border-white/12 bg-[#111116]/95 p-5 shadow-2xl shadow-black/60 backdrop-blur-md sm:p-6`}
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-zinc-400">
              <FitnixMark className="h-4 w-4 shrink-0 text-white" />
              <span>Fitnix</span>
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-white">{title}</h1>
            {subtitle && <p className="mt-1 break-words text-sm text-zinc-400">{subtitle}</p>}
          </div>
          {headerRight}
        </div>
        {children}
      </div>
    </main>
  );
}

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'members', label: 'Members' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'leads', label: 'Leads' },
  { id: 'staff', label: 'Staff' },
  { id: 'billing', label: 'Billing & Payments' },
  { id: 'account', label: 'Gym & Account' },
];

export function AppShell({ activePage, onNavigate, activeGym, userLabel, onSignOut, children }) {
  function renderNavLinks(className = '') {
    return (
      <nav aria-label="Primary" className={`flex items-center gap-1 ${className}`}>
        {NAV_ITEMS.map((item) => {
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-[#F25E18] text-white'
                  : 'text-zinc-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="min-h-screen bg-[#050507] text-white overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B0B0F]/95 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-3.5 py-3 sm:px-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3 sm:gap-4">
              <div className="flex min-w-0 items-center gap-2">
                <FitnixMark className="h-5 w-5 shrink-0 text-white" />
                <span className="text-sm font-semibold tracking-wider uppercase text-white">
                  Fitnix
                </span>
                {activeGym && (
                  <span className="max-w-[9.5rem] truncate rounded-full border border-white/12 bg-white/5 px-2.5 py-0.5 text-xs text-zinc-300 sm:max-w-[12rem]">
                    {activeGym.gymName} · {activeGym.role}
                  </span>
                )}
              </div>
              {renderNavLinks('hidden lg:flex')}
            </div>

            <div className="flex shrink-0 items-center gap-3">
              {userLabel && (
                <span className="hidden max-w-[11rem] truncate text-xs text-zinc-400 xl:inline">
                  {userLabel}
                </span>
              )}
              <button type="button" onClick={onSignOut} className={secondaryBtnClass}>
                Sign out
              </button>
            </div>
          </div>

          {renderNavLinks('mt-2.5 border-t border-white/10 pt-2.5 lg:hidden overflow-x-auto no-scrollbar')}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3.5 py-5 sm:px-4 sm:py-6">{children}</main>
    </div>
  );
}

export function Alert({ type = 'error', children, action }) {
  if (!children) return null;
  const styles =
    type === 'success'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
      : 'border-red-500/30 bg-red-500/10 text-red-200';
  return (
    <div role="alert" className={`mb-4 rounded-xl border px-3.5 py-2.5 text-sm ${styles}`}>
      <p>{children}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Field({ id, label, hint, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-zinc-300">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

export function PasswordInput({
  id = 'password',
  name = id,
  label = 'Password',
  value,
  onChange,
  autoComplete = 'current-password',
  hint,
  required = true,
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="block text-sm font-medium text-zinc-300">
          {label}
        </label>
        <button
          type="button"
          onClick={() => setShow((prev) => !prev)}
          className="text-xs text-zinc-400 hover:text-white"
        >
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
      <input
        id={id}
        name={name}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        required={required}
        value={value}
        onChange={onChange}
        placeholder="••••••••"
        className={inputClass}
      />
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}
