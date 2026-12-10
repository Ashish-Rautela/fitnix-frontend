import { useEffect, useRef, useState } from 'react';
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
import {
  BILLING_CACHE_TTL_MS,
  getBillingOverview,
  loadStoredBillingStatus,
  saveStoredBillingStatus,
} from './api/payments.js';
import LockedFeatureOverlay from './components/LockedFeatureOverlay.jsx';
import { AppShell, PageCard } from './components/ui.jsx';
import AccountPage from './pages/AccountPage.jsx';
import AttendancePage from './pages/AttendancePage.jsx';
import BillingPage from './pages/BillingPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import HomePage from './pages/HomePage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import MemberPortalPage from './pages/MemberPortalPage.jsx';
import MembersPage from './pages/MembersPage.jsx';
import OnboardingPage from './pages/OnboardingPage.jsx';
import PasswordResetFlow from './pages/PasswordResetFlow.jsx';
import RegisterFlow from './pages/RegisterFlow.jsx';
import StaffPage from './pages/StaffPage.jsx';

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
  if (path === '/member/check-in') {
    const sp = new URLSearchParams(window.location.search);
    const gymId = (sp.get('gymId') || '').trim();
    const code = (sp.get('code') || '').trim();
    return {
      isCallbackRoute: false,
      initialView: 'member-check-in',
      qrParams: gymId && code ? { gymId, code } : null,
    };
  }
  if (path === '/member') {
    return { isCallbackRoute: false, initialView: 'member-login', qrParams: null };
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

  function requestBillingRefresh() {
    forceBillingRefreshRef.current = true;
    setBillingRefreshTick((t) => t + 1);
  }

  function applySessionExpired() {
    saveStoredSession(null);
    saveStoredActivePage(null);
    saveStoredBillingStatus(null, null);
    setSessionState(null);
    setActivePageState('dashboard');
    setAuthNotice('');
    setAuthError('Your session expired. Please sign in again.');
    setAuthView('login');
  }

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
      <MemberPortalPage
        initialQrParams={authView === 'member-check-in' ? memberQrParams : null}
        onBackHome={() => handleNavigate('home')}
        onGoStaffLogin={() => handleNavigate('login')}
      />
    );
  }

  if (session) {
    if (session.me?.requiresOnboarding) {
      return (
        <OnboardingPage
          session={session}
          onCompleted={(me) => updateSession((prev) => (prev ? { ...prev, me } : prev))}
          onSessionExpired={handleSessionExpired}
          onSignOut={handleSignOut}
        />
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
    const basicPriceInr = basicPlan?.priceInr ?? 499;
    const canManageBilling =
      billingState.data?.canManageBilling ??
      (activeGym?.role === 'OWNER' || activeGym?.role === 'ADMIN');

    return (
      <AppShell
        activePage={activePage}
        onNavigate={selectPage}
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

        {!showLockedOverlay && activePage === 'dashboard' && (
          <DashboardPage
            key={activeGym?.gymId || 'no-gym'}
            idToken={session.tokens.idToken}
            activeGym={activeGym}
            onSessionExpired={handleSessionExpired}
          />
        )}
        {!showLockedOverlay && activePage === 'members' && (
          <MembersPage
            key={activeGym?.gymId || 'no-gym'}
            idToken={session.tokens.idToken}
            activeGym={activeGym}
            onSessionExpired={handleSessionExpired}
          />
        )}
        {!showLockedOverlay && activePage === 'attendance' && (
          <AttendancePage
            key={activeGym?.gymId || 'no-gym'}
            idToken={session.tokens.idToken}
            activeGym={activeGym}
            currentUserId={user?.userId}
            onSessionExpired={handleSessionExpired}
          />
        )}
        {!showLockedOverlay && activePage === 'staff' && (
          <StaffPage
            key={activeGym?.gymId || 'no-gym'}
            idToken={session.tokens.idToken}
            activeGym={activeGym}
            currentUserId={user?.userId}
            gymCurrency={activeGym?.currency || 'USD'}
            onSessionExpired={handleSessionExpired}
          />
        )}
        {activePage === 'billing' && (
          <BillingPage
            key={`billing-${activeGym?.gymId || 'no-gym'}`}
            idToken={session.tokens.idToken}
            activeGym={activeGym}
            billingOverview={billingReadyForActiveGym ? billingState.data : null}
            onBillingUpdated={(data) => {
              const targetGymId = activeGym?.gymId || null;
              if (targetGymId) saveStoredBillingStatus(targetGymId, data);
              setBillingState({ gymId: targetGymId, loading: false, error: '', data });
            }}
            onSessionExpired={handleSessionExpired}
          />
        )}
        {activePage === 'account' && (
          <AccountPage
            session={session}
            billingOverview={billingReadyForActiveGym ? billingState.data : null}
            onOpenBilling={() => selectPage('billing')}
            onSessionUpdate={updateSession}
            onSessionExpired={handleSessionExpired}
          />
        )}
      </AppShell>
    );
  }

  if (authView === 'home') {
    return <HomePage onNavigate={handleNavigate} />;
  }

  if (authView === 'register' || authView === 'verify') {
    return (
      <RegisterFlow
        initialStep={authView}
        initialEmail={prefillEmail}
        onVerified={({ email, message }) => handleBackToLogin(email, message)}
        onBackToLogin={(email) => handleBackToLogin(email)}
      />
    );
  }

  if (authView === 'forgot') {
    return (
      <PasswordResetFlow
        initialEmail={prefillEmail}
        onResetSuccess={({ email, message }) => handleBackToLogin(email, message)}
        onBackToLogin={(email) => handleBackToLogin(email)}
      />
    );
  }

  return (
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
