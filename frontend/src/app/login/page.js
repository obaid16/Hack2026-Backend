'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Building2, Eye, EyeOff, Loader2, Lock, Mail, Sparkles } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { ErrorAlert } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { DEMO_ACCOUNT } from '@/lib/demoWorkspace';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { authenticated, login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState('');

  const nextUrl = searchParams.get('next') || '/dashboard';

  useEffect(() => {
    if (authenticated) {
      router.replace(nextUrl);
    }
  }, [authenticated, nextUrl, router]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }

    setSubmitting(true);
    try {
      await login({ email: email.trim(), password, rememberMe });
      toast.success('Signed in to ExportMate AI');
      router.replace(nextUrl);
    } catch (err) {
      setError(err.message || 'Invalid credentials');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLaunchDemo = async () => {
    setError('');
    setEmail(DEMO_ACCOUNT.email);
    setPassword(DEMO_ACCOUNT.password);
    setDemoLoading(true);
    try {
      await login({
        email: DEMO_ACCOUNT.email,
        password: DEMO_ACCOUNT.password,
        rememberMe: true,
      });
      toast.success(`Signed into ${DEMO_ACCOUNT.companyName} demo workspace`);
      router.replace(nextUrl);
    } catch (err) {
      setError(err.message || 'Unable to launch demo workspace');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleFillOnly = () => {
    setEmail(DEMO_ACCOUNT.email);
    setPassword(DEMO_ACCOUNT.password);
    setError('');
    toast.info('Demo exporter credentials loaded.');
  };

  return (
    <AuthShell
      title="Welcome Back 👋"
      subtitle="Sign in to your ExportMate AI account"
      footer={
        <span>
          Don&apos;t have an account?{' '}
          <Link href="/register" className="font-semibold text-[#08B6A5] hover:text-[#078F85]">
            Create Account
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorAlert message={error} />

        <div>
          <label
            htmlFor="login-email"
            className="block text-xs font-semibold text-[#172B43]"
          >
            Email Address
          </label>
          <div className="relative mt-1.5">
            <Mail
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]"
              aria-hidden="true"
            />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              className="w-full rounded-lg border border-[#E5EDF2] bg-white py-2.5 pl-10 pr-3.5 text-sm text-[#172B43] placeholder:text-[#718096]/75 focus:border-[#08B6A5] focus:outline-none focus:ring-2 focus:ring-[#08B6A5]/20"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="block text-xs font-semibold text-[#172B43]"
          >
            Password
          </label>
          <div className="relative mt-1.5">
            <Lock
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]"
              aria-hidden="true"
            />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-lg border border-[#E5EDF2] bg-white py-2.5 pl-10 pr-10 text-sm text-[#172B43] placeholder:text-[#718096]/75 focus:border-[#08B6A5] focus:outline-none focus:ring-2 focus:ring-[#08B6A5]/20"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#718096] hover:text-[#172B43]"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-0.5 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[#172B43]">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#08B6A5] focus:ring-[#08B6A5]"
            />
            Remember me
          </label>

          <Link
            href="/forgot-password"
            className="font-semibold text-[#08B6A5] hover:text-[#078F85]"
          >
            Forgot Password?
          </Link>
        </div>

        <button
          type="submit"
          disabled={submitting || demoLoading}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#08B6A5] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Signing in...
            </>
          ) : (
            <>
              Sign In
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>

        <div className="relative py-2">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-[#E5EDF2]" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-white px-2.5 text-[#718096]">or explore live demo</span>
          </div>
        </div>

        <div className="rounded-xl border border-[#8CE2D6]/70 bg-[#F5F8FA] p-3 text-left">
          <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-[#718096]">
            <span className="inline-flex items-center gap-1 font-semibold text-[#082B4C]">
              <Sparkles className="h-3.5 w-3.5 text-[#08B6A5]" />
              Pre-Seeded Workspace
            </span>
            <button
              type="button"
              onClick={handleFillOnly}
              className="font-medium text-[#078F85] hover:underline"
            >
              Fill fields only
            </button>
          </div>
          <button
            type="button"
            disabled={submitting || demoLoading}
            onClick={handleLaunchDemo}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#082B4C]/15 bg-[#082B4C] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#102B50] disabled:opacity-60"
          >
            {demoLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Building2 className="h-4 w-4 text-[#08B6A5]" />
            )}
            {demoLoading
              ? 'Opening Demo Workspace...'
              : 'Open Demo Workspace (Green Future Tech Exports)'}
          </button>
          <p className="mt-1.5 text-center text-[11px] text-[#718096]">
            {DEMO_ACCOUNT.email} · {DEMO_ACCOUNT.password}
          </p>
        </div>
      </form>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F5F8FA]" />}>
      <LoginForm />
    </Suspense>
  );
}
