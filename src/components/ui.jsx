import { useEffect, useState } from 'react';
import deadliftLogo from '../assets/deadlift-logo.png';
import {
  CreditCardIcon,
  LayoutGridIcon,
  LockIcon,
  LogOutIcon,
  MenuIcon,
  QrCodeIcon,
  SettingsIcon,
  UserCheckIcon,
  UsersIcon,
  XIcon,
} from './Icons.jsx';

export const inputClass =
  'mt-1 block w-full min-w-0 rounded-lg border border-white/15 bg-[#16161C] px-3 py-2 text-base text-white placeholder:text-zinc-500 focus:border-[#F25E18] focus:outline-none sm:text-sm';

export const primaryBtnClass =
  'inline-flex shrink-0 items-center justify-center rounded-full bg-[#F25E18] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#FF6D29] disabled:cursor-not-allowed disabled:opacity-55';

export const secondaryBtnClass =
  'inline-flex shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/35 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50';

const BADGE_STYLES = {
  ACTIVE: 'bg-[#E7B882]/10 text-[#FFE3C2] border-[#E7B882]/25',
  LINKED: 'bg-[#E7B882]/10 text-[#FFE3C2] border-[#E7B882]/25',
  CONVERTED: 'bg-[#E7B882]/10 text-[#FFE3C2] border-[#E7B882]/25',
  EXPIRED: 'bg-rose-500/10 text-rose-200 border-rose-400/25',
  LOST: 'bg-rose-500/10 text-rose-200 border-rose-400/25',
  SUSPENDED: 'bg-rose-500/10 text-rose-200 border-rose-400/25',
  INACTIVE: 'bg-white/[0.06] text-zinc-300 border-white/15',
  PENDING: 'bg-amber-500/12 text-amber-200 border-amber-400/25',
  CANCELLED: 'bg-white/[0.06] text-zinc-300 border-white/15',
  HALTED: 'bg-rose-500/10 text-rose-200 border-rose-400/25',
  CAPTURED: 'bg-[#E7B882]/10 text-[#FFE3C2] border-[#E7B882]/25',
  PAID: 'bg-[#E7B882]/10 text-[#FFE3C2] border-[#E7B882]/25',
  VOIDED: 'bg-rose-500/10 text-rose-200 border-rose-400/25',
  COMING_SOON: 'bg-[#E7B882]/15 text-[#FFE3C2] border-[#E7B882]/35',
  NEW: 'bg-[#F25E18]/15 text-[#FFB380] border-[#F25E18]/35',
  CONTACTED: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  TRIAL: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  QR: 'bg-[#F25E18]/15 text-[#FFB380] border-[#F25E18]/35',
  MANUAL: 'bg-white/10 text-zinc-200 border-white/20',
  DIRECTORY_ONLY: 'bg-white/10 text-zinc-300 border-white/15',
  ARCHIVED: 'bg-white/[0.06] text-zinc-400 border-white/12',
  NONE: 'bg-white/[0.06] text-zinc-400 border-white/12',
};

export function DeadliftMark({ className = 'h-6 w-auto', alt = '' }) {
  return (
    <img
      src={deadliftLogo}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      decoding="async"
      className={`block shrink-0 select-none object-contain ${className}`}
    />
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
              <DeadliftMark className="h-5 w-auto" />
              <span>Deadlift</span>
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

const PRIMARY_NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutGridIcon },
  { id: 'members', label: 'Members', Icon: UsersIcon },
  { id: 'attendance', label: 'Attendance', Icon: QrCodeIcon },
  { id: 'staff', label: 'Staff', Icon: UserCheckIcon },
  { id: 'billing', label: 'Billing & Payments', Icon: CreditCardIcon },
];

const ACCOUNT_NAV_ITEM = { id: 'account', label: 'Gym & Account', Icon: SettingsIcon };

const ALL_NAV_ITEMS = [...PRIMARY_NAV_ITEMS, ACCOUNT_NAV_ITEM];

