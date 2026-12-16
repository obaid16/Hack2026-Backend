'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/context/AuthContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

export default function AuditLogsPage() {
  const { activeCompanyId } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });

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
          ...(actionFilter.trim() ? { action: actionFilter.trim() } : {}),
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
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <input
              type="text"
              value={actionFilter}
              onChange={(e) => {
                setPage(1);
                setActionFilter(e.target.value);
              }}
              placeholder="Filter by action code..."
              className="w-56 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
            />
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
