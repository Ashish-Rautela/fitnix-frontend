import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  completeGoogleLogin,
  getCurrentUser,
  getGoogleLogoutUrl,
  loadStoredActivePage,
  loadStoredSession,
  SESSION_STORAGE_KEY,
  saveStoredActivePage,
  saveStoredSession,
} from './api/auth.js';
import { getGym, loadStoredGymCurrency, saveStoredGymCurrency } from './api/gym.js';
import {
  BILLING_CACHE_TTL_MS,
  getBillingOverview,
  loadStoredBillingStatus,
  saveStoredBillingStatus,
} from './api/payments.js';
import LockedFeatureOverlay from './components/LockedFeatureOverlay.jsx';
import { AppShell, DeadliftMark, PageCard } from './components/ui.jsx';

const WORKSPACE_PAGE_LOADERS = {
  dashboard: () => import('./pages/DashboardPage.jsx'),
  members: () => import('./pages/MembersPage.jsx'),
  attendance: () => import('./pages/AttendancePage.jsx'),
  staff: () => import('./pages/StaffPage.jsx'),
  billing: () => import('./pages/BillingPage.jsx'),
  account: () => import('./pages/AccountPage.jsx'),
};

const AccountPage = lazy(WORKSPACE_PAGE_LOADERS.account);
const AttendancePage = lazy(WORKSPACE_PAGE_LOADERS.attendance);
const BillingPage = lazy(WORKSPACE_PAGE_LOADERS.billing);
const DashboardPage = lazy(WORKSPACE_PAGE_LOADERS.dashboard);
const MembersPage = lazy(WORKSPACE_PAGE_LOADERS.members);
const StaffPage = lazy(WORKSPACE_PAGE_LOADERS.staff);

const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const LoginPage = lazy(() => import('./pages/LoginPage.jsx'));
const MemberPortalPage = lazy(() => import('./pages/MemberPortalPage.jsx'));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage.jsx'));
const PasswordResetFlow = lazy(() => import('./pages/PasswordResetFlow.jsx'));
const RegisterFlow = lazy(() => import('./pages/RegisterFlow.jsx'));

function prefetchWorkspacePage(pageId) {
  WORKSPACE_PAGE_LOADERS[pageId]?.();
}

