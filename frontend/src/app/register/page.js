'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, CheckCircle2, Eye, EyeOff, Loader2, UserPlus } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { ErrorAlert } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';

export default function RegisterPage() {
  const toast = useToast();
  const { register, refreshSession } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [registeredInfo, setRegisteredInfo] = useState(null);

  const checks = [
    { label: 'At least 8 characters', ok: password.length >= 8 },
    { label: 'One uppercase letter', ok: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', ok: /[a-z]/.test(password) },
    { label: 'One number', ok: /[0-9]/.test(password) },
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (name.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!checks.every((c) => c.ok)) {
      setError('Password must be 8+ chars with uppercase, lowercase, and a number.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await register({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      await refreshSession();
      toast.success('Account created successfully. Please sign in.');
      setRegisteredInfo(data);
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Create Your Account"
      subtitle="Join ExportMate AI and simplify your international export business"
      heroTitle="Onboard Your Export Operations Team"
      heroDescription="Create a tenant-isolated workspace for Buyers, Enquiries, Quotations, Orders, Shipments, and AI Document Extraction."
      footer={
        <span>
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-brand-600 hover:text-brand-700">
            Sign in
          </Link>
        </span>
      }
    >
      {registeredInfo ? (
        <div className="space-y-4 rounded-xl border border-[#8CE2D6] bg-[#DDF7F2]/60 p-4 text-sm text-[#082B4C]">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#078F85]" />
            <div>
              <p className="font-semibold">Registration Complete</p>
              <p className="mt-1 text-xs text-[#172B43]">
                Please verify your email address if verification is enabled, or sign in to create your company workspace.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/login"
              className="rounded-lg bg-[#08B6A5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#078F85]"
            >
              Sign In
            </Link>
            <Link
              href="/verify-email"
              className="rounded-lg border border-surface-border bg-white px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-canvas"
            >
              Verify Email
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorAlert message={error} />

          <div>
            <label htmlFor="reg-name" className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Aarav Mehta"
              className="mt-1.5 w-full rounded-lg border border-surface-border px-3.5 py-2.5 text-sm text-ink-primary"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Work Email
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="aarav@company.com"
              className="mt-1.5 w-full rounded-lg border border-surface-border px-3.5 py-2.5 text-sm text-ink-primary"
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, upper, lower & number"
                className="w-full rounded-lg border border-surface-border py-2.5 pl-3.5 pr-10 text-sm text-ink-primary"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-secondary hover:text-ink-primary"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="reg-confirm" className="block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Confirm Password
            </label>
            <input
              id="reg-confirm"
              type={showPassword ? 'text' : 'password'}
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
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            {submitting ? 'Creating account...' : 'Create Account'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
