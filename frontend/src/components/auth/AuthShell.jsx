'use client';

import Link from 'next/link';
import { BarChart3, FileText, ShieldCheck, Zap } from 'lucide-react';
import { ExportMateLogo } from '@/components/brand/ExportMateLogo';

const FEATURE_PILLARS = [
  {
    icon: FileText,
    title: 'Smart Document Processing',
    description: 'Extract, validate and generate export documents',
  },
  {
    icon: BarChart3,
    title: 'Export Intelligence',
    description: 'Market insights, HS codes and trade opportunities',
  },
  {
    icon: ShieldCheck,
    title: 'Compliance & Validation',
    description: 'Reduce errors and ensure export compliance',
  },
  {
    icon: Zap,
    title: 'Automated Workflows',
    description: 'Save time with smart automation and notifications',
  },
];

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  heroTitle = 'AI-Powered Export Operations Platform',
  heroDescription = 'Manage buyers, orders, shipments, documents, compliance, and global trade — all in one place.',
}) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[#F5F8FA]">
      {/* Full-bleed curved maritime background on desktop */}
      <div
        className="pointer-events-none absolute inset-0 hidden bg-cover bg-center bg-no-repeat lg:block"
        style={{ backgroundImage: "url('/brand/auth-hero-bg.jpg')" }}
        aria-hidden="true"
      />
      {/* Subtle dark gradient behind left-hand hero copy so text always stays high-contrast */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 hidden w-[44%] bg-gradient-to-b from-[#061D35]/75 via-[#082B4C]/35 to-transparent lg:block"
        aria-hidden="true"
      />

      <div className="relative z-10 mx-auto grid min-h-screen max-w-[1600px] lg:grid-cols-12">
        {/* Left Maritime Brand Hero */}
        <div className="hidden flex-col justify-between px-8 py-8 text-white lg:col-span-5 lg:flex xl:px-12 xl:py-10">
          <div className="max-w-md space-y-6">
            <Link href="/" className="inline-block">
              <ExportMateLogo variant="dark" />
            </Link>

            <div className="space-y-3 pt-2">
              <h2 className="text-3xl font-bold leading-[1.16] tracking-tight text-white xl:text-[34px]">
                {heroTitle}
              </h2>
              <p className="max-w-sm text-sm leading-relaxed text-slate-200/95">
                {heroDescription}
              </p>
            </div>

            <div className="space-y-3 pt-1">
              {FEATURE_PILLARS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#08B6A5]/35 bg-[#08B6A5]/20 text-[#5CE8D5] backdrop-blur-sm">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold leading-snug text-white">{item.title}</p>
                      <p className="text-xs leading-snug text-slate-200/90">{item.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom spacing keeps ship & gantry crane artwork clear below text */}
          <div className="h-28 xl:h-36" aria-hidden="true" />
        </div>

        {/* Right Elevated Auth Card over light wave zone */}
        <div className="flex min-h-screen flex-col justify-center px-4 py-8 sm:px-8 lg:col-span-7 lg:pl-16 xl:pl-24">
          <div className="mx-auto w-full max-w-[440px]">
            <div className="rounded-2xl border border-[#E5EDF2] bg-white/95 p-7 shadow-[0_20px_50px_-15px_rgba(8,43,76,0.16)] backdrop-blur-sm sm:p-9">
              <div className="mb-5 flex justify-center">
                <Link href="/">
                  <ExportMateLogo variant="light" />
                </Link>
              </div>

              <div className="mb-6 text-center">
                <h1 className="text-2xl font-bold tracking-tight text-[#172B43]">{title}</h1>
                {subtitle && <p className="mt-1.5 text-sm text-[#718096]">{subtitle}</p>}
              </div>

              {children}

              {footer && (
                <div className="mt-6 border-t border-[#E5EDF2] pt-5 text-center text-sm text-[#718096]">
                  {footer}
                </div>
              )}
            </div>

            <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-[#718096] lg:hidden">
              <ShieldCheck className="h-3.5 w-3.5 text-[#08B6A5]" />
              HttpOnly cookie sessions · Company RBAC isolation
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
