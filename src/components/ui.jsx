import { useState } from 'react';

export const inputClass =
  'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none';

export function PageCard({ title, subtitle, maxWidth = 'max-w-sm', headerRight, children }) {
  return (
    <main className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className={`w-full ${maxWidth} bg-white border border-gray-200 rounded-lg p-6`}>
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-gray-600">{subtitle}</p>}
          </div>
          {headerRight}
        </div>
        {children}
      </div>
    </main>
  );
}

export function Alert({ type = 'error', children, action }) {
  if (!children) return null;
  const styles =
    type === 'success'
      ? 'border-green-200 bg-green-50 text-green-800'
      : 'border-red-200 bg-red-50 text-red-700';
  return (
    <div role="alert" className={`mb-4 rounded-md border px-3 py-2 text-sm ${styles}`}>
      <p>{children}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Field({ id, label, hint, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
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
  hint,
  required = true,
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="block text-sm font-medium text-gray-700">
          {label}
        </label>
        <button
          type="button"
          onClick={() => setShow((prev) => !prev)}
          className="text-xs text-gray-600 hover:text-gray-900"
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
        value={value}
        onChange={onChange}
        placeholder="••••••••"
        className={inputClass}
      />
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}
