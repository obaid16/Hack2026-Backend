'use client';

import { AlertCircle, Inbox, Loader2 } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading...', className = '' }) {
  return (
    <div className={`flex items-center justify-center gap-2.5 py-8 text-sm text-ink-secondary ${className}`}>
      <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
      <span>{label}</span>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-24 animate-pulse rounded-xl border border-surface-border bg-white p-5" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl border border-surface-border bg-white p-4" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="h-72 animate-pulse rounded-xl border border-surface-border bg-white p-6" />
        <div className="h-72 animate-pulse rounded-xl border border-surface-border bg-white p-6" />
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title = 'No records found',
  description = 'Try adjusting your search criteria or create a new record.',
  action = null,
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-surface-border bg-white px-6 py-12 text-center shadow-card">
      <div className="mb-3 rounded-full bg-brand-50 p-3 text-brand-700">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="text-sm font-semibold text-ink-primary">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-ink-secondary">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorAlert({ message, onRetry = null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
    >
      <div className="flex items-center gap-2.5">
        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function Card({ title, subtitle, action, children, className = '', noPadding = false }) {
  return (
    <div className={`rounded-xl border border-surface-border bg-white shadow-card ${className}`}>
      {(title || subtitle || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-border px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="truncate text-sm font-semibold text-ink-primary">{title}</h2>}
            {subtitle && <p className="mt-0.5 truncate text-xs text-ink-secondary">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
    </div>
  );
}
