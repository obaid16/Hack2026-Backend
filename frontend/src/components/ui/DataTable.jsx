'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { EmptyState, ErrorAlert, LoadingSpinner } from '@/components/ui/States';

const DataTableRowsView = memo(function DataTableRowsView({
  columns,
  rows,
  isMobile,
  getRowKey,
  primaryCol,
  actionCol,
  detailCols,
}) {
  if (isMobile) {
    return (
      <div className="divide-y divide-surface-border bg-white" data-testid="datatable-mobile-cards">
        {rows.map((row, idx) => (
          <div key={getRowKey(row, idx)} className="space-y-3 p-4 text-xs">
            {primaryCol && (
              <div className="min-w-0 break-words">
                <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
                  {primaryCol.label}
                </span>
                <div className="text-sm text-ink-primary">
                  {primaryCol.render ? primaryCol.render(row, idx) : row[primaryCol.key] ?? '—'}
                </div>
              </div>
            )}

            {detailCols.length > 0 && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {detailCols.map((col) => (
                  <div key={col.key} className="min-w-0 break-words">
                    <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wider text-ink-secondary">
                      {col.label}
                    </span>
                    <div className="text-ink-primary">
                      {col.render ? col.render(row, idx) : row[col.key] ?? '—'}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {actionCol && (
              <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-surface-border/70 pt-2.5">
                {actionCol.render ? actionCol.render(row, idx) : row[actionCol.key] ?? null}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="max-w-full overflow-x-auto">
      <table className="min-w-full divide-y divide-surface-border text-left text-sm">
        <thead className="border-b border-surface-border bg-[#F5F8FA] text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col" className={`whitespace-nowrap px-4 py-3.5 ${col.headerClassName || ''}`}>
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
  );
});

export function DataTable({
  columns = [],
  rows = [],
  loading = false,
  error = null,
  onRetry = null,
  searchValue = '',
  onSearchChange = null,
  searchDebounceMs = 300,
  searchPlaceholder = 'Search records...',
  searchAriaLabel = 'Search records',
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
  const [isMobile, setIsMobile] = useState(false);
  const [localSearch, setLocalSearch] = useState(searchValue);
  const debounceTimerRef = useRef(null);
  const onSearchChangeRef = useRef(onSearchChange);
  onSearchChangeRef.current = onSearchChange;

  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setLocalSearch(searchValue);
  }, [searchValue]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  const handleSearchInputChange = useCallback(
    (e) => {
      const nextValue = e.target.value;
      setLocalSearch(nextValue);

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (!onSearchChangeRef.current) return;

      const delay = Number(searchDebounceMs);
      if (!Number.isFinite(delay) || delay <= 0) {
        onSearchChangeRef.current(nextValue);
        return;
      }

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        onSearchChangeRef.current?.(nextValue);
      }, delay);
    },
    [searchDebounceMs]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(Boolean(mq.matches));
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener?.(update);
    return () => mq.removeListener?.(update);
  }, []);

  const { primaryCol, actionCol, detailCols } = useMemo(() => {
    const primary = columns[0] || null;
    const action = columns.find((c) => c.key === 'actions') || null;
    const detail = columns.filter((c) => c !== primary && c !== action);
    return { primaryCol: primary, actionCol: action, detailCols: detail };
  }, [columns]);

  return (
    <div className="min-w-0 space-y-4">
      {(onSearchChange || filters) && (
        <div className="flex flex-col gap-3 rounded-xl border border-surface-border bg-white px-3.5 py-3 shadow-card sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4">
          {onSearchChange && (
            <div className="relative min-w-0 w-full sm:min-w-[220px] sm:max-w-md sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary" aria-hidden="true" />
              <input
                type="search"
                aria-label={searchAriaLabel}
                value={localSearch}
                onChange={handleSearchInputChange}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-surface-border bg-surface-canvas py-2 pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-secondary transition-colors focus:border-[#08B6A5] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#08B6A5]/20"
              />
            </div>
          )}
          {filters && (
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-2.5">
              {filters}
            </div>
          )}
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
          <DataTableRowsView
            columns={columns}
            rows={rows}
            isMobile={isMobile}
            getRowKey={getRowKey}
            primaryCol={primaryCol}
            actionCol={actionCol}
            detailCols={detailCols}
          />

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
