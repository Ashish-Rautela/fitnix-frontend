import { useState } from 'react';
import { getCurrentUser, login, startGoogleLogin } from '../api/auth.js';
import {
  Alert,
  Field,
  inputClass,
  PageCard,
  PasswordInput,
  primaryBtnClass,
} from '../components/ui.jsx';

export default function LoginPage({
  onLoginSuccess,
  onNavigate,
  initialEmail = '',
  initialNotice = '',
  initialError = '',
}) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(initialError);
  const [unverifiedEmail, setUnverifiedEmail] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    setError('');
    setUnverifiedEmail(false);
    setSubmitting(true);
    try {
      const tokens = await login({ email, password });
      const me = await getCurrentUser(tokens.idToken);
      onLoginSuccess({ tokens, me, source: 'password' });
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Please try again.');
      setUnverifiedEmail(err?.code === 'UNVERIFIED_EMAIL');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleLogin() {
    setError('');
    setUnverifiedEmail(false);
    try {
      await startGoogleLogin();
    } catch (err) {
      setError(err?.message || 'Unable to start Google sign-in.');
    }
  }

  return (
    <PageCard
      title="Deadlift"
      subtitle="Sign in to your account"
      headerRight={
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="text-xs font-medium text-zinc-400 hover:text-white"
        >
          Home
        </button>
      }
    >
      <Alert type="success">{!error ? initialNotice : ''}</Alert>
      <Alert
        type="error"
        action={
          unverifiedEmail && (
            <button
              type="button"
              onClick={() => onNavigate('verify', { email: email.trim() })}
              className="text-xs font-medium underline hover:text-white"
            >
              Verify email now
            </button>
          )
        }
      >
        {error}
      </Alert>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Field id="login-email" label="Email">
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
        </Field>

        <PasswordInput
          id="login-password"
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onNavigate('forgot', { email: email.trim() })}
            className="text-xs text-zinc-400 hover:text-white"
          >
            Forgot password?
          </button>
        </div>

        <button
          type="submit"
          disabled={submitting}
          aria-busy={submitting}
          className={`w-full py-2.5 text-sm ${primaryBtnClass}`}
        >
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-white/10" />
        <span className="text-xs text-zinc-500">or</span>
        <div className="h-px flex-1 bg-white/10" />
      </div>

      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        Continue with Google
      </button>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-zinc-400">
        <button
          type="button"
          onClick={() => onNavigate('register', { email: email.trim() })}
          className="font-medium text-[#FF8A4C] hover:underline"
        >
          Create account
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('member-login')}
            className="hover:text-white hover:underline"
          >
            Member Portal
          </button>
          <button
            type="button"
            onClick={() => onNavigate('verify', { email: email.trim() })}
            className="hover:text-white hover:underline"
          >
            Verify email
          </button>
        </div>
      </div>
    </PageCard>
  );
}
