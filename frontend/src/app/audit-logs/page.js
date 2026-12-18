'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AUDIT_ACTIONS, isValidAuditAction } from '@/constants/statuses';
import { useAuth } from '@/context/AuthContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

const ALL_AUDIT_ACTIONS = Object.values(AUDIT_ACTIONS);

export default function AuditLogsPage() {
  const { activeCompanyId } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [actionSearch, setActionSearch] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });

  const filteredActionOptions = useMemo(() => {
    const q = actionSearch.trim().toUpperCase();
    if (!q) return ALL_AUDIT_ACTIONS;
    return ALL_AUDIT_ACTIONS.filter((act) => act.includes(q));
  }, [actionSearch]);

  const loadLogs = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/audit-logs', {
        params: {
          page,
          limit: 20,
          ...(isValidAuditAction(actionFilter) ? { action: actionFilter } : {}),
        },
      });
      setRows(res?.data?.logs || res?.data?.auditLogs || res?.data?.items || []);
      setMeta({
        total: res?.meta?.total ?? 0,
        totalPages: res?.meta?.totalPages ?? 1,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, page, actionFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const columns = [
    {
      key: 'createdAt',
      label: 'Timestamp',
      render: (row) => (
        <span className="whitespace-nowrap font-mono text-xs text-slate-600">
          {formatDate(row.createdAt, true)}
        </span>
      ),
    },
    {
      key: 'action',
      label: 'Action & Resource',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.action}</p>
          <p className="text-[11px] text-slate-500">
            {row.resourceType || row.entityType || 'SYSTEM'}{' '}
            {row.resourceId || row.entityId ? `(${String(row.resourceId || row.entityId).slice(-8)})` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'actor',
      label: 'Actor',
      render: (row) => (
        <span className="text-xs text-slate-700">
          {row.actorEmail || row.userId?.email || row.userId?.name || row.actorId || 'System'}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Outcome',
      render: (row) => <StatusBadge value={row.status || 'SUCCESS'} />,
    },
  ];

  return (
    <AppShell
      title="Audit Logs & Compliance Trail"
      subtitle="Immutable record of authentication, approvals, extractions, and state transitions"
    >
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        error={error}
        onRetry={loadLogs}
        filters={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <ShieldCheck className="hidden h-4 w-4 shrink-0 text-emerald-600 sm:block" />
            <input
              type="search"
              aria-label="Filter action options"
              value={actionSearch}
              onChange={(e) => setActionSearch(e.target.value)}
              placeholder="Narrow action list..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:w-44"
            />
            <select
              aria-label="Filter audit logs by exact action"
              value={actionFilter}
              onChange={(e) => {
                setPage(1);
                setActionFilter(e.target.value);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:w-60"
            >
              <option value="">All Actions ({ALL_AUDIT_ACTIONS.length})</option>
              {filteredActionOptions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>
        }
        emptyTitle="No audit events found"
        emptyDescription="Operational events across authentication, documents, validations, and approvals will appear here."
        page={page}
        totalPages={meta.totalPages}
        totalItems={meta.total}
        onPageChange={setPage}
      />
    </AppShell>
  );
}
