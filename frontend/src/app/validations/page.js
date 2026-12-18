'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Play,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { ContextualAiButton, ContextualAiModal } from '@/components/ai/ContextualAiPanel';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Card, LoadingSpinner } from '@/components/ui/States';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient, downloadProxyFile } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

const FALLBACK_PROFILES = [
  'PRE_SHIPMENT_REVIEW',
  'PURCHASE_ORDER_REVIEW',
  'PROFORMA_INVOICE_REVIEW',
  'COMMERCIAL_INVOICE_REVIEW',
  'PACKING_LIST_REVIEW',
  'CERTIFICATE_OF_ORIGIN_DRAFT_REVIEW',
  'FINAL_EXPORT_DOCUMENT_REVIEW',
];

export default function ValidationsPage() {
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [rows, setRows] = useState([]);
  const [profiles, setProfiles] = useState(FALLBACK_PROFILES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });

  const [entities, setEntities] = useState({ ORDER: [], SHIPMENT: [], QUOTATION: [] });
  const [runForm, setRunForm] = useState({
    validationProfile: 'PRE_SHIPMENT_REVIEW',
    sourceEntityType: 'SHIPMENT',
    sourceEntityId: '',
    requestAiAssistance: false,
  });
  const [running, setRunning] = useState(false);

  const [findingsOpen, setFindingsOpen] = useState(false);
  const [selectedRun, setSelectedRun] = useState(null);
  const [findings, setFindings] = useState([]);
  const [loadingFindings, setLoadingFindings] = useState(false);
  const [aiAssist, setAiAssist] = useState({ open: false, id: '', label: '' });

  const requestSeqRef = useRef(0);

  const loadReferenceData = useCallback(async () => {
    if (!activeCompanyId) {
      setEntities({ ORDER: [], SHIPMENT: [], QUOTATION: [] });
      return;
    }
    const [profRes, ordRes, shipRes, quotRes] = await Promise.allSettled([
      apiClient.get('/validations/profiles'),
      apiClient.get('/orders', { params: { limit: 50 } }),
      apiClient.get('/shipments', { params: { limit: 50 } }),
      apiClient.get('/quotations', { params: { limit: 50 } }),
    ]);

    if (profRes.status === 'fulfilled' && Array.isArray(profRes.value?.data?.profiles)) {
      const pList = profRes.value.data.profiles.map((p) => p.id || p.profile || p);
      if (pList.length > 0) setProfiles(pList);
    }

    setEntities({
      ORDER:
        ordRes.status === 'fulfilled'
          ? (ordRes.value?.data?.orders || []).map((x) => ({ id: x._id, label: x.orderNumber || x._id }))
          : [],
      SHIPMENT:
        shipRes.status === 'fulfilled'
          ? (shipRes.value?.data?.shipments || []).map((x) => ({
              id: x._id,
              label: x.shipmentNumber || x._id,
            }))
          : [],
      QUOTATION:
        quotRes.status === 'fulfilled'
          ? (quotRes.value?.data?.quotations || []).map((x) => ({
              id: x._id,
              label: x.quotationNumber || x._id,
            }))
          : [],
    });
  }, [activeCompanyId]);

  const loadData = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/validations/runs', { params: { page, limit: 15 } });
      if (reqId !== requestSeqRef.current) return;
      setRows(res?.data?.validationRuns || res?.data?.runs || res?.data?.items || []);
      setMeta({
        total: res?.meta?.total ?? 0,
        totalPages: res?.meta?.totalPages ?? 1,
      });
    } catch (err) {
      if (reqId === requestSeqRef.current) {
        setError(err.message);
      }
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [activeCompanyId, page]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRunValidation = async (e) => {
    e.preventDefault();
    if (!runForm.sourceEntityId) {
      toast.error('Select a source record to validate');
      return;
    }
    setRunning(true);
    try {
      const res = await apiClient.post('/validations/runs', {
        validationProfile: runForm.validationProfile,
        sourceEntityType: runForm.sourceEntityType,
        sourceEntityId: runForm.sourceEntityId,
        executeSynchronously: true,
        requestAiAssistance: runForm.requestAiAssistance,
      });
      toast.success('Cross-document validation executed');
      await loadData();
      const createdRun = res?.data?.validationRun || res?.data?.run;
      if (createdRun) {
        await openFindings(createdRun);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRunning(false);
    }
  };

  const openFindings = async (run) => {
    setSelectedRun(run);
    setFindingsOpen(true);
    setLoadingFindings(true);
    try {
      const res = await apiClient.get(`/validations/runs/${run._id}/findings`, {
        params: { limit: 100 },
      });
      setFindings(res?.data?.findings || res?.data?.items || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingFindings(false);
    }
  };

  const handleResolveFinding = async (findingId, endpoint) => {
    const reason = window.prompt('Provide human resolution reason (min 3 characters):');
    if (!reason || reason.trim().length < 3) return;
    try {
      await apiClient.post(`/validations/findings/${findingId}/${endpoint}`, {
        reason: reason.trim(),
      });
      toast.success('Discrepancy status updated');
      if (selectedRun) await openFindings(selectedRun);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRevalidate = async (run) => {
    try {
      await apiClient.post(`/validations/runs/${run._id}/revalidate`, {
        executeSynchronously: true,
      });
      toast.success('Re-validated against latest records');
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDownloadReport = async (run, format) => {
    try {
      await downloadProxyFile(
        `/api/proxy/validations/runs/${run._id}/report?format=${format}`,
        `${run.runNumber || run._id}-validation-report.${format}`
      );
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'runNumber',
      label: 'Run & Profile',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">
            {row.runNumber || row._id}
          </p>
          <p className="text-[11px] text-slate-500">
            {row.validationProfile?.replace(/_/g, ' ')} · {row.sourceEntityType}
          </p>
        </div>
      ),
    },
    {
      key: 'summary',
      label: 'Findings Summary',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-rose-700">
            Critical: {row.summary?.criticalCount ?? 0}
          </span>
          <span className="font-semibold text-orange-700">
            High: {row.summary?.highCount ?? 0}
          </span>
          <span className="text-slate-500">Total: {row.summary?.totalFindings ?? 0}</span>
          {row.isStale && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
              <AlertTriangle className="h-3 w-3" /> STALE
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'overallResult',
      label: 'Result',
      render: (row) => <StatusBadge value={row.overallResult || row.status} />,
    },
    {
      key: 'createdAt',
      label: 'Executed',
      render: (row) => <span className="text-xs text-slate-500">{formatDate(row.createdAt, true)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openFindings(row)}
            className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-200"
          >
            <Eye className="h-3.5 w-3.5" />
            Findings
          </button>
          <ContextualAiButton
            size="xs"
            label="Explain"
            onClick={() =>
              setAiAssist({
                open: true,
                id: row._id,
                label: row.validationNumber || row.runNumber || 'Validation Run',
              })
            }
          />
          {can(PERMISSIONS.VALIDATIONS_CREATE) && (
            <button
              type="button"
              onClick={() => handleRevalidate(row)}
              title="Re-validate against latest source data"
              aria-label={`Re-validate ${row.validationNumber || row.runNumber || 'run'}`}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-brand-700"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {can(PERMISSIONS.VALIDATION_REPORTS_DOWNLOAD) && (
            <button
              type="button"
              onClick={() => handleDownloadReport(row, 'pdf')}
              title="Download PDF Validation Report"
              aria-label={`Download PDF report for ${row.validationNumber || row.runNumber || 'run'}`}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const sourceList = entities[runForm.sourceEntityType] || [];

  return (
    <AppShell
      title="Cross-Document Validation Center"
      subtitle="Deterministic consistency engine across PO, PI, CI, Packing List, Order, and Shipment records"
    >
      <div className="space-y-6">
        {can(PERMISSIONS.VALIDATIONS_CREATE) && (
          <Card
            title="Run Cross-Document Consistency Check"
            subtitle="Detects numeric, currency, product, date, and HS discrepancies without altering source truth"
          >
            <form onSubmit={handleRunValidation} className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Validation Profile *</label>
                <select
                  value={runForm.validationProfile}
                  onChange={(e) => setRunForm({ ...runForm, validationProfile: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {profiles.map((p) => (
                    <option key={p} value={p}>
                      {p.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Entity Type *</label>
                <select
                  value={runForm.sourceEntityType}
                  onChange={(e) =>
                    setRunForm({ ...runForm, sourceEntityType: e.target.value, sourceEntityId: '' })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="SHIPMENT">SHIPMENT</option>
                  <option value="ORDER">ORDER</option>
                  <option value="QUOTATION">QUOTATION</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Target Record *</label>
                <select
                  required
                  value={runForm.sourceEntityId}
                  onChange={(e) => setRunForm({ ...runForm, sourceEntityId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">Select {runForm.sourceEntityType}...</option>
                  {sourceList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={running}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                >
                  <Play className="h-4 w-4" />
                  {running ? 'Validating...' : 'Run Validation'}
                </button>
              </div>
            </form>
          </Card>
        )}

        <DataTable
          columns={columns}
          rows={rows}
          loading={loading}
          error={error}
          onRetry={loadData}
          emptyTitle="No validation runs yet"
          emptyDescription="Execute a pre-shipment or invoice consistency check above to audit discrepancies."
          page={page}
          totalPages={meta.totalPages}
          totalItems={meta.total}
          onPageChange={setPage}
        />
      </div>

      <Modal
        open={findingsOpen}
        onClose={() => setFindingsOpen(false)}
        title={`Validation Findings — ${selectedRun?.runNumber || ''}`}
        subtitle={`Profile: ${selectedRun?.validationProfile || ''} · Stale: ${selectedRun?.isStale ? 'Yes (source changed)' : 'No'}`}
        size="xl"
      >
        {loadingFindings ? (
          <LoadingSpinner />
        ) : findings.length === 0 ? (
          <div className="flex flex-col items-center py-8 text-center text-xs text-slate-500">
            <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-500" />
            No discrepancies found for this run.
          </div>
        ) : (
          <div className="space-y-3">
            {findings.map((f) => (
              <div key={f._id} className="rounded-xl border border-slate-200 p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-rose-600" />
                    <span className="font-semibold text-slate-900">
                      {f.fieldName || f.ruleId} ({f.comparisonPair?.replace(/_/g, ' ')})
                    </span>
                    <StatusBadge value={f.severity} />
                    <StatusBadge value={f.status} />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {can(PERMISSIONS.VALIDATIONS_ACCEPT_DIFFERENCE) && f.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => handleResolveFinding(f._id, 'accept-difference')}
                        className="rounded border border-slate-200 px-2 py-1 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Accept Difference
                      </button>
                    )}
                    {can(PERMISSIONS.VALIDATIONS_RESOLVE) && f.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => handleResolveFinding(f._id, 'mark-corrected')}
                        className="rounded bg-emerald-50 px-2 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        Mark Corrected
                      </button>
                    )}
                    {can(PERMISSIONS.VALIDATIONS_WAIVE) && f.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => handleResolveFinding(f._id, 'waive')}
                        className="rounded bg-violet-50 px-2 py-1 font-semibold text-violet-700 hover:bg-violet-100"
                      >
                        Waive
                      </button>
                    )}
                  </div>
                </div>

                <p className="mt-2 text-slate-700">{f.explanation || f.message}</p>

                <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-2.5 sm:grid-cols-2">
                  <div>
                    <span className="font-semibold text-slate-500">
                      Source A ({f.leftSource?.sourceType || 'Left'}):
                    </span>{' '}
                    <span className="font-mono text-slate-900">
                      {JSON.stringify(f.leftSource?.value ?? f.expectedValue ?? '—')}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-500">
                      Source B ({f.rightSource?.sourceType || 'Right'}):
                    </span>{' '}
                    <span className="font-mono text-slate-900">
                      {JSON.stringify(f.rightSource?.value ?? f.actualValue ?? '—')}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <ContextualAiModal
        open={aiAssist.open}
        onClose={() => setAiAssist({ open: false, id: '', label: '' })}
        title={`Validation AI Explanation — ${aiAssist.label}`}
        contextEntityType="VALIDATION"
        contextEntityId={aiAssist.id}
        contextLabel={aiAssist.label}
        suggestedQuestions={[
          'Explain each discrepancy in this validation run and why it matters.',
          'What human review or correction action should I perform next?',
        ]}
      />
    </AppShell>
  );
}
