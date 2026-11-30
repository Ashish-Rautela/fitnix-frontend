import { useEffect, useState } from 'react';
import { completeGoogleLogin, getCurrentUser, getGoogleLogoutUrl } from './api/auth.js';
import { PageCard } from './components/ui.jsx';
import AccountPage from './pages/AccountPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import OnboardingPage from './pages/OnboardingPage.jsx';
import PasswordResetFlow from './pages/PasswordResetFlow.jsx';
import RegisterFlow from './pages/RegisterFlow.jsx';

// Deduplicates /auth/callback code exchange under React StrictMode's double effect mount.
let activeCallbackSearch = null;
let activeCallbackPromise = null;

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
  // ponytail: state-driven auth views instead of react-router-dom; add a router once multi-page app routes exist.
  const isCallbackRoute =
    typeof window !== 'undefined' && window.location.pathname === '/auth/callback';

  const [session, setSession] = useState(null);
  const [authView, setAuthView] = useState('login');
  const [prefillEmail, setPrefillEmail] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authError, setAuthError] = useState('');
  const [callbackPending, setCallbackPending] = useState(isCallbackRoute);

  useEffect(() => {
    if (!isCallbackRoute) return;

    let cancelled = false;
    runOAuthCallbackOnce(window.location.search)
      .then((nextSession) => {
        if (cancelled) return;
        window.history.replaceState({}, '', '/');
        setSession(nextSession);
        setCallbackPending(false);
      })
      .catch((err) => {
        if (cancelled) return;
        window.history.replaceState({}, '', '/');
        setAuthError(err?.message || 'Google sign-in failed.');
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
  }

  function handleBackToLogin(email = '', notice = '') {
    if (email) setPrefillEmail(email);
    setAuthError('');
    setAuthNotice(notice);
    setAuthView('login');
  }

  function handleSignOut() {
    const source = session?.source;
    setSession(null);
    setAuthNotice('');
    setAuthError('');
    setAuthView('login');

    if (source === 'google') {
      const logoutUrl = getGoogleLogoutUrl();
      if (logoutUrl) {
        window.location.assign(logoutUrl);
      }
    }
  }

  function handleSessionExpired() {
    setSession(null);
    setAuthNotice('');
    setAuthError('Your session expired. Please sign in again.');
    setAuthView('login');
  }

  if (callbackPending) {
    return (
      <PageCard title="Fitnix" subtitle="Completing Google sign-in...">
        <p className="text-sm text-gray-600">Please wait while we load your account.</p>
      </PageCard>
    );
  }

  if (session) {
    if (session.me?.requiresOnboarding) {
      return (
        <OnboardingPage
          session={session}
          onCompleted={(me) => setSession((prev) => (prev ? { ...prev, me } : prev))}
          onSessionExpired={handleSessionExpired}
          onSignOut={handleSignOut}
        />
      );
    }

    return (
      <AccountPage
        session={session}
        onSessionUpdate={setSession}
        onSessionExpired={handleSessionExpired}
        onSignOut={handleSignOut}
      />
    );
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
        setSession(nextSession);
      }}
      onNavigate={handleNavigate}
      initialEmail={prefillEmail}
      initialNotice={authNotice}
      initialError={authError}
    />
  );
}