function RouteFallback({ inline = false }) {
  if (inline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[45vh] items-center justify-center rounded-2xl border border-white/10 bg-[#111116]/70 p-8"
      >
        <div className="flex items-center gap-3 text-sm text-zinc-400">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-[#F25E18]" />
          <span>Loading view...</span>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#070709] px-4 text-sm text-zinc-400"
    >
      <DeadliftMark className="h-8 w-auto opacity-90" />
      <div className="flex items-center gap-2.5">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/20 border-t-[#F25E18]" />
        <span>Loading Deadlift...</span>
      </div>
    </div>
  );
}

const VALID_WORKSPACE_PAGES = new Set([
  'dashboard',
  'members',
  'attendance',
  'staff',
  'billing',
  'account',
]);

const GATED_WORKSPACE_PAGES = new Set([
  'dashboard',
  'members',
  'attendance',
  'staff',
]);

// Deduplicates /auth/callback code exchange under React StrictMode's double effect mount.
let activeCallbackSearch = null;
let activeCallbackPromise = null;

function detectInitialRoute() {
  if (typeof window === 'undefined') {
    return { isCallbackRoute: false, initialView: 'home', qrParams: null };
  }
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/auth/callback') {
    return { isCallbackRoute: true, initialView: 'home', qrParams: null };
  }
  if (path === '/member/check-in' || path === '/member') {
    const sp = new URLSearchParams(window.location.search);
    const gymId = (sp.get('gymId') || '').trim();
    const code = (sp.get('code') || '').trim();
    const hasQr = Boolean(gymId && code);
    return {
      isCallbackRoute: false,
      initialView: hasQr ? 'member-check-in' : 'member-login',
      qrParams: hasQr ? { gymId, code } : null,
    };
  }
  return { isCallbackRoute: false, initialView: 'home', qrParams: null };
}

function runOAuthCallbackOnce(search) {
  if (activeCallbackSearch !== search || !activeCallbackPromise) {
    activeCallbackSearch = search;
    activeCallbackPromise = (async () => {
      const tokens = await completeGoogleLogin({ search });
      const me = await getCurrentUser(tokens.idToken);
      return { tokens, me, source: 'google' };
    })();
  }
  return activeCallbackPromise;
}

export default function App() {
  // ponytail: state-driven auth & portal views instead of react-router-dom; add a router once full deep-linking is needed.
  const [initialRoute] = useState(detectInitialRoute);
  const isCallbackRoute = initialRoute.isCallbackRoute;

  const [session, setSessionState] = useState(() => (isCallbackRoute ? null : loadStoredSession()));
  const [activePage, setActivePageState] = useState(() =>
    loadStoredActivePage(VALID_WORKSPACE_PAGES, 'dashboard')
  );
  const [authView, setAuthView] = useState(initialRoute.initialView);
  const [memberQrParams] = useState(initialRoute.qrParams);
  const [prefillEmail, setPrefillEmail] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authError, setAuthError] = useState('');
  const [callbackPending, setCallbackPending] = useState(isCallbackRoute);
  const restoredBootTokenRef = useRef(isCallbackRoute ? null : session?.tokens?.idToken || null);

  const sessionToken = session?.tokens?.idToken || null;
  const sessionGyms = session?.me?.gyms || [];
  const activeGymObj =
    sessionGyms.find((g) => g.gymId === session?.me?.user?.defaultGymId) || sessionGyms[0] || null;
  const activeGymIdForBilling = session && !session.me?.requiresOnboarding ? activeGymObj?.gymId || null : null;

  const [billingState, setBillingState] = useState(() => {
    const cached = !isCallbackRoute ? loadStoredBillingStatus(activeGymIdForBilling) : null;
    return cached
      ? { gymId: activeGymIdForBilling, loading: false, error: '', data: cached.data }
      : { gymId: null, loading: false, error: '', data: null };
  });
  const [billingRefreshTick, setBillingRefreshTick] = useState(0);
  const forceBillingRefreshRef = useRef(false);
  const [gymCurrencyState, setGymCurrencyState] = useState(() => ({
    gymId: activeGymIdForBilling,
    currency: !isCallbackRoute ? loadStoredGymCurrency(activeGymIdForBilling) : null,
  }));

  function requestBillingRefresh() {
    forceBillingRefreshRef.current = true;
    setBillingRefreshTick((t) => t + 1);
  }

  function applySessionExpired() {
    saveStoredSession(null);
    saveStoredActivePage(null);
    saveStoredBillingStatus(null, null);
    saveStoredGymCurrency(null, null);
    setSessionState(null);
    setGymCurrencyState({ gymId: null, currency: null });
    setActivePageState('dashboard');
    setAuthNotice('');
    setAuthError('Your session expired. Please sign in again.');
    setAuthView('login');
  }

  useEffect(() => {
    if (!sessionToken || !activeGymIdForBilling) {
      setGymCurrencyState({ gymId: null, currency: null });
      return undefined;
    }
    const cachedCurrency = loadStoredGymCurrency(activeGymIdForBilling);
    setGymCurrencyState({ gymId: activeGymIdForBilling, currency: cachedCurrency });

    let cancelled = false;
    getGym(sessionToken, activeGymIdForBilling)
      .then((data) => {
        if (cancelled) return;
        const nextCurrency = data?.settings?.currency || null;
        if (nextCurrency) {
          saveStoredGymCurrency(activeGymIdForBilling, nextCurrency);
          setGymCurrencyState({ gymId: activeGymIdForBilling, currency: nextCurrency });
        }
      })
      .catch(() => {
        // Ignore transient failure; AccountPage or retry updates settings currency when fetched.
      });

    return () => {
      cancelled = true;
    };
  }, [sessionToken, activeGymIdForBilling]);

  useEffect(() => {
    if (!sessionToken || !activeGymIdForBilling) {
      setBillingState({ gymId: null, loading: false, error: '', data: null });
      return undefined;
    }

    const forceRefresh = forceBillingRefreshRef.current;
    forceBillingRefreshRef.current = false;
    const cached = loadStoredBillingStatus(activeGymIdForBilling);

    if (!forceRefresh && cached?.isFresh) {
      setBillingState({
        gymId: activeGymIdForBilling,
        loading: false,
        error: '',
        data: cached.data,
      });
      const remainingMs = Math.max(1000, BILLING_CACHE_TTL_MS - (Date.now() - cached.fetchedAt));
      const timerId = window.setTimeout(requestBillingRefresh, remainingMs);
      return () => window.clearTimeout(timerId);
    }

    let cancelled = false;
    let timerId = null;
    setBillingState((prev) => ({
      gymId: activeGymIdForBilling,
      loading: true,
      error: '',
      data: prev.gymId === activeGymIdForBilling ? prev.data : cached?.data || null,
    }));

    getBillingOverview(sessionToken, activeGymIdForBilling)
      .then((data) => {
        if (cancelled) return;
        saveStoredBillingStatus(activeGymIdForBilling, data);
        setBillingState({
          gymId: activeGymIdForBilling,
          loading: false,
          error: '',
          data,
        });
        timerId = window.setTimeout(requestBillingRefresh, BILLING_CACHE_TTL_MS);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) {
          applySessionExpired();
          return;
        }
        setBillingState((prev) => ({
          gymId: activeGymIdForBilling,
          loading: false,
          error: err?.message || 'Unable to verify gym subscription status.',
          data: prev.gymId === activeGymIdForBilling ? prev.data : cached?.data || null,
        }));
      });

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [sessionToken, activeGymIdForBilling, billingRefreshTick]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    function handleSubscriptionRequired() {
      requestBillingRefresh();
    }
    window.addEventListener('deadlift:subscription-required', handleSubscriptionRequired);
    return () => window.removeEventListener('deadlift:subscription-required', handleSubscriptionRequired);
  }, []);

  function updateSession(updater) {
    setSessionState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      saveStoredSession(next);
      return next;
    });
  }

  function selectPage(nextPage) {
    const resolved = VALID_WORKSPACE_PAGES.has(nextPage) ? nextPage : 'dashboard';
    setActivePageState(resolved);
    saveStoredActivePage(resolved);
  }

  const currentSessionGyms = session?.me?.gyms || [];
  const currentActiveGymObj =
    currentSessionGyms.find((g) => g.gymId === session?.me?.user?.defaultGymId) ||
    currentSessionGyms[0] ||
    null;
  const currentActiveGymId = currentActiveGymObj?.gymId || null;
  const [visitedTabs, setVisitedTabs] = useState(() => ({
    gymId: currentActiveGymId,
    pages: [activePage],
  }));

  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.gymId !== currentActiveGymId) {
        return { gymId: currentActiveGymId, pages: [activePage] };
      }
      if (prev.pages.includes(activePage)) {
        return prev;
      }
      return { gymId: currentActiveGymId, pages: [...prev.pages, activePage] };
    });
  }, [currentActiveGymId, activePage]);

  useEffect(() => {
    const bootToken = restoredBootTokenRef.current;
    restoredBootTokenRef.current = null;
    if (!bootToken) return undefined;

    let cancelled = false;
    getCurrentUser(bootToken)
      .then((me) => {
        if (cancelled) return;
        updateSession((prev) => (prev ? { ...prev, me } : prev));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) {
          applySessionExpired();
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    function handleStorage(event) {
      if (event.key !== SESSION_STORAGE_KEY) return;
      if (!event.newValue) {
        setSessionState(null);
        setActivePageState('dashboard');
      } else {
        setSessionState(loadStoredSession());
      }
    }
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  useEffect(() => {
    if (!isCallbackRoute) return;

    let cancelled = false;
    runOAuthCallbackOnce(window.location.search)
      .then((nextSession) => {
        if (cancelled) return;
        window.history.replaceState({}, '', '/');
        updateSession(nextSession);
        selectPage('dashboard');
        setCallbackPending(false);
      })
      .catch((err) => {
        if (cancelled) return;
        window.history.replaceState({}, '', '/');
        setAuthError(err?.message || 'Google sign-in failed.');
        setAuthView('login');
        setCallbackPending(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isCallbackRoute]);

  function handleNavigate(nextView, { email = '' } = {}) {
    if (email) setPrefillEmail(email);
    setAuthNotice('');
    setAuthError('');
    setAuthView(nextView);
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      if (nextView === 'member-login' && path !== '/member') {
        window.history.replaceState({}, '', '/member');
      } else if (
        nextView !== 'member-login' &&
        nextView !== 'member-check-in' &&
        path.startsWith('/member')
      ) {
        window.history.replaceState({}, '', '/');
      }
    }
  }

  function handleBackToLogin(email = '', notice = '') {
    if (email) setPrefillEmail(email);
    setAuthError('');
    setAuthNotice(notice);
    setAuthView('login');
  }

  function handleSignOut() {
    const source = session?.source;
    updateSession(null);
    saveStoredActivePage(null);
    saveStoredBillingStatus(null, null);
    saveStoredGymCurrency(null, null);
    setGymCurrencyState({ gymId: null, currency: null });
    setActivePageState('dashboard');
    setAuthNotice('');
    setAuthError('');
    setAuthView('home');

    if (source === 'google') {
      const logoutUrl = getGoogleLogoutUrl();
      if (logoutUrl) {
        window.location.assign(logoutUrl);
      }
    }
  }

  function handleSessionExpired() {
    applySessionExpired();
  }

  if (callbackPending) {
    return (
      <PageCard title="Deadlift" subtitle="Completing Google sign-in...">
        <p className="text-sm text-zinc-400">Please wait while we load your account.</p>
      </PageCard>
    );
  }

  if (authView === 'member-login' || authView === 'member-check-in') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <MemberPortalPage
          initialQrParams={authView === 'member-check-in' ? memberQrParams : null}
          onBackHome={() => handleNavigate('home')}
          onGoStaffLogin={() => handleNavigate('login')}
        />
      </Suspense>
    );
  }

  if (session) {
    if (session.me?.requiresOnboarding) {
      return (
        <Suspense fallback={<RouteFallback />}>
          <OnboardingPage
            session={session}
            onCompleted={(me, onboardingCurrency) => {
              const newGymId = me?.user?.defaultGymId || me?.gyms?.[0]?.gymId;
              if (newGymId && onboardingCurrency) {
                saveStoredGymCurrency(newGymId, onboardingCurrency);
                setGymCurrencyState({ gymId: newGymId, currency: onboardingCurrency });
              }
              updateSession((prev) => (prev ? { ...prev, me } : prev));
            }}
            onSessionExpired={handleSessionExpired}
            onSignOut={handleSignOut}
          />
        </Suspense>
      );
    }

    const user = session.me?.user;
    const gyms = session.me?.gyms || [];
    const activeGym = gyms.find((g) => g.gymId === user?.defaultGymId) || gyms[0] || null;
    const userLabel = user?.email || user?.username || user?.userId;
    const isGatedPage = GATED_WORKSPACE_PAGES.has(activePage);
    const billingReadyForActiveGym = Boolean(
      activeGym?.gymId && billingState.gymId === activeGym.gymId
    );
    const hasActiveSubscription = Boolean(
      billingReadyForActiveGym && billingState.data?.subscription?.hasActiveAccess
    );
    const showBillingLoading = Boolean(
      isGatedPage && activeGym?.gymId && (!billingReadyForActiveGym || (billingState.loading && !billingState.data))
    );
    const showBillingError = Boolean(
      isGatedPage && activeGym?.gymId && billingReadyForActiveGym && !billingState.loading && billingState.error && !billingState.data
    );
    const showLockedOverlay = Boolean(
      isGatedPage && activeGym?.gymId && (showBillingLoading || showBillingError || (billingReadyForActiveGym && billingState.data && !hasActiveSubscription))
    );
    const basicPlan = billingState.data?.plans?.find((p) => p.planCode === 'BASIC');
    const basicPriceInr = basicPlan?.priceInr ?? null;
    const canManageBilling =
      billingState.data?.canManageBilling ??
      (activeGym?.role === 'OWNER' || activeGym?.role === 'ADMIN');
    const resolvedGymCurrency =
      (gymCurrencyState.gymId === activeGym?.gymId ? gymCurrencyState.currency : null) ||
      loadStoredGymCurrency(activeGym?.gymId) ||
      activeGym?.currency ||
      'INR';

    return (
      <AppShell
        activePage={activePage}
        onNavigate={selectPage}
        onPrefetchPage={prefetchWorkspacePage}
        activeGym={activeGym}
        userLabel={userLabel}
        lockedPages={
          activeGym?.gymId && billingReadyForActiveGym && !hasActiveSubscription
            ? GATED_WORKSPACE_PAGES
            : null
        }
        onSignOut={handleSignOut}
      >
        {showLockedOverlay && (
          <LockedFeatureOverlay
            page={activePage}
            activeGym={activeGym}
            basicPriceInr={basicPriceInr}
            canManageBilling={canManageBilling}
            loading={showBillingLoading}
            error={showBillingError ? billingState.error : ''}
            onOpenBilling={() => selectPage('billing')}
            onRefresh={requestBillingRefresh}
          />
        )}

        <Suspense fallback={<RouteFallback inline />}>
          {(() => {
            const gymKey = activeGym?.gymId || 'no-gym';
            const mountedSet =
              visitedTabs.gymId === gymKey ? new Set(visitedTabs.pages) : new Set([activePage]);
            const canMountTab = (pageId) =>
              mountedSet.has(pageId) || activePage === pageId;

            return (
              <>
                {!showLockedOverlay && hasActiveSubscription && canMountTab('dashboard') && (
                  <div className={activePage === 'dashboard' ? undefined : 'hidden'}>
                    <DashboardPage
                      key={gymKey}
                      idToken={session.tokens.idToken}
                      activeGym={activeGym}
                      gymCurrency={resolvedGymCurrency}
                      onSessionExpired={handleSessionExpired}
                    />
                  </div>
                )}
                {!showLockedOverlay && hasActiveSubscription && canMountTab('members') && (
                  <div className={activePage === 'members' ? undefined : 'hidden'}>
                    <MembersPage
                      key={gymKey}
                      idToken={session.tokens.idToken}
                      activeGym={activeGym}
                      gymCurrency={resolvedGymCurrency}
                      onSessionExpired={handleSessionExpired}
                    />
                  </div>
                )}
                {!showLockedOverlay && hasActiveSubscription && canMountTab('attendance') && (
                  <div className={activePage === 'attendance' ? undefined : 'hidden'}>
                    <AttendancePage
                      key={gymKey}
                      idToken={session.tokens.idToken}
                      activeGym={activeGym}
                      currentUserId={user?.userId}
                      isActive={activePage === 'attendance'}
                      onSessionExpired={handleSessionExpired}
                    />
                  </div>
                )}
                {!showLockedOverlay && hasActiveSubscription && canMountTab('staff') && (
                  <div className={activePage === 'staff' ? undefined : 'hidden'}>
                    <StaffPage
                      key={gymKey}
                      idToken={session.tokens.idToken}
                      activeGym={activeGym}
                      currentUserId={user?.userId}
                      gymCurrency={resolvedGymCurrency}
                      onSessionExpired={handleSessionExpired}
                    />
                  </div>
                )}
                {canMountTab('billing') && (
                  <div className={activePage === 'billing' ? undefined : 'hidden'}>
                    <BillingPage
                      key={`billing-${gymKey}`}
                      idToken={session.tokens.idToken}
                      activeGym={activeGym}
                      gymCurrency={resolvedGymCurrency}
                      billingOverview={billingReadyForActiveGym ? billingState.data : null}
                      onBillingUpdated={(data) => {
                        const targetGymId = activeGym?.gymId || null;
                        if (targetGymId) saveStoredBillingStatus(targetGymId, data);
                        setBillingState({ gymId: targetGymId, loading: false, error: '', data });
                      }}
                      onSessionExpired={handleSessionExpired}
                    />
                  </div>
                )}
                {canMountTab('account') && (
                  <div className={activePage === 'account' ? undefined : 'hidden'}>
                    <AccountPage
                      key={`account-${gymKey}`}
                      session={session}
                      billingOverview={billingReadyForActiveGym ? billingState.data : null}
                      isActive={activePage === 'account'}
                      onOpenBilling={() => selectPage('billing')}
                      onGymSettingsUpdated={(settings) => {
                        if (settings?.gymId && settings?.currency) {
                          saveStoredGymCurrency(settings.gymId, settings.currency);
                          if (settings.gymId === activeGym?.gymId) {
                            setGymCurrencyState({ gymId: settings.gymId, currency: settings.currency });
                          }
                        }
                      }}
                      onSessionUpdate={updateSession}
                      onSessionExpired={handleSessionExpired}
                    />
                  </div>
                )}
              </>
            );
          })()}
        </Suspense>
      </AppShell>
    );
  }

  let publicView = null;
  if (authView === 'home') {
    publicView = <HomePage onNavigate={handleNavigate} />;
  } else if (authView === 'register' || authView === 'verify') {
    publicView = (
      <RegisterFlow
        initialStep={authView}
        initialEmail={prefillEmail}
        onVerified={({ email, message }) => handleBackToLogin(email, message)}
        onBackToLogin={(email) => handleBackToLogin(email)}
      />
    );
  } else if (authView === 'forgot') {
    publicView = (
      <PasswordResetFlow
        initialEmail={prefillEmail}
        onResetSuccess={({ email, message }) => handleBackToLogin(email, message)}
        onBackToLogin={(email) => handleBackToLogin(email)}
      />
    );
  } else {
    publicView = (
      <LoginPage
        onLoginSuccess={(nextSession) => {
          setAuthNotice('');
          setAuthError('');
          selectPage('dashboard');
          updateSession(nextSession);
        }}
        onNavigate={handleNavigate}
        initialEmail={prefillEmail}
        initialNotice={authNotice}
        initialError={authError}
      />
    );
  }

  return <Suspense fallback={<RouteFallback />}>{publicView}</Suspense>;
}