export function AppShell({
  activePage,
  onNavigate,
  onPrefetchPage,
  activeGym,
  userLabel,
  lockedPages = null,
  onSignOut,
  children,
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (!mobileNavOpen || typeof window === 'undefined') return undefined;
    function handleKeyDown(event) {
      if (event.key === 'Escape') setMobileNavOpen(false);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileNavOpen]);

  function handleSelectPage(pageId) {
    setMobileNavOpen(false);
    onNavigate(pageId);
  }

  function renderNavItem(item) {
    const isActive = activePage === item.id;
    const isLocked = Boolean(lockedPages?.has(item.id));
    const ItemIcon = item.Icon;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelectPage(item.id)}
        onMouseEnter={() => onPrefetchPage?.(item.id)}
        onFocus={() => onPrefetchPage?.(item.id)}
        className={`inline-flex w-full shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${
          isActive
            ? 'bg-[#F25E18] text-white shadow-[0_8px_20px_-8px_rgba(242,94,24,0.65)]'
            : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
        }`}
      >
        {ItemIcon && <ItemIcon className="h-4 w-4 shrink-0 opacity-90" />}
        <span className="truncate">{item.label}</span>
        {isLocked && <LockIcon className="ml-auto h-3.5 w-3.5 shrink-0 opacity-75" />}
      </button>
    );
  }

  function renderSidebarContent({ showCloseButton = false } = {}) {
    return (
      <>
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <DeadliftMark className="h-6 w-auto" />
            <span className="text-base font-bold tracking-wider uppercase text-white">Deadlift</span>
          </div>
          {showCloseButton && (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <XIcon className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4 no-scrollbar">
          <div className="flex items-center justify-between gap-2 px-3 pb-2.5">
            <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              {activeGym?.gymName || 'Workspace'}
            </span>
            {activeGym?.role && (
              <span className="shrink-0 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium uppercase text-zinc-400">
                {activeGym.role}
              </span>
            )}
          </div>

          <nav aria-label="Workspace navigation" className="flex flex-col gap-1">
            {PRIMARY_NAV_ITEMS.map((item) => renderNavItem(item))}
          </nav>
        </div>

        <div className="border-t border-white/10 p-3 space-y-1">
          {showCloseButton && userLabel && (
            <p className="truncate px-3 pb-1.5 text-[11px] text-zinc-500">{userLabel}</p>
          )}
          {renderNavItem(ACCOUNT_NAV_ITEM)}
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              onSignOut();
            }}
            className="inline-flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <LogOutIcon className="h-4 w-4 shrink-0 opacity-90" />
            <span>Sign out</span>
          </button>
        </div>
      </>
    );
  }

  const activeNavLabel = ALL_NAV_ITEMS.find((item) => item.id === activePage)?.label || 'Deadlift';

  return (
    <div className="min-h-screen bg-[#050507] text-white lg:flex">
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Workspace menu"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col border-r border-white/10 bg-[#0B0B0F]"
      >
        {renderSidebarContent()}
      </aside>

      {/* Mobile Left Slide-Over Drawer */}
      <div
        className={`fixed inset-0 z-40 lg:hidden transition-opacity duration-200 ${
          mobileNavOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        aria-hidden={!mobileNavOpen}
      >
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
        />
        <aside
          id="mobile-workspace-drawer"
          aria-label="Mobile workspace menu"
          className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[82vw] flex-col border-r border-white/10 bg-[#0B0B0F] shadow-2xl transition-transform duration-200 ease-out ${
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarContent({ showCloseButton: true })}
        </aside>
      </div>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        {/* Desktop slim context bar */}
        {userLabel && (
          <header className="hidden lg:flex items-center justify-end border-b border-white/10 bg-[#0B0B0F]/70 backdrop-blur-md px-6 py-2.5">
            <span className="truncate max-w-[20rem] text-xs text-zinc-400">{userLabel}</span>
          </header>
        )}

        {/* Mobile / Tablet slim sticky header with Left Menu trigger */}
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B0B0F]/95 backdrop-blur-md lg:hidden">
          <div className="flex items-center justify-between gap-3 px-3.5 py-3 sm:px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileNavOpen}
                aria-controls="mobile-workspace-drawer"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-zinc-200 transition-colors hover:bg-white/10 hover:text-white"
              >
                <MenuIcon className="h-5 w-5" />
              </button>
              <DeadliftMark className="h-5 w-auto" />
              <span className="shrink-0 text-sm font-semibold tracking-wider uppercase text-white">
                Deadlift
              </span>
            </div>

            <span className="truncate text-xs font-medium text-zinc-400">{activeNavLabel}</span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-3.5 py-5 sm:px-6 sm:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}

export function Alert({ type = 'error', children, action }) {
  if (!children) return null;
  const styles =
    type === 'success'
      ? 'border-[#E7B882]/30 bg-[#E7B882]/10 text-[#FFE3C2]'
      : 'border-rose-400/30 bg-rose-500/10 text-rose-200';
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
  placeholder = '••••••••',
  minLength,
  maxLength,
  disabled = false,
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
        minLength={minLength}
        maxLength={maxLength}
        disabled={disabled}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={inputClass}
      />
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}
