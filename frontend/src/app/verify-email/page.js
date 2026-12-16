'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { ErrorAlert } from '@/components/ui/States';
import { apiClient } from '@/lib/apiClient';
import { useToast } from '@/context/ToastContext';

function VerifyEmailForm() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const initialToken = searchParams.get('token') || '';

  const [token, setToken] = useState(initialToken);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [verified, setVerified] = useState(false);

  const verify = async (targetToken) => {
    setError('');
    if (!targetToken || targetToken.trim().length < 16) {
      setError('A valid email verification token (16+ characters) is required.');
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post('/auth/verify-email', { token: targetToken.trim() });
      setVerified(true);
      toast.success('Email verified successfully');
    } catch (err) {
      setError(err.message || 'Verification failed');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (initialToken && initialToken.length >= 16) {
      verify(initialToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialToken]);

  return (
    <AuthShell
      title="Verify Your Email"
      subtitle="Enter the verification token sent to your inbox to activate your account"
      footer={
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-brand-600 hover:text-brand-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Login
        </Link>
      }
    >
      <div className="mb-5 flex justify-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF7F2] text-[#078F85]">
          <ShieldCheck className="h-6 w-6" />
        </div>
      </div>

      {verified ? (
        <div className="space-y-4 rounded-xl border border-[#8CE2D6] bg-[#DDF7F2]/60 p-4 text-sm text-[#082B4C]">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#078F85]" />
            <div>
              <p className="font-semibold">Email Verified</p>
              <p className="mt-1 text-xs text-[#172B43]">Your account email is verified and ready.</p>
            </div>
          </div>
          <Link
            href="/dashboard"
            className="inline-block rounded-lg bg-[#08B6A5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#078F85]"
          >
            Go to Dashboard
          </Link>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            verify(token);
          }}
          className="space-y-4"
        >
          <ErrorAlert message={error} />

          <div>
            <label htmlFor="verify-token" className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Verification Token
            </label>
            <input
              id="verify-token"
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste verification token"
              className="mt-1.5 w-full rounded-lg border border-surface-border px-3.5 py-2.5 font-mono text-xs text-ink-primary"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#08B6A5] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85] disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            {submitting ? 'Verifying...' : 'Verify Email'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-canvas" />}>
      <VerifyEmailForm />
    </Suspense>
  );
}
