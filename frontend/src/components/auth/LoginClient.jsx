'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Building2, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { ErrorAlert } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';

function LoginForm({ demoEnabled = false }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { authenticated, login, demoLogin } = useAuth();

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

  const handleServerDemoLogin = async () => {
    if (!demoEnabled || !demoLogin) return;
    setError('');
    setDemoLoading(true);
    try {
      await demoLogin();
      toast.success('Signed into isolated demo workspace');
      router.replace(nextUrl);
    } catch (err) {
      setError(err.message || 'Demo access is unavailable');
    } finally {
      setDemoLoading(false);
    }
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

        {demoEnabled && (
          <div className="pt-1">
            <button
              type="button"
              disabled={submitting || demoLoading}
              onClick={handleServerDemoLogin}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#082B4C]/15 bg-[#082B4C] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#102B50] disabled:opacity-60"
            >
              {demoLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Building2 className="h-4 w-4 text-[#08B6A5]" />
              )}
              {demoLoading ? 'Opening Sandbox Workspace...' : 'Explore Sandbox Workspace'}
            </button>
          </div>
        )}
      </form>
    </AuthShell>
  );
}

export default function LoginClient({ demoEnabled = false }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F5F8FA]" />}>
      <LoginForm demoEnabled={demoEnabled} />
    </Suspense>
  );
}
