'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Eye, FileCheck2, Play } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Card } from '@/components/ui/States';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient, downloadProxyFile } from '@/lib/apiClient';
import { formatCurrency, formatDate, toProxyUrl } from '@/lib/format';

const FALLBACK_TYPES = [
  { documentType: 'PROFORMA_INVOICE', label: 'Proforma Invoice' },
  { documentType: 'COMMERCIAL_INVOICE', label: 'Commercial Invoice' },
  { documentType: 'PACKING_LIST', label: 'Packing List' },
  { documentType: 'CERTIFICATE_OF_ORIGIN_DRAFT', label: 'Certificate of Origin (Draft)' },
];

export default function DocumentGenerationPage() {
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [rows, setRows] = useState([]);
  const [supportedTypes, setSupportedTypes] = useState(FALLBACK_TYPES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });

  const [sourceRecords, setSourceRecords] = useState({ ORDER: [], SHIPMENT: [], QUOTATION: [] });
  const [form, setForm] = useState({
    documentType: 'COMMERCIAL_INVOICE',
    sourceEntityType: 'ORDER',
    sourceEntityId: '',
    saveIncompleteDraft: true,
    title: '',
  });
  const [generating, setGenerating] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewWarnings, setPreviewWarnings] = useState([]);

  const requestSeqRef = useRef(0);

  const loadReferenceData = useCallback(async () => {
    if (!activeCompanyId) {
      setSourceRecords({ ORDER: [], SHIPMENT: [], QUOTATION: [] });
      return;
    }
    const [typesRes, ordRes, shipRes, quotRes] = await Promise.allSettled([
      apiClient.get('/document-generation/supported-types'),
      apiClient.get('/orders', { params: { limit: 50 } }),
      apiClient.get('/shipments', { params: { limit: 50 } }),
      apiClient.get('/quotations', { params: { limit: 50 } }),
    ]);

    if (typesRes.status === 'fulfilled' && Array.isArray(typesRes.value?.data?.supportedTypes)) {
      setSupportedTypes(typesRes.value.data.supportedTypes);
    }

    setSourceRecords({
      ORDER:
        ordRes.status === 'fulfilled'
          ? (ordRes.value?.data?.orders || []).map((x) => ({
              id: x._id,
              label: `${x.orderNumber} (${formatCurrency(x.totalAmount, x.currency)})`,
            }))
          : [],
      SHIPMENT:
        shipRes.status === 'fulfilled'
          ? (shipRes.value?.data?.shipments || []).map((x) => ({
              id: x._id,
              label: `${x.shipmentNumber} (${x.destinationCountry || 'Dest'})`,
            }))
          : [],
      QUOTATION:
        quotRes.status === 'fulfilled'
          ? (quotRes.value?.data?.quotations || []).map((x) => ({
              id: x._id,
              label: `${x.quotationNumber} (${formatCurrency(x.totalAmount, x.currency)})`,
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
      const res = await apiClient.get('/document-generation', { params: { page, limit: 15 } });
      if (reqId !== requestSeqRef.current) return;
      setRows(res?.data?.generatedDocuments || res?.data?.items || []);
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

  const handlePreview = async () => {
    if (!form.sourceEntityId) {
      toast.error('Select a source Order, Shipment, or Quotation first');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiClient.post('/document-generation/preview', {
        documentType: form.documentType,
        sourceEntityType: form.sourceEntityType,
        sourceEntityId: form.sourceEntityId,
        saveIncompleteDraft: true,
        ...(form.title.trim() ? { title: form.title.trim() } : {}),
      });
      setPreviewHtml(res?.data?.htmlPreview || res?.data?.html || '<p>No HTML preview returned.</p>');
      setPreviewWarnings(res?.data?.warnings || res?.data?.validation?.warnings || []);
      setPreviewOpen(true);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!form.sourceEntityId) {
      toast.error('Select a source record first');
      return;
    }
    setGenerating(true);
    try {
      await apiClient.post('/document-generation/generate', {
        documentType: form.documentType,
        sourceEntityType: form.sourceEntityType,
        sourceEntityId: form.sourceEntityId,
        saveIncompleteDraft: form.saveIncompleteDraft,
        ...(form.title.trim() ? { title: form.title.trim() } : {}),
      });
      toast.success('A4 export document PDF generated with immutable financial snapshot');
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleViewExistingPreview = async (doc) => {
    try {
      const res = await apiClient.get(`/document-generation/${doc._id}/preview`);
      setPreviewHtml(res?.data?.htmlPreview || res?.data?.html || '<p>Preview unavailable.</p>');
      setPreviewWarnings(doc.warnings || []);
      setPreviewOpen(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDownloadPdf = async (doc) => {
    try {
      const res = await apiClient.get(`/document-generation/${doc._id}/download-url`);
      const target = res?.data?.downloadPath || res?.data?.downloadUrl;
      const proxyUrl = toProxyUrl(target);
      if (!proxyUrl) throw new Error('Download URL not found');
      await downloadProxyFile(proxyUrl, `${doc.generatedDocumentNumber || doc.documentType}.pdf`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleApprove = async (doc) => {
    try {
      await apiClient.post(`/document-generation/${doc._id}/approve`, {});
      toast.success(`${doc.generatedDocumentNumber} approved`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'generatedDocumentNumber',
      label: 'Document #',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">
            {row.generatedDocumentNumber || row._id}
          </p>
          <p className="text-[11px] text-slate-500">
            v{row.versionNumber || 1} · {formatDate(row.createdAt, true)}
          </p>
        </div>
      ),
    },
    {
      key: 'documentType',
      label: 'Type & Disclaimer',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-800">{row.documentType?.replace(/_/g, ' ')}</p>
          {row.documentType === 'CERTIFICATE_OF_ORIGIN_DRAFT' && (
            <span className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
              DRAFT — NOT OFFICIALLY CERTIFIED
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'financialSnapshot',
      label: 'Totals',
      render: (row) =>
        row.financialSnapshot?.grandTotal !== undefined ? (
          <span className="font-semibold tabular-nums">
            {formatCurrency(row.financialSnapshot.grandTotal, row.financialSnapshot.currency)}
          </span>
        ) : (
          '—'
        ),
    },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge value={row.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleViewExistingPreview(row)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            title="HTML Preview"
          >
            <Eye className="h-4 w-4" />
          </button>
          {can(PERMISSIONS.DOCUMENT_GENERATION_DOWNLOAD) && (
            <button
              type="button"
              onClick={() => handleDownloadPdf(row)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              PDF
            </button>
          )}
          {can(PERMISSIONS.DOCUMENT_GENERATION_APPROVE) &&
            ['DRAFT', 'GENERATED', 'UNDER_REVIEW'].includes(row.status) && (
              <button
                type="button"
                onClick={() => handleApprove(row)}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve
              </button>
            )}
        </div>
      ),
    },
  ];

  const sourceList = sourceRecords[form.sourceEntityType] || [];

  return (
    <AppShell
      title="Intelligent Document Generation"
      subtitle="Render A4 commercial trade PDFs strictly from verified business records and approved AI extractions"
    >
      <div className="space-y-6">
        {can(PERMISSIONS.DOCUMENT_GENERATION_CREATE) && (
          <Card
            title="Generate Official Export Draft"
            subtitle="Choose a document template and verified commercial entity"
          >
            <form onSubmit={handleGenerate} className="space-y-4">
              {form.documentType === 'CERTIFICATE_OF_ORIGIN_DRAFT' && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-bold">DRAFT — NOT AN OFFICIALLY CERTIFIED CERTIFICATE OF ORIGIN</p>
                    <p className="mt-0.5">
                      ExportMate generates preparation drafts only and never imitates official government or chamber stamps.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Document Type *</label>
                  <select
                    value={form.documentType}
                    onChange={(e) => setForm({ ...form, documentType: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {supportedTypes.map((t) => (
                      <option key={t.documentType || t} value={t.documentType || t}>
                        {(t.label || t.documentType || t).replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Source Entity *</label>
                  <select
                    value={form.sourceEntityType}
                    onChange={(e) =>
                      setForm({ ...form, sourceEntityType: e.target.value, sourceEntityId: '' })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="ORDER">ORDER</option>
                    <option value="SHIPMENT">SHIPMENT</option>
                    <option value="QUOTATION">QUOTATION</option>
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">Verified Source Record *</label>
                  <select
                    required
                    value={form.sourceEntityId}
                    onChange={(e) => setForm({ ...form, sourceEntityId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select {form.sourceEntityType}...</option>
                    {sourceList.map((rec) => (
                      <option key={rec.id} value={rec.id}>
                        {rec.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={form.saveIncompleteDraft}
                    onChange={(e) => setForm({ ...form, saveIncompleteDraft: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  Allow saving draft with missing-field warnings
                </label>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={handlePreview}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="h-4 w-4" />
                    Preview HTML
                  </button>
                  <button
                    type="submit"
                    disabled={generating}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                  >
                    <Play className="h-4 w-4" />
                    {generating ? 'Rendering PDF...' : 'Generate PDF'}
                  </button>
                </div>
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
          emptyTitle="No generated export documents yet"
          emptyDescription="Select an approved order, quotation, or shipment above to generate a Proforma Invoice, Commercial Invoice, Packing List, or COO draft."
          page={page}
          totalPages={meta.totalPages}
          totalItems={meta.total}
          onPageChange={setPage}
        />
      </div>

      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Rendered A4 Document Preview"
        subtitle="Sandboxed HTML preview of deterministic backend output"
        size="xl"
      >
        {previewWarnings.length > 0 && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-semibold">Generation Warnings:</p>
            <ul className="mt-1 list-disc pl-4">
              {previewWarnings.map((w, idx) => (
                <li key={idx}>{w.message || w.field || JSON.stringify(w)}</li>
              ))}
            </ul>
          </div>
        )}
        <iframe
          title="Export Document Preview"
          sandbox=""
          srcDoc={previewHtml}
          className="h-[65vh] w-full rounded-xl border border-slate-200 bg-white"
        />
      </Modal>
    </AppShell>
  );
}
