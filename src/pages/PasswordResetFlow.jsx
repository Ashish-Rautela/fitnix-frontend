import { useState } from 'react';
import { forgotPassword, resetPassword } from '../api/auth.js';
import { Alert, Field, inputClass, PageCard, PasswordInput } from '../components/ui.jsx';

export default function PasswordResetFlow({ initialEmail = '', onResetSuccess, onBackToLogin }) {
  const [step, setStep] = useState('forgot');
  const [email, setEmail] = useState(initialEmail);
  const [confirmationCode, setConfirmationCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleRequestCode(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const { message } = await forgotPassword({ email });
      setNotice(message);
      setStep('reset');
    } catch (err) {
      setError(err?.message || 'Unable to send reset code.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const { message } = await resetPassword({ email, confirmationCode, newPassword });
      onResetSuccess({ email: email.trim(), message });
    } catch (err) {
      setError(err?.message || 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageCard
      title={step === 'forgot' ? 'Forgot password' : 'Reset password'}
      subtitle={
        step === 'forgot'
          ? 'We will email you a password reset code'
          : 'Enter your reset code and choose a new password'
      }
    >
      <Alert type="success">{notice}</Alert>
      <Alert type="error">{error}</Alert>

      {step === 'forgot' ? (
        <form onSubmit={handleRequestCode} className="space-y-4">
          <Field id="forgot-email" label="Email">
            <input
              id="forgot-email"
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

          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className="w-full rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Sending code...' : 'Send reset code'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleReset} className="space-y-4">
          <Field id="reset-email" label="Email">
            <input
              id="reset-email"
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

          <Field id="reset-code" label="Reset code">
            <input
              id="reset-code"
              name="confirmationCode"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              minLength={4}
              maxLength={12}
              required
              value={confirmationCode}
              onChange={(e) => setConfirmationCode(e.target.value)}
              placeholder="654321"
              className={inputClass}
            />
          </Field>

          <PasswordInput
            id="reset-new-password"
            name="newPassword"
            label="New password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            hint="8+ chars with uppercase, lowercase, number, and symbol"
          />

          <PasswordInput
            id="reset-confirm-password"
            name="confirmPassword"
            label="Confirm new password"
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
            {busy ? 'Updating password...' : 'Reset password'}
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
        {step === 'forgot' ? (
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
              setStep('reset');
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
              setStep('forgot');
            }}
            className="hover:text-gray-900 hover:underline"
          >
            Request new code
          </button>
        )}
      </div>
    </PageCard>
  );
}
