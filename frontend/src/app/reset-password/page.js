'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { ErrorAlert } from '@/components/ui/States';
import { apiClient } from '@/lib/apiClient';
import { useToast } from '@/context/ToastContext';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();

  const [token, setToken] = useState(searchParams.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const checks = [
    { label: 'At least 8 characters', ok: newPassword.length >= 8 },
    { label: 'One uppercase letter', ok: /[A-Z]/.test(newPassword) },
    { label: 'One lowercase letter', ok: /[a-z]/.test(newPassword) },
    { label: 'One number', ok: /[0-9]/.test(newPassword) },
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (token.trim().length < 16) {
      setError('A valid reset token is required.');
      return;
    }
    if (!checks.every((c) => c.ok)) {
      setError('Password must be 8+ chars with uppercase, lowercase, and a number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.post('/auth/reset-password', {
        token: token.trim(),
        newPassword,
      });
      setSuccess(true);
      toast.success('Password reset complete');
      setTimeout(() => router.replace('/login'), 1800);
    } catch (err) {
      setError(err.message || 'Unable to reset password');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Reset Your Password"
      subtitle="Create a strong new password for your ExportMate account"
      footer={
        <Link href="/login" className="font-semibold text-brand-600 hover:text-brand-700">
          Return to Sign In
        </Link>
      }
    >
      <div className="mb-5 flex justify-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF7F2] text-[#078F85]">
          <KeyRound className="h-6 w-6" />
        </div>
      </div>

      {success ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#8CE2D6] bg-[#DDF7F2]/60 p-4 text-sm text-[#082B4C]">
          <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#078F85]" />
          <div>
            <p className="font-semibold">Password updated</p>
            <p className="mt-0.5 text-xs">Redirecting to login...</p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorAlert message={error} />

          <div>
            <label htmlFor="reset-token" className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Reset Token
            </label>
            <input
              id="reset-token"
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste reset token"
              className="mt-1.5 w-full rounded-lg border border-surface-border px-3.5 py-2.5 font-mono text-xs text-ink-primary"
            />
          </div>

          <div>
            <label htmlFor="reset-password" className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              New Password
            </label>
            <input
              id="reset-password"
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 chars, upper, lower & number"
              className="mt-1.5 w-full rounded-lg border border-surface-border px-3.5 py-2.5 text-sm text-ink-primary"
            />
          </div>

          <div>
            <label htmlFor="reset-confirm" className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Confirm New Password
            </label>
            <input
              id="reset-confirm"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat password"
              className="mt-1.5 w-full rounded-lg border border-surface-border px-3.5 py-2.5 text-sm text-ink-primary"
            />
          </div>

          <ul className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
            {checks.map((c) => (
              <li
                key={c.label}
                className={`flex items-center gap-1.5 ${
                  c.ok ? 'font-semibold text-[#078F85]' : 'text-ink-secondary'
                }`}
              >
                <Check className={`h-3.5 w-3.5 ${c.ok ? 'text-[#08B6A5]' : 'text-slate-300'}`} />
                {c.label}
              </li>
            ))}
          </ul>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#08B6A5] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85] disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            {submitting ? 'Updating password...' : 'Reset Password'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-canvas" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
