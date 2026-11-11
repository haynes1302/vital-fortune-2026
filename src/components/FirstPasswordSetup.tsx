import React, { useState } from 'react';
import { adminFetch } from '../utils/adminFetch';

interface Props {
  onCompleted: () => void;
  onLogout: () => Promise<void>;
}

export const FirstPasswordSetup: React.FC<Props> = ({
  onCompleted,
  onLogout,
}) => {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError(null);

    if (password.length < 12 || password.length > 128) {
      setError('Password must contain 12 to 128 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const response = await adminFetch(
        '/api/auth/complete-password-setup',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        }
      );

      const result = await response.json().catch(() => null);

      if (!response.ok || result?.success !== true ||
          result?.completed !== true) {
        setError(result?.outcomeUnknown
          ? 'Password update outcome is uncertain. Do not retry yet; contact Admin.'
          : result?.message || result?.error ||
            'Unable to complete password setup.');
        return;
      }

      setPassword('');
      setConfirm('');
      onCompleted();
    } catch {
      setError(
        'Connection interrupted. Password setup outcome is unknown. ' +
        'Please contact Admin before retrying.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-slate-900 border border-amber-500/30 rounded-3xl p-8 shadow-2xl">
        <div className="text-center mb-7">
          <div className="text-xs uppercase tracking-widest text-amber-300 mb-3">
            Secure Access Portal
          </div>
          <h1 className="text-2xl font-bold text-amber-300">
            Set Your Password
          </h1>
          <p className="text-slate-400 text-sm mt-3">
            After verifying your email, create a password to activate your account.
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-5 p-3 rounded-xl bg-rose-950 border border-rose-500/40 text-rose-200 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-sm mb-2">New Password</label>
            <input type="password" autoComplete="new-password"
              value={password} onChange={e => setPassword(e.target.value)}
              minLength={12} maxLength={128} required
              disabled={loading}
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>

          <div>
            <label className="block text-sm mb-2">Confirm Password</label>
            <input type="password" autoComplete="new-password"
              value={confirm} onChange={e => setConfirm(e.target.value)}
              minLength={12} maxLength={128} required
              disabled={loading}
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>

          <button type="submit" disabled={loading}
            className="w-full p-3 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-bold disabled:opacity-50">
            {loading ? 'Saving...' : 'Set Password & Continue'}
          </button>
        </form>

        <button type="button" onClick={() => void onLogout()}
          className="block mx-auto mt-6 text-sm text-slate-400 underline">
          Sign Out
        </button>
      </div>
    </div>
  );
};
