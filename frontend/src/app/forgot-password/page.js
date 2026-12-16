'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { ErrorAlert } from '@/components/ui/States';
import { apiClient } from '@/lib/apiClient';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sentMessage, setSentMessage] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSentMessage('');
    setSubmitting(true);
    try {
      const res = await apiClient.post('/auth/forgot-password', { email: email.trim() });
      setSentMessage(
        res?.message ||
          'If an account matches this email, password reset instructions have been issued.'
      );
    } catch (err) {
      setError(err.message || 'Unable to process request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Forgot Your Password?"
      subtitle="No worries! Enter your email and we will issue a password reset link."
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
          <Mail className="h-6 w-6" />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorAlert message={error} />

        {sentMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#8CE2D6] bg-[#DDF7F2]/60 p-3.5 text-xs text-[#082B4C]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#078F85]" />
            <div>
              <p className="font-semibold">{sentMessage}</p>
              <Link href="/reset-password" className="mt-1 inline-block font-semibold text-[#078F85] underline">
                Have your reset token? Enter it here
              </Link>
            </div>
          </div>
        )}

        <div>
          <label htmlFor="forgot-email" className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            Email Address
          </label>
          <input
            id="forgot-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="mt-1.5 w-full rounded-lg border border-surface-border px-3.5 py-2.5 text-sm text-ink-primary"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#08B6A5] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85] disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
          {submitting ? 'Sending...' : 'Send Reset Link'}
        </button>
      </form>
    </AuthShell>
  );
}
