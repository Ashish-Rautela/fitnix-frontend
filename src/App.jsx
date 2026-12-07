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
import { getBillingOverview } from './api/payments.js';
import { Alert, AppShell, PageCard, primaryBtnClass, secondaryBtnClass } from './components/ui.jsx';
import AccountPage from './pages/AccountPage.jsx';
import AttendancePage from './pages/AttendancePage.jsx';
import BillingPage from './pages/BillingPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import HomePage from './pages/HomePage.jsx';
import LeadsPage from './pages/LeadsPage.jsx';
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
  'leads',
  'staff',
  'billing',
  'account',
]);

const GATED_WORKSPACE_PAGES = new Set([
  'dashboard',
  'members',
  'attendance',
  'leads',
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

  const [billingState, setBillingState] = useState({
    gymId: null,
    loading: false,
    error: '',
    data: null,
  });
  const [billingRefreshTick, setBillingRefreshTick] = useState(0);

  useEffect(() => {
    if (!sessionToken || !activeGymIdForBilling) {
      setBillingState({ gymId: null, loading: false, error: '', data: null });
      return undefined;
    }

    let cancelled = false;
    setBillingState((prev) => ({
      gymId: activeGymIdForBilling,
      loading: true,
      error: '',
      data: prev.gymId === activeGymIdForBilling ? prev.data : null,
    }));

    getBillingOverview(sessionToken, activeGymIdForBilling)
      .then((data) => {
        if (cancelled) return;
        setBillingState({
          gymId: activeGymIdForBilling,
          loading: false,
          error: '',
          data,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) {
          saveStoredSession(null);
          saveStoredActivePage(null);
          setSessionState(null);
          setActivePageState('dashboard');
          setAuthNotice('');
          setAuthError('Your session expired. Please sign in again.');
          setAuthView('login');
          return;
        }
        setBillingState({
          gymId: activeGymIdForBilling,
          loading: false,
          error: err?.message || 'Unable to verify gym subscription status.',
          data: null,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [sessionToken, activeGymIdForBilling, billingRefreshTick]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    function handleSubscriptionRequired() {
      setBillingRefreshTick((t) => t + 1);
    }
    window.addEventListener('fitnix:subscription-required', handleSubscriptionRequired);
    return () => window.removeEventListener('fitnix:subscription-required', handleSubscriptionRequired);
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
          saveStoredSession(null);
          saveStoredActivePage(null);
          setSessionState(null);
          setActivePageState('dashboard');
          setAuthNotice('');
          setAuthError('Your session expired. Please sign in again.');
          setAuthView('login');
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
    updateSession(null);
    saveStoredActivePage(null);
    setActivePageState('dashboard');
    setAuthNotice('');
    setAuthError('Your session expired. Please sign in again.');
    setAuthView('login');
  }

  if (callbackPending) {
    return (
      <PageCard title="Fitnix" subtitle="Completing Google sign-in...">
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
    const showPaywall = Boolean(
      isGatedPage && activeGym?.gymId && billingReadyForActiveGym && billingState.data && !hasActiveSubscription
    );

    return (
      <AppShell
        activePage={activePage}
        onNavigate={selectPage}
        activeGym={activeGym}
        userLabel={userLabel}
        onSignOut={handleSignOut}
      >
        {showBillingLoading && (
          <div className="mx-auto max-w-3xl rounded-2xl border border-white/12 bg-[#111116] p-6 text-sm text-zinc-400">
            Verifying active Fitnix subscription for {activeGym?.gymName || 'your gym'}...
          </div>
        )}

        {showBillingError && (
          <div className="mx-auto max-w-3xl rounded-2xl border border-white/12 bg-[#111116] p-6 space-y-4">
            <Alert type="error">{billingState.error}</Alert>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setBillingRefreshTick((t) => t + 1)}
                className={primaryBtnClass}
              >
                Retry verification
              </button>
              <button
                type="button"
                onClick={() => selectPage('billing')}
                className={secondaryBtnClass}
              >
                Open Billing &amp; Payments
              </button>
              <button
                type="button"
                onClick={() => selectPage('account')}
                className={secondaryBtnClass}
              >
                Gym &amp; Account
              </button>
            </div>
          </div>
        )}

        {showPaywall && (
          <BillingPage
            key={`paywall-${activeGym?.gymId || 'no-gym'}`}
            idToken={session.tokens.idToken}
            activeGym={activeGym}
            billingOverview={billingState.data}
            paywallMode
            blockedPage={activePage}
            onBillingUpdated={(data) =>
              setBillingState({ gymId: activeGym?.gymId || null, loading: false, error: '', data })
            }
            onOpenAccount={() => selectPage('account')}
            onSessionExpired={handleSessionExpired}
          />
        )}

        {!showBillingLoading && !showBillingError && !showPaywall && activePage === 'dashboard' && (
          <DashboardPage
            key={activeGym?.gymId || 'no-gym'}
            idToken={session.tokens.idToken}
            activeGym={activeGym}
            onSessionExpired={handleSessionExpired}
          />
        )}
        {!showBillingLoading && !showBillingError && !showPaywall && activePage === 'members' && (
          <MembersPage
            key={activeGym?.gymId || 'no-gym'}
            idToken={session.tokens.idToken}
            activeGym={activeGym}
            onSessionExpired={handleSessionExpired}
          />
        )}
        {!showBillingLoading && !showBillingError && !showPaywall && activePage === 'attendance' && (
          <AttendancePage
            key={activeGym?.gymId || 'no-gym'}
            idToken={session.tokens.idToken}
            activeGym={activeGym}
            currentUserId={user?.userId}
            onSessionExpired={handleSessionExpired}
          />
        )}
        {!showBillingLoading && !showBillingError && !showPaywall && activePage === 'leads' && (
          <LeadsPage
            key={activeGym?.gymId || 'no-gym'}
            idToken={session.tokens.idToken}
            activeGym={activeGym}
            onSessionExpired={handleSessionExpired}
          />
        )}
        {!showBillingLoading && !showBillingError && !showPaywall && activePage === 'staff' && (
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
            onBillingUpdated={(data) =>
              setBillingState({ gymId: activeGym?.gymId || null, loading: false, error: '', data })
            }
            onOpenAccount={() => selectPage('account')}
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
