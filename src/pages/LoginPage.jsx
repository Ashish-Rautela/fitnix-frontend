import { useState } from 'react';
import { getCurrentUser, login, startGoogleLogin } from '../api/auth.js';
import { Alert, Field, inputClass, PageCard, PasswordInput } from '../components/ui.jsx';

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
    <PageCard title="Fitnix" subtitle="Sign in to your account">
      <Alert type="success">{!error ? initialNotice : ''}</Alert>
      <Alert
        type="error"
        action={
          unverifiedEmail && (
            <button
              type="button"
              onClick={() => onNavigate('verify', { email: email.trim() })}
              className="text-xs font-medium underline hover:text-red-900"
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
            className="text-xs text-gray-600 hover:text-gray-900"
          >
            Forgot password?
          </button>
        </div>

        <button
          type="submit"
          disabled={submitting}
          aria-busy={submitting}
          className="w-full rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-gray-200" />
        <span className="text-xs text-gray-500">or</span>
        <div className="h-px flex-1 bg-gray-200" />
      </div>

      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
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

      <div className="mt-5 flex items-center justify-between border-t border-gray-200 pt-4 text-xs text-gray-600">
        <button
          type="button"
          onClick={() => onNavigate('register', { email: email.trim() })}
          className="font-medium text-gray-900 hover:underline"
        >
          Create account
        </button>
        <button
          type="button"
          onClick={() => onNavigate('verify', { email: email.trim() })}
          className="hover:text-gray-900 hover:underline"
        >
          Verify email
        </button>
      </div>
    </PageCard>
  );
}
