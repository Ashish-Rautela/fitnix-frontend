import { useEffect, useRef, useState } from 'react';
import heroMotionImg from '../assets/hero-motion.jpg';
import shotDashboardImg from '../assets/shot-dashboard.webp';
import shotMembersImg from '../assets/shot-members.webp';
import shotMembersWideImg from '../assets/shot-members-wide.webp';
import shotPaymentsImg from '../assets/shot-payments.webp';
import shotPlansImg from '../assets/shot-plans.webp';
import shotQrImg from '../assets/shot-qr.webp';
import {
  ArrowRightIcon,
  BarChartIcon,
  LayersIcon,
  MessageIcon,
  QrCodeIcon,
  ReceiptIcon,
  SmartphoneIcon,
  UserCheckIcon,
  UsersIcon,
  WalletIcon,
} from '../components/Icons.jsx';
import { getPublicPlans } from '../api/payments.js';
import { DeadliftMark, GlowCard } from '../components/ui.jsx';
import SubscriptionPlansGrid from '../components/SubscriptionPlansGrid.jsx';

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function useReveal(threshold = 0.14) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(
    () => typeof window === 'undefined' || typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold, rootMargin: '0px 0px -28px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold, visible]);

  return [ref, visible];
}

function Reveal({ delayMs = 0, className = '', children }) {
  const [ref, visible] = useReveal();
  return (
    <div
      ref={ref}
      style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`reveal-soft ${visible ? 'is-visible' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

const RIM_VARIANTS = [
  {
    rim: '#FF6B1A',
    glow: 'rgba(255, 107, 26, 0.55)',
    wash: 'rgba(255, 107, 26, 0.25)',
    bar: 'from-transparent via-[#FFB380] to-transparent',
    flare: 'bg-[#FF6B1A]/35',
  },
  {
    rim: '#E7B882',
    glow: 'rgba(231, 184, 130, 0.45)',
    wash: 'rgba(231, 184, 130, 0.22)',
    bar: 'from-transparent via-[#FFE3C2] to-transparent',
    flare: 'bg-[#E7B882]/30',
  },
  {
    rim: '#DF4710',
    glow: 'rgba(223, 71, 16, 0.52)',
    wash: 'rgba(223, 71, 16, 0.24)',
    bar: 'from-transparent via-[#FF996B] to-transparent',
    flare: 'bg-[#DF4710]/35',
  },
];

const FAN_CARDS = [
  {
    label: 'Membership Plans',
    image: shotPlansImg,
    alt: 'Deadlift membership plan tiers in dark obsidian and burnt amber',
    imgPosition: 'object-top',
    serviceId: 'plans',
    group: 'gym',
    angle: -12,
    yOffset: 34,
    scale: 0.85,
    z: 'z-10',
    dim: 'opacity-85',
  },
  {
    label: 'Member Profiles',
    image: shotMembersImg,
    alt: 'Deadlift gym member directory showing active and expired statuses',
    imgPosition: 'object-top',
    serviceId: 'members',
    group: 'gym',
    angle: -6,
    yOffset: 12,
    scale: 0.94,
    z: 'z-20',
    dim: 'opacity-95',
  },
  {
    label: 'QR Check-In',
    image: shotQrImg,
    alt: 'Deadlift permanent gym QR standee check-in view',
    imgPosition: 'object-center',
    serviceId: 'qr',
    group: 'gym',
    angle: 0,
    yOffset: 0,
    scale: 1.05,
    z: 'z-30',
    dim: 'opacity-100',
    center: true,
  },
  {
    label: 'Payments & Costs',
    image: shotPaymentsImg,
    alt: 'Deadlift collections, surplus, salaries, and expenses ledger',
    imgPosition: 'object-top',
    serviceId: 'payments',
    group: 'finance',
    angle: 6,
    yOffset: 12,
    scale: 0.94,
    z: 'z-20',
    dim: 'opacity-95',
  },
  {
    label: 'Business Dashboard',
    image: shotDashboardImg,
    alt: 'Deadlift business dashboard with KPIs, attendance chart, and plan share',
    imgPosition: 'object-top',
    serviceId: 'dashboard',
    group: 'finance',
    angle: 12,
    yOffset: 34,
    scale: 0.85,
    z: 'z-10',
    dim: 'opacity-85',
  },
];

const SERVICE_GROUPS = [
  { id: 'gym', label: 'Gym Desk', hint: 'Members · Plans · QR' },
  { id: 'finance', label: 'Money & Growth', hint: 'Fees · Costs · Dashboard' },
  { id: 'soon', label: 'Coming Soon', hint: 'Mobile App · WhatsApp' },
];

const SERVICES = [
  {
    id: 'members',
    group: 'gym',
    title: 'Member Management',
    copy: 'Profiles, plan start/expiry dates, search filters, and payment logs.',
    Icon: UsersIcon,
  },
  {
    id: 'plans',
    group: 'gym',
    title: 'Membership Plans',
    copy: 'Monthly, quarterly, half-yearly, annual, or custom plan tiers.',
    Icon: LayersIcon,
  },
  {
    id: 'qr',
    group: 'gym',
    title: 'QR Attendance',
    copy: 'One permanent gym QR code for instant digital member check-ins.',
    Icon: QrCodeIcon,
  },
  {
    id: 'payments',
    group: 'finance',
    title: 'Payments & Dues',
    copy: 'Record manual fee payments, track dues, and view collections.',
    Icon: WalletIcon,
  },
  {
    id: 'staff',
    group: 'finance',
    title: 'Staff & Salaries',
    copy: 'Keep employee profiles, salaries, and payout history organized.',
    Icon: UserCheckIcon,
  },
  {
    id: 'expenses',
    group: 'finance',
    title: 'Expense Tracking',
    copy: 'Track floor rent, electricity bills, equipment upkeep, and cleaning.',
    Icon: ReceiptIcon,
  },
  {
    id: 'dashboard',
    group: 'finance',
    title: 'Business Dashboard',
    copy: 'See active plans, attendance, collections, costs, and est. surplus.',
    Icon: BarChartIcon,
  },
  {
    id: 'mobile-app',
    group: 'soon',
    title: 'Android & iOS App',
    copy: 'Dedicated mobile apps for owners and members on Android and iOS.',
    Icon: SmartphoneIcon,
    badge: 'Coming Soon',
  },
  {
    id: 'whatsapp',
    group: 'soon',
    title: 'WhatsApp Automation',
    copy: 'Auto expiry reminders, due alerts, and payment confirmations.',
    Icon: MessageIcon,
    badge: 'Coming Soon',
  },
];

function centerTrackItem(container, child, behavior = 'auto') {
  if (!container || !child || container.scrollWidth <= container.clientWidth) return false;
  const targetLeft = Math.max(0, child.offsetLeft - (container.clientWidth - child.offsetWidth) / 2);
  if (behavior === 'auto') {
    container.scrollLeft = targetLeft;
  } else {
    container.scrollTo({ left: targetLeft, behavior });
  }
  return true;
}

function ServiceGlowCard({ item, variantIdx, highlighted, className = '', onAction }) {
  const IconComponent = item.Icon;
  const isUpcoming = item.group === 'soon';

  return (
    <GlowCard
      variantIdx={variantIdx}
      className={`animate-card-enter h-full ${className} ${
        highlighted ? 'ring-2 ring-[#F25E18] shadow-[0_0_36px_-8px_rgba(242,94,24,0.65)]' : ''
      }`}
      innerClassName="p-5 sm:p-7 min-h-[210px] sm:min-h-[235px]"
    >
      <div id={`service-${item.id}`} className="flex h-full flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-white/[0.07] text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.35)] backdrop-blur-md sm:h-12 sm:w-12">
              <IconComponent className="h-5 w-5" />
            </div>
            {item.badge ? (
              <span className="rounded-full border border-[#F25E18]/45 bg-[#F25E18]/15 px-3 py-1 text-xs font-medium text-[#FFB380]">
                {item.badge}
              </span>
            ) : null}
          </div>

          <h3 className="mt-5 text-xl font-semibold tracking-tight text-white sm:mt-6 sm:text-2xl">
            {item.title}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-zinc-300 sm:mt-2.5 sm:text-base">
            {item.copy}
          </p>
        </div>

        <div className="mt-6 sm:mt-7">
          {isUpcoming ? (
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#FFB380]">
              On the roadmap
            </span>
          ) : (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex items-center gap-2 text-sm font-semibold text-white transition-colors hover:text-[#FFB380]"
            >
              <span>Get started</span>
              <ArrowRightIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </GlowCard>
  );
}

export default function HomePage({ onNavigate }) {
  const showcaseRef = useRef(null);
  const splitRef = useRef(null);
  const mobileStripRef = useRef(null);
  const centerMobileCardRef = useRef(null);
  const hasCenteredStripRef = useRef(false);
  const servicesTrackRef = useRef(null);
  const [activeTab, setActiveTab] = useState('gym');
  const [highlightedId, setHighlightedId] = useState(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [scrollState, setScrollState] = useState({
    heroDrift: 0,
    showcaseProgress: 0.45,
    splitDrift: 0.5,
  });

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      return undefined;
    }

    let frameId = 0;

    function measure() {
      frameId = 0;
      const y = window.scrollY || 0;
      const heroDrift = Math.round(clamp01(y / 520) * 1000) / 1000;

      let showcaseProgress = 0.45;
      if (showcaseRef.current) {
        const rect = showcaseRef.current.getBoundingClientRect();
        const span = Math.max(1, window.innerHeight + rect.height * 0.6);
        showcaseProgress = Math.round(clamp01((window.innerHeight - rect.top) / span) * 1000) / 1000;
      }

      let splitDrift = 0.5;
      if (splitRef.current) {
        const rect = splitRef.current.getBoundingClientRect();
        splitDrift =
          Math.round(clamp01((window.innerHeight - rect.top) / (window.innerHeight + rect.height)) * 1000) /
          1000;
      }

      setScrollState((prev) =>
        prev.heroDrift === heroDrift &&
        prev.showcaseProgress === showcaseProgress &&
        prev.splitDrift === splitDrift
          ? prev
          : { heroDrift, showcaseProgress, splitDrift }
      );
    }

    function handleScroll() {
      if (!frameId) {
        frameId = window.requestAnimationFrame(measure);
      }
    }

    measure();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  const { heroDrift, showcaseProgress, splitDrift } = scrollState;
  const fanSpread = 0.72 + showcaseProgress * 0.42;
  const heroImageTransform = `scale(${(1.04 + heroDrift * 0.06).toFixed(3)}) translate3d(0, ${Math.round(
    heroDrift * -24
  )}px, 0)`;
  const splitFrameTransform = `translate3d(${Math.round((0.5 - splitDrift) * 20)}px, 0, 0)`;

  useEffect(() => {
    function syncMobileCenter() {
      if (hasCenteredStripRef.current) return;
      if (centerTrackItem(mobileStripRef.current, centerMobileCardRef.current)) {
        hasCenteredStripRef.current = true;
      }
    }

    syncMobileCenter();
    window.addEventListener('resize', syncMobileCenter, { passive: true });
    return () => window.removeEventListener('resize', syncMobileCenter);
  }, []);

  const visibleServices = SERVICES.filter((s) => s.group === activeTab);
  const serviceGridClass =
    activeTab === 'gym' ? 'md:grid-cols-3' : 'md:grid-cols-2';
  const defaultServiceId =
    visibleServices[Math.floor((visibleServices.length - 1) / 2)]?.id;
  const [publicPlans, setPublicPlans] = useState([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState('');
  const mountedRef = useRef(true);

  async function loadPublicPlans({ bypassCache = false } = {}) {
    setPlansLoading(true);
    setPlansError('');
    try {
      const plans = await getPublicPlans(bypassCache ? { bypassCache: true } : {});
      if (!mountedRef.current) return;
      setPublicPlans(Array.isArray(plans) ? plans : []);
    } catch (err) {
      if (!mountedRef.current) return;
      setPublicPlans([]);
      setPlansError(err?.message || 'Unable to load subscription plans from the server right now.');
    } finally {
      if (mountedRef.current) {
        setPlansLoading(false);
      }
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    loadPublicPlans();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let aligned = false;
    function alignServicesTrack() {
      if (aligned) return;
      const targetId = highlightedId || defaultServiceId;
      const cardEl = targetId
        ? document.getElementById(`service-${targetId}`)?.closest('.glow-card')
        : null;
      if (centerTrackItem(servicesTrackRef.current, cardEl, highlightedId ? 'smooth' : 'auto')) {
        aligned = true;
      }
    }

    alignServicesTrack();
    window.addEventListener('resize', alignServicesTrack, { passive: true });
    return () => window.removeEventListener('resize', alignServicesTrack);
  }, [highlightedId, activeTab, defaultServiceId]);

  function selectShowcaseCard(card) {
    setActiveTab(card.group);
    setHighlightedId(card.serviceId);
    document.getElementById('services')?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen bg-[#050507] text-white overflow-x-clip selection:bg-[#F25E18]/35 selection:text-white">
      {/* HERO */}
      <section className="relative overflow-hidden pb-16 sm:pb-24 lg:pb-32">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={heroMotionImg}
            alt="Athlete running in warm amber studio lighting"
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover object-center sm:object-right transition-transform duration-100"
            style={{ transform: heroImageTransform }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(160,44,8,0.88) 0%, rgba(214,68,14,0.5) 45%, rgba(16,8,4,0.22) 100%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(242,94,24,0.25) 0%, rgba(18,8,4,0.12) 55%, #050507 100%)',
            }}
          />
        </div>

        {/* Navigation */}
        <header className="relative z-20 mx-auto max-w-6xl px-4 py-5 sm:px-5 sm:py-6">
          <div className="flex items-center justify-between gap-4">
            <a href="#top" className="flex items-center gap-2.5 text-white">
              <DeadliftMark className="h-7 w-auto" />
              <span className="text-base font-bold tracking-wider uppercase">Deadlift</span>
            </a>

            <nav
              aria-label="Primary"
              className="hidden items-center gap-8 text-sm font-medium text-white/90 md:flex"
            >
              <a href="#showcase" className="transition-colors hover:text-white">
                Overview
              </a>
              <a href="#services" className="transition-colors hover:text-white">
                Services
              </a>
              <a href="#pricing" className="transition-colors hover:text-white">
                Pricing
              </a>
              <a href="#who-its-for" className="transition-colors hover:text-white">
                Who It&apos;s For
              </a>
            </nav>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                aria-label="Toggle navigation menu"
                aria-expanded={mobileNavOpen}
                onClick={() => setMobileNavOpen((open) => !open)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-black/25 text-white backdrop-blur-sm md:hidden"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="h-4 w-4"
                >
                  {mobileNavOpen ? (
                    <path d="M6 6l12 12M18 6L6 18" />
                  ) : (
                    <path d="M4 7h16M4 12h16M4 17h16" />
                  )}
                </svg>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="rounded-full bg-white px-5 py-2 text-sm font-semibold text-[#D9420D] shadow-sm transition-transform hover:scale-[1.03] hover:bg-orange-50 sm:px-6"
              >
                Login
              </button>
            </div>
          </div>

          {mobileNavOpen && (
            <nav
              aria-label="Mobile"
              className="mt-3 space-y-1 rounded-2xl border border-white/15 bg-black/75 p-2.5 backdrop-blur-md md:hidden"
            >
              {[
                { href: '#showcase', label: 'Overview' },
                { href: '#services', label: 'Services' },
                { href: '#pricing', label: 'Pricing' },
                { href: '#who-its-for', label: "Who It's For" },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileNavOpen(false)}
                  className="block rounded-xl px-3.5 py-2 text-sm font-medium text-white/90 hover:bg-white/10 hover:text-white"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          )}
        </header>

        {/* Hero Copy */}
        <div id="top" className="relative z-10 mx-auto max-w-6xl px-4 pt-10 sm:px-5 sm:pt-16 lg:pt-24">
          <div className="max-w-2xl">
            <h1 className="text-[2.25rem] font-semibold tracking-tight leading-[1.06] text-white sm:text-6xl lg:text-7xl">
              Run your gym.
              <br />
              Not your paperwork.
            </h1>

            <p className="mt-4 max-w-lg text-base leading-relaxed text-white/90 sm:mt-5 sm:text-xl">
              Everything your gym needs to run smarter, in one place.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3 sm:mt-8 sm:gap-4">
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex items-center gap-2 rounded-full border border-white/55 bg-black/25 px-6 py-2.5 text-sm font-medium text-white backdrop-blur-sm transition-all hover:bg-white hover:text-[#111114] sm:px-7 sm:py-3 sm:text-base"
              >
                <span>Get Started</span>
                <ArrowRightIcon className="h-4 w-4" />
              </button>
              <a
                href="#services"
                className="px-3 py-2 text-sm font-medium text-white/85 transition-colors hover:text-white sm:text-base"
              >
                Explore services
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 5-CARD SHOWCASE: Swipeable strip on phones, symmetrical arch fan on sm+ */}
      <section
        id="showcase"
        ref={showcaseRef}
        className="relative bg-[#050507] pt-4 pb-16 sm:px-4 sm:pt-6 sm:pb-24 lg:pb-28"
      >
        <div
          ref={mobileStripRef}
          className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory px-4 pb-2 no-scrollbar sm:hidden"
        >
          {FAN_CARDS.map((card) => (
            <button
              type="button"
              ref={card.center ? centerMobileCardRef : undefined}
              key={`mobile-${card.label}`}
              onClick={() => selectShowcaseCard(card)}
              className={`group relative h-60 w-44 shrink-0 snap-center cursor-pointer overflow-hidden rounded-2xl border bg-[#0A0A0D] shadow-xl ${
                card.center ? 'border-[#FF8A4C]/75' : 'border-white/20'
              }`}
            >
              <img
                src={card.image}
                alt={card.alt}
                loading="lazy"
                decoding="async"
                className={`h-full w-full object-cover ${card.imgPosition}`}
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/95 via-black/20 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3 text-center">
                <span className="text-xs font-semibold tracking-wide text-white">
                  {card.label}
                </span>
              </div>
            </button>
          ))}
        </div>

        <div className="hidden sm:flex mx-auto max-w-4xl items-center justify-center sm:-space-x-4 md:-space-x-6 lg:-space-x-7">
          {FAN_CARDS.map((card) => (
            <button
              type="button"
              key={card.label}
              onClick={() => selectShowcaseCard(card)}
              className={`fan-card group relative shrink-0 cursor-pointer overflow-hidden rounded-2xl border bg-[#0A0A0D] shadow-2xl sm:h-52 sm:w-32 md:h-60 md:w-40 lg:h-72 lg:w-52 ${card.z} ${card.dim} ${
                card.center ? 'border-[#FF8A4C]/75' : 'border-white/20'
              }`}
              style={{
                '--fan-rot': `${(card.angle * fanSpread).toFixed(2)}deg`,
                '--fan-y': `${Math.round(card.yOffset * fanSpread)}px`,
                '--fan-scale': card.scale,
              }}
            >
              <img
                src={card.image}
                alt={card.alt}
                loading="lazy"
                decoding="async"
                className={`h-full w-full object-cover ${card.imgPosition} transition-transform duration-700 group-hover:scale-105`}
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/95 via-black/20 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3 text-center lg:p-3.5">
                <span className="text-xs font-semibold tracking-wide text-white lg:text-sm">
                  {card.label}
                </span>
              </div>
            </button>
          ))}
        </div>

        <Reveal delayMs={100}>
          <div className="mx-auto mt-10 max-w-2xl px-4 text-center sm:mt-14">
            <h2 className="text-2xl font-medium tracking-tight text-white sm:text-4xl">
              Your gym operations, finally organized
            </h2>
            <p className="mt-3 text-base text-zinc-400 sm:text-lg">
              Move away from paper registers and scattered spreadsheets.
            </p>
          </div>
        </Reveal>
      </section>

      {/* ORGANIZED LUMINOUS CARD SWITCHER (Fast 1-click workflow groups, zero arrow pagination) */}
      <section id="services" className="border-t border-white/10 bg-[#050507] px-4 py-14 sm:px-5 sm:py-20">
        <div className="mx-auto max-w-5xl space-y-6 sm:space-y-8">
          <Reveal>
            <div className="space-y-5 sm:space-y-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-4xl lg:text-5xl">
                    Built for every gym workflow
                  </h2>
                  <p className="mt-2 text-sm text-zinc-400 sm:text-lg">
                    Switch cleanly between gym desk, finance, and upcoming tools.
                  </p>
                </div>
              </div>

              <div
                role="tablist"
                aria-label="Service categories"
                className="grid grid-cols-1 gap-2 rounded-2xl border border-white/15 bg-[#0D0D12] p-2 md:grid-cols-3"
              >
                {SERVICE_GROUPS.map((tab) => {
                  const active = activeTab === tab.id;
                  const count = SERVICES.filter((s) => s.group === tab.id).length;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={active}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab.id);
                        setHighlightedId(null);
                      }}
                      className={`flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left transition-all ${
                        active
                          ? 'bg-[#F25E18] text-white shadow-[0_8px_20px_-6px_rgba(242,94,24,0.65)]'
                          : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <div>
                        <div className="text-sm font-semibold leading-tight">{tab.label}</div>
                        <div
                          className={`mt-0.5 text-[11px] leading-tight ${
                            active ? 'text-orange-100' : 'text-zinc-400'
                          }`}
                        >
                          {tab.hint}
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          active ? 'bg-black/25 text-white' : 'bg-white/10 text-zinc-300'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Reveal>

          <div
            ref={servicesTrackRef}
            key={activeTab}
            className={`-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 py-2 no-scrollbar md:mx-0 md:grid md:gap-5 md:overflow-visible md:px-0 md:py-0 ${serviceGridClass}`}
          >
            {visibleServices.map((item, idx) => (
              <ServiceGlowCard
                key={item.id}
                item={item}
                variantIdx={idx}
                highlighted={highlightedId === item.id}
                className="w-[78vw] max-w-[300px] shrink-0 snap-center md:w-auto md:max-w-none"
                onAction={() => onNavigate('register')}
              />
            ))}
          </div>
        </div>
      </section>

      {/* PRICING: Live plans loaded from backend /billing/plans */}
      <section id="pricing" className="border-t border-white/10 bg-[#050507] px-4 py-14 sm:px-5 sm:py-20">
        <div className="mx-auto max-w-5xl space-y-8">
          <Reveal>
            <div className="max-w-2xl">
              <span className="inline-flex rounded-full border border-[#F25E18]/40 bg-[#F25E18]/15 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-[#FFB380]">
                Pricing
              </span>
              <h2 className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-4xl lg:text-5xl">
                Simple plans, built to scale cleanly
              </h2>
              <p className="mt-2.5 text-sm text-zinc-400 sm:text-lg">
                Start running every core gym workflow today, with growth automation arriving soon.
              </p>
            </div>
          </Reveal>

          <Reveal delayMs={90}>
            <SubscriptionPlansGrid
              plans={publicPlans}
              loading={plansLoading}
              error={plansError}
              onRetry={() => loadPublicPlans({ bypassCache: true })}
              mode="marketing"
              onSelectBasic={() => onNavigate('register')}
            />
          </Reveal>
        </div>
      </section>

      {/* WARM SAND-AMBER SPLIT BANNER: Who It Is For */}
      <section id="who-its-for" ref={splitRef} className="bg-[#050507] px-4 py-12 sm:px-5 sm:py-16">
        <Reveal>
          <div className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl border border-white/12 bg-[#140C08]">
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 80% 95% at 86% 48%, rgba(231,184,130,0.46) 0%, rgba(242,94,24,0.34) 38%, rgba(20,12,8,0) 74%), linear-gradient(90deg, rgba(16,10,7,0.96) 0%, rgba(28,15,9,0.9) 52%, rgba(54,28,14,0.82) 100%)',
              }}
            />

            <div className="relative z-10 grid grid-cols-1 items-center gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:p-12">
              <div className="lg:col-span-6">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium sm:text-sm">
                  <span className="rounded-full border border-white/40 bg-white/10 px-3.5 py-1 text-white backdrop-blur-sm sm:px-4">
                    Who It&apos;s For
                  </span>
                  <span className="rounded-full bg-white px-3.5 py-1 font-semibold text-[#18120F] sm:px-4">
                    Independent &amp; Multi-Gym
                  </span>
                </div>

                <h2 className="mt-5 text-2xl font-semibold tracking-tight leading-[1.08] text-white sm:mt-6 sm:text-4xl lg:text-5xl">
                  Less administration.
                  <br />
                  More time for fitness.
                </h2>

                <p className="mt-4 text-sm leading-relaxed text-zinc-100 sm:text-lg">
                  Designed for independent gym owners, local fitness centres, and multi-location
                  operators ready for simple digital management.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3 sm:mt-8">
                  <button
                    type="button"
                    onClick={() => onNavigate('register')}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-[#18120F] transition-colors hover:bg-orange-50"
                  >
                    <span>Get Started</span>
                    <ArrowRightIcon className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('login')}
                    className="rounded-full border border-white/50 px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/15"
                  >
                    Sign in
                  </button>
                </div>
              </div>

              <div className="overflow-hidden lg:col-span-6 lg:overflow-visible lg:rotate-1">
                <div
                  className="overflow-hidden rounded-2xl border border-[#E7B882]/35 bg-[#0A0A0D] p-1.5 shadow-2xl transition-transform duration-100 sm:p-2"
                  style={{ transform: splitFrameTransform }}
                >
                  <img
                    src={shotMembersWideImg}
                    alt="Deadlift member directory, statuses, and membership plans view"
                    loading="lazy"
                    decoding="async"
                    className="block w-full rounded-xl object-cover object-top"
                  />
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-white/10 bg-[#050507] px-4 py-8 sm:px-5">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-4 text-sm text-zinc-400">
          <div className="flex items-center gap-2 text-white">
            <DeadliftMark className="h-6 w-auto" />
            <span className="font-semibold tracking-wider uppercase">Deadlift</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <button type="button" onClick={() => onNavigate('login')} className="hover:text-white">
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="hover:text-white"
            >
              Get started
            </button>
            <button type="button" onClick={() => onNavigate('verify')} className="hover:text-white">
              Verify email
            </button>
            <button
              type="button"
              onClick={() => onNavigate('member-login')}
              className="hover:text-white"
            >
              Member Portal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
