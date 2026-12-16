'use client';

import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { EmptyState, ErrorAlert, LoadingSpinner } from '@/components/ui/States';

export function DataTable({
  columns = [],
  rows = [],
  loading = false,
  error = null,
  onRetry = null,
  searchValue = '',
  onSearchChange = null,
  searchPlaceholder = 'Search records...',
  filters = null,
  emptyTitle = 'No records available',
  emptyDescription = 'No items match the current view.',
  emptyAction = null,
  page = 1,
  totalPages = 1,
  totalItems = 0,
  onPageChange = null,
  getRowKey = (row, idx) => row._id || row.id || idx,
}) {
  return (
    <div className="space-y-4">
      {(onSearchChange || filters) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-border bg-white px-4 py-3 shadow-card">
          {onSearchChange && (
            <div className="relative min-w-[220px] max-w-md flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary" />
              <input
                type="search"
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-surface-border bg-surface-canvas py-2 pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-secondary transition-colors focus:border-[#08B6A5] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#08B6A5]/20"
              />
            </div>
          )}
          {filters && <div className="flex flex-wrap items-center gap-2.5">{filters}</div>}
        </div>
      )}

      {error && <ErrorAlert message={error} onRetry={onRetry} />}

      {loading ? (
        <div className="rounded-xl border border-surface-border bg-white shadow-card">
          <LoadingSpinner label="Fetching records..." />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
          action={emptyAction}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-surface-border bg-white shadow-card">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-surface-border text-left text-sm">
              <thead className="border-b border-surface-border bg-[#F5F8FA] text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                <tr>
                  {columns.map((col) => (
                    <th key={col.key} className={`whitespace-nowrap px-4 py-3.5 ${col.headerClassName || ''}`}>
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border bg-white">
                {rows.map((row, idx) => (
                  <tr
                    key={getRowKey(row, idx)}
                    className="transition-colors hover:bg-[#DDF7F2]/20"
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`px-4 py-3.5 align-middle text-ink-primary ${col.cellClassName || ''}`}
                      >
                        {col.render ? col.render(row, idx) : row[col.key] ?? '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {onPageChange && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-border bg-[#F5F8FA]/80 px-4 py-3 text-xs text-ink-secondary">
              <span>
                Page <strong className="text-ink-primary">{page}</strong> of{' '}
                <strong className="text-ink-primary">{Math.max(1, totalPages)}</strong>
                {totalItems > 0 ? ` · ${totalItems} record(s)` : ''}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => onPageChange(page - 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-surface-border bg-white px-2.5 py-1.5 font-semibold text-ink-primary transition-colors hover:border-[#08B6A5] hover:bg-[#DDF7F2]/30 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => onPageChange(page + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-surface-border bg-white px-2.5 py-1.5 font-semibold text-ink-primary transition-colors hover:border-[#08B6A5] hover:bg-[#DDF7F2]/30 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
