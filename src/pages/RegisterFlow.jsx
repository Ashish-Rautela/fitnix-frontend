import { useState } from 'react';
import { register, resendVerificationCode, verifyEmail } from '../api/auth.js';
import { Alert, Field, inputClass, PageCard, PasswordInput } from '../components/ui.jsx';

export default function RegisterFlow({
  initialStep = 'register',
  initialEmail = '',
  onVerified,
  onBackToLogin,
}) {
  const [step, setStep] = useState(initialStep);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleRegister(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const { data, message } = await register({ username, email, password });
      if (data?.userConfirmed) {
        onVerified({ email: email.trim(), message: 'Account created. Sign in to continue.' });
        return;
      }
      const dest = data?.codeDeliveryDetails?.destination;
      setNotice(dest ? `Verification code sent to ${dest}.` : message);
      setStep('verify');
    } catch (err) {
      setError(err?.message || 'Unable to create account.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const { message } = await verifyEmail({ email, verificationCode });
      onVerified({ email: email.trim(), message });
    } catch (err) {
      setError(err?.message || 'Unable to verify email.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    if (resending || !email.trim()) {
      if (!email.trim()) setError('Enter your email address first.');
      return;
    }
    setError('');
    setNotice('');
    setResending(true);
    try {
      const { data, message } = await resendVerificationCode({ email });
      const dest = data?.codeDeliveryDetails?.destination;
      setNotice(dest ? `Verification code resent to ${dest}.` : message);
    } catch (err) {
      setError(err?.message || 'Unable to resend verification code.');
    } finally {
      setResending(false);
    }
  }

  return (
    <PageCard
      title={step === 'register' ? 'Create account' : 'Verify email'}
      subtitle={
        step === 'register'
          ? 'Step 1 of 2: create your Fitnix login'
          : 'Enter the 6-digit code sent to your email'
      }
    >
      <Alert type="success">{notice}</Alert>
      <Alert type="error">{error}</Alert>

      {step === 'register' ? (
        <form onSubmit={handleRegister} className="space-y-4">
          <Field
            id="reg-username"
            label="Full name or username"
            hint="2–50 characters (letters, numbers, spaces, . _ -)"
          >
            <input
              id="reg-username"
              name="username"
              type="text"
              autoComplete="name"
              minLength={2}
              maxLength={50}
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ashish Rautela"
              className={inputClass}
            />
          </Field>

          <Field id="reg-email" label="Email">
            <input
              id="reg-email"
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
            id="reg-password"
            name="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            hint="8+ chars with uppercase, lowercase, number, and symbol"
          />

          <PasswordInput
            id="reg-confirm-password"
            name="confirmPassword"
            label="Confirm password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
          />

          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className="w-full rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Creating account...' : 'Create account'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerify} className="space-y-4">
          <Field id="verify-email" label="Email">
            <input
              id="verify-email"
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

          <Field id="verify-code" label="Verification code">
            <input
              id="verify-code"
              name="verificationCode"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              minLength={4}
              maxLength={12}
              required
              value={verificationCode}
              onChange={(e) => setVerificationCode(e.target.value)}
              placeholder="123456"
              className={inputClass}
            />
          </Field>

          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className="w-full rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Verifying...' : 'Verify email'}
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={resending || busy}
            className="w-full rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {resending ? 'Sending...' : 'Resend verification code'}
          </button>
        </form>
      )}

      <div className="mt-5 flex items-center justify-between border-t border-gray-200 pt-4 text-xs text-gray-600">
        <button
          type="button"
          onClick={() => onBackToLogin(email.trim())}
          className="font-medium text-gray-900 hover:underline"
        >
          Back to sign in
        </button>
        {step === 'register' ? (
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
              setStep('verify');
            }}
            className="hover:text-gray-900 hover:underline"
          >
            Already have a code?
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
              setStep('register');
            }}
            className="hover:text-gray-900 hover:underline"
          >
            Create new account
          </button>
        )}
      </div>
    </PageCard>
  );
}
