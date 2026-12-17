'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Columns3,
  FileSearch,
  History,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { ErrorAlert } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate, toProxyUrl } from '@/lib/format';

const ANALYZER_CATEGORIES = [
  'PURCHASE_ORDER',
  'PROFORMA_INVOICE',
  'COMMERCIAL_INVOICE',
  'PACKING_LIST',
  'CERTIFICATE_OF_ORIGIN',
  'BILL_OF_LADING',
  'AIR_WAYBILL',
  'SHIPPING_INSTRUCTION',
  'OTHER',
];

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/csv',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const SEVERITY_BADGE_STYLES = {
  CRITICAL: 'border-red-300 bg-red-50 text-red-800',
  HIGH: 'border-orange-300 bg-orange-50 text-orange-800',
  MEDIUM: 'border-amber-300 bg-amber-50 text-amber-800',
  LOW: 'border-sky-300 bg-sky-50 text-sky-800',
  NONE: 'border-emerald-300 bg-emerald-50 text-emerald-800',
};

export function DocumentAnalyzerSection() {
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [documents, setDocuments] = useState([]);
  const [analyses, setAnalyses] = useState([]);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [activeAnalysis, setActiveAnalysis] = useState(null);

  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [uploading, setUploading] = useState(false);
  const [decidingId, setDecidingId] = useState(null);
  const [error, setError] = useState('');

  const [uploadFile, setUploadFile] = useState(null);
  const [uploadCategory, setUploadCategory] = useState('COMMERCIAL_INVOICE');
  const [uploadTitle, setUploadTitle] = useState('');

  const loadAnalyzerWorkspace = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [docsRes, histRes] = await Promise.allSettled([
        apiClient.get('/documents', { params: { limit: 40 } }),
        can(PERMISSIONS.AI_READ_PROCESSING)
          ? apiClient.get('/intelligence/documents/analyses', { params: { limit: 20 } })
          : Promise.resolve(null),
      ]);

      if (docsRes.status === 'fulfilled') {
        setDocuments(docsRes.value?.data?.documents || []);
      }
      if (histRes.status === 'fulfilled' && histRes.value) {
        const list = histRes.value?.data?.analyses || [];
        setAnalyses(list);
      }
    } catch (err) {
      setError(err.message || 'Unable to load Document Analyzer workspace');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, can]);

  useEffect(() => {
    loadAnalyzerWorkspace();
  }, [loadAnalyzerWorkspace]);

  const toggleDocSelection = (docId) => {
    setSelectedDocIds((prev) => {
      if (prev.includes(docId)) return prev.filter((id) => id !== docId);
      if (prev.length >= 6) {
        toast.warning('Select up to 6 documents for a single analysis run');
        return prev;
      }
      return [...prev, docId];
    });
  };

  const handleUploadAndSelect = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      toast.error('Choose a document file to upload');
      return;
    }
    const mime = (uploadFile.type || '').toLowerCase();
    if (mime && !ALLOWED_MIME_TYPES.has(mime)) {
      toast.error('Unsupported file type. Upload PDF, CSV, TXT, PNG, JPG, or WEBP.');
      return;
    }
    if (uploadFile.size > 25 * 1024 * 1024) {
      toast.error('File exceeds the 25 MB limit');
      return;
    }

    setUploading(true);
    setError('');
    try {
      const intentRes = await apiClient.post('/documents/upload-intent', {
        originalFileName: uploadFile.name,
        mimeType: mime || 'application/pdf',
        fileSize: uploadFile.size,
        category: uploadCategory,
        entityType: 'COMPANY',
        entityId: activeCompanyId,
        ...(uploadTitle.trim() ? { documentTitle: uploadTitle.trim() } : {}),
        allowDuplicate: true,
      });

      const doc = intentRes?.data?.document;
      const uploadMeta = intentRes?.data?.upload;
      const uploadPath = toProxyUrl(uploadMeta?.uploadPath || uploadMeta?.uploadUrl);

      if (uploadPath) {
        const isSameOrigin = uploadPath.startsWith('/api/');
        const putRes = await fetch(uploadPath, {
          method: uploadMeta?.method || 'PUT',
          ...(isSameOrigin ? { credentials: 'include' } : {}),
          headers: {
            'Content-Type': mime || 'application/pdf',
            ...(uploadMeta?.headers || {}),
          },
          body: uploadFile,
        });
        if (!putRes.ok) {
          throw new Error(`Upload transfer failed (${putRes.status})`);
        }
      } else {
        const formData = new FormData();
        formData.append('file', uploadFile);
        await apiClient.put(`/documents/${doc._id}/upload-content`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      await apiClient.post(`/documents/${doc._id}/complete-upload`, {
        versionNumber: doc.versionNumber || 1,
      });

      toast.success(`Uploaded ${uploadFile.name} and added to selection`);
      setUploadFile(null);
      setUploadTitle('');
      await loadAnalyzerWorkspace();
      setSelectedDocIds((prev) => (prev.includes(doc._id) ? prev : [...prev.slice(0, 5), doc._id]));
    } catch (err) {
      setError(err.message || 'Document upload failed');
      toast.error(err.message || 'Document upload failed');
    } finally {
      setUploading(false);
    }
  };

  const runAnalysis = async (docIdsOverride = null) => {
    const targetIds = docIdsOverride || selectedDocIds;
    if (!targetIds.length) {
      toast.error('Select at least 1 document to analyze');
      return;
    }

    setAnalyzing(true);
    setError('');
    setProgressLabel('Extracting OCR fields and running deterministic cross-document checks...');
    try {
      const res = await apiClient.post('/intelligence/documents/analyze', {
        documentIds: targetIds,
      });
      const result = res?.data || null;
      setActiveAnalysis(result);
      toast.success('Document analysis complete');

      if (can(PERMISSIONS.AI_READ_PROCESSING)) {
        const histRes = await apiClient.get('/intelligence/documents/analyses', { params: { limit: 20 } });
        setAnalyses(histRes?.data?.analyses || []);
      }
    } catch (err) {
      setError(err.message || 'Document analysis failed');
      toast.error(err.message || 'Document analysis failed');
    } finally {
      setAnalyzing(false);
      setProgressLabel('');
    }
  };

  const openSavedAnalysis = async (analysisId) => {
    try {
      const res = await apiClient.get(`/intelligence/documents/analyses/${analysisId}`);
      const loaded = res?.data?.analysis || null;
      if (loaded) {
        setActiveAnalysis({ ...loaded, analysisId: loaded._id });
        if (Array.isArray(loaded.documentIds)) {
          setSelectedDocIds(loaded.documentIds.map(String));
        }
      }
    } catch (err) {
      toast.error(err.message || 'Unable to load analysis report');
    }
  };

  const handleCorrectionDecision = async (correctionId, decision) => {
    const analysisId = activeAnalysis?.analysisId || activeAnalysis?._id;
    if (!analysisId) return;
    setDecidingId(correctionId);
    try {
      const res = await apiClient.post(
        `/intelligence/documents/analyses/${analysisId}/corrections/${correctionId}/decision`,
        { decision }
      );
      const updatedAnalysis = res?.data?.analysis;
      if (updatedAnalysis) {
        setActiveAnalysis({ ...updatedAnalysis, analysisId: updatedAnalysis._id });
      }
      toast.success(
        decision === 'ACCEPTED'
          ? 'Correction approved by human reviewer'
          : 'Suggested correction rejected'
      );
    } catch (err) {
      toast.error(err.message || 'Unable to record correction decision');
    } finally {
      setDecidingId(null);
    }
  };

  const sortedInconsistencies = useMemo(() => {
    const order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, NONE: 4 };
    return [...(activeAnalysis?.inconsistencies || [])].sort(
      (a, b) => (order[a.severity] ?? 5) - (order[b.severity] ?? 5)
    );
  }, [activeAnalysis?.inconsistencies]);

  return (
    <div className="space-y-5">
      <ErrorAlert message={error} onRetry={loadAnalyzerWorkspace} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Selection + Inline Upload + Analysis History */}
        <aside className="space-y-5 lg:col-span-4 xl:col-span-4">
          {/* Document Selector */}
          <div className="rounded-2xl border border-surface-border bg-white p-4 shadow-card">
            <div className="mb-3 flex items-center justify-between border-b border-surface-border pb-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#082B4C]">
                <FileSearch className="h-3.5 w-3.5 text-[#08B6A5]" />
                Select Documents ({selectedDocIds.length}/6)
              </span>
              {can(PERMISSIONS.AI_PROCESS_DOCUMENT) && (
                <button
                  type="button"
                  disabled={analyzing || selectedDocIds.length === 0}
                  onClick={() => runAnalysis()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#08B6A5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#078F85] disabled:opacity-50"
                >
                  {analyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Analyze Selected
                </button>
              )}
            </div>

            {loading ? (
              <div className="space-y-2 py-2">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="h-12 animate-pulse rounded-xl bg-surface-canvas" />
                ))}
              </div>
            ) : documents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-surface-border bg-surface-canvas p-4 text-center text-xs text-ink-secondary">
                No company documents uploaded yet. Upload a Purchase Order, Invoice, Packing List, or Certificate of Origin below.
              </div>
            ) : (
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {documents.map((doc) => {
                  const checked = selectedDocIds.includes(doc._id);
                  return (
                    <label
                      key={doc._id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-xs transition-colors ${
                        checked
                          ? 'border-[#08B6A5] bg-[#DDF7F2]/40'
                          : 'border-surface-border bg-surface-canvas/50 hover:bg-white'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDocSelection(doc._id)}
                        className="mt-0.5 rounded border-surface-border text-[#08B6A5]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[#082B4C]">
                          {doc.documentTitle || doc.originalFileName}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-secondary">
                          <span>{doc.category}</span>
                          <StatusBadge value={doc.status} />
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Inline Upload via Existing Signed Workflow */}
          {can(PERMISSIONS.DOCUMENTS_UPLOAD) && (
            <form
              onSubmit={handleUploadAndSelect}
              className="space-y-3 rounded-2xl border border-surface-border bg-white p-4 shadow-card"
            >
              <div className="flex items-center gap-1.5 border-b border-surface-border pb-2 text-xs font-bold uppercase tracking-wider text-[#082B4C]">
                <UploadCloud className="h-3.5 w-3.5 text-[#08B6A5]" />
                Quick Upload for Analysis
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-ink-secondary">Document Category</label>
                <select
                  aria-label="Analyzer upload category"
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="w-full rounded-lg border border-surface-border bg-surface-canvas px-2.5 py-1.5 text-xs text-ink-primary"
                >
                  {ANALYZER_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-ink-secondary">Document Title (Optional)</label>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g. Commercial Invoice CI-2026-01"
                  className="w-full rounded-lg border border-surface-border bg-surface-canvas px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <input
                  type="file"
                  aria-label="Select file to upload for analysis"
                  accept=".pdf,.csv,.txt,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-ink-secondary"
                />
              </div>
              <button
                type="submit"
                disabled={uploading || !uploadFile}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#082B4C] px-3 py-2 text-xs font-semibold text-white hover:bg-[#102B50] disabled:opacity-50"
              >
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5 text-[#5CE8D5]" />}
                {uploading ? 'Uploading...' : 'Upload & Select'}
              </button>
            </form>
          )}

          {/* Analysis History */}
          <div className="rounded-2xl border border-surface-border bg-white p-4 shadow-card">
            <div className="mb-2.5 flex items-center justify-between border-b border-surface-border pb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#082B4C]">
                <History className="h-3.5 w-3.5 text-[#08B6A5]" />
                Analysis History ({analyses.length})
              </span>
            </div>
            {analyses.length === 0 ? (
              <p className="text-xs text-ink-secondary">No document analyses saved yet.</p>
            ) : (
              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {analyses.map((an) => (
                  <button
                    key={an._id}
                    type="button"
                    onClick={() => openSavedAnalysis(an._id)}
                    className={`w-full rounded-xl border p-2.5 text-left text-xs transition-colors ${
                      (activeAnalysis?.analysisId || activeAnalysis?._id) === an._id
                        ? 'border-[#08B6A5] bg-[#DDF7F2]/40'
                        : 'border-surface-border bg-surface-canvas/50 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#082B4C]">{an.analysisNumber}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SEVERITY_BADGE_STYLES[an.severity] || SEVERITY_BADGE_STYLES.NONE}`}>
                        {an.severity}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-secondary">
                      {an.documentIds?.length || 0} doc(s) · {formatDate(an.createdAt, true)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Right: Structured Analysis Report */}
        <section className="space-y-5 lg:col-span-8 xl:col-span-8">
          {analyzing && (
            <div className="flex items-center gap-3 rounded-2xl border border-[#8CE2D6] bg-[#DDF7F2]/45 p-4 text-xs text-[#082B4C]">
              <Loader2 className="h-5 w-5 animate-spin text-[#08B6A5]" />
              <div>
                <p className="font-semibold">Running AI & Deterministic Document Analyzer</p>
                <p className="text-ink-secondary">{progressLabel}</p>
              </div>
            </div>
          )}

          {!activeAnalysis ? (
            <div className="rounded-2xl border border-surface-border bg-white p-8 text-center shadow-card">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#082B4C] text-[#5CE8D5]">
                <Columns3 className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-[#082B4C]">
                AI Export Document Analyzer & Side-by-Side Comparison
              </h3>
              <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-ink-secondary">
                Select 1 to 6 uploaded export documents (Purchase Orders, Proforma Invoices, Commercial Invoices, Packing Lists, Certificates of Origin, or Shipping Docs) to extract fields, verify math, compare across documents, and review recommended corrections safely.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Overview & Provider Card */}
              <div className="rounded-2xl border border-surface-border bg-white p-5 shadow-card">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-surface-border pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[#082B4C]">
                        Analysis Report {activeAnalysis.analysisNumber || ''}
                      </h3>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${SEVERITY_BADGE_STYLES[activeAnalysis.severity] || SEVERITY_BADGE_STYLES.NONE}`}>
                        Severity: {activeAnalysis.severity || 'NONE'}
                      </span>
                      <span className="rounded-full border border-surface-border bg-surface-canvas px-2.5 py-0.5 text-[11px] font-semibold text-[#082B4C]">
                        Confidence: {Math.round((activeAnalysis.confidence || 0) * 100)}%
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">{activeAnalysis.explanation}</p>
                  </div>

                  {can(PERMISSIONS.AI_PROCESS_DOCUMENT) && (
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => runAnalysis(activeAnalysis.documentIds || selectedDocIds)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-canvas px-3 py-1.5 text-xs font-semibold text-[#082B4C] hover:border-[#08B6A5]"
                    >
                      <RefreshCw className="h-3.5 w-3.5 text-[#08B6A5]" />
                      Rerun Analysis
                    </button>
                  )}
                </div>

                {activeAnalysis.fallbackUsed && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                    <span>
                      Using deterministic analyzer fallback ({activeAnalysis.provider}
                      {activeAnalysis.fallbackReason ? `: ${activeAnalysis.fallbackReason}` : ''}). Original uploaded files and records remain unchanged.
                    </span>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-ink-secondary">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#078F85]" />
                  <span>Provider: <strong>{activeAnalysis.provider}</strong>{activeAnalysis.model ? ` (${activeAnalysis.model})` : ''}</span>
                  {activeAnalysis.usage?.totalTokens > 0 && (
                    <span>· {activeAnalysis.usage.totalTokens} tokens</span>
                  )}
                  <span>· Human confirmation required before applying any recommended correction.</span>
                </div>
              </div>

              {/* Recommended Corrections (Human-in-the-Loop) */}
              <div className="rounded-2xl border border-surface-border bg-white p-5 shadow-card">
                <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#082B4C]">
                  <ClipboardCheck className="h-4 w-4 text-[#08B6A5]" />
                  Recommended Corrections for Human Review ({activeAnalysis.recommendedCorrection?.length || 0})
                </h4>
                {!activeAnalysis.recommendedCorrection?.length ? (
                  <p className="text-xs text-ink-secondary">No corrections recommended for this analysis.</p>
                ) : (
                  <div className="space-y-2.5">
                    {activeAnalysis.recommendedCorrection.map((corr, idx) => {
                      const cid = corr._id || String(idx);
                      const isPending = (corr.reviewStatus || 'PENDING') === 'PENDING';
                      return (
                        <div key={cid} className="rounded-xl border border-surface-border bg-surface-canvas/70 p-3 text-xs">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="font-semibold text-[#082B4C]">
                                {corr.affectedDocument || corr.documentId} · <code>{corr.fieldKey}</code>
                              </p>
                              <p className="mt-1 text-ink-secondary">{corr.reason}</p>
                              <p className="mt-1 text-[11px]">
                                Current: <span className="line-through text-red-700">{String(corr.currentValue ?? 'Missing')}</span>{' '}
                                → Suggested: <strong className="text-[#078F85]">{String(corr.suggestedValue)}</strong>
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <StatusBadge value={corr.reviewStatus || 'PENDING'} />
                              {isPending && corr._id && can(PERMISSIONS.AI_APPROVE_EXTRACTION) && (
                                <>
                                  <button
                                    type="button"
                                    disabled={decidingId === cid}
                                    onClick={() => handleCorrectionDecision(corr._id, 'ACCEPTED')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#08B6A5] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#078F85] disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    Accept
                                  </button>
                                  <button
                                    type="button"
                                    disabled={decidingId === cid}
                                    onClick={() => handleCorrectionDecision(corr._id, 'REJECTED')}
                                    className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                                  >
                                    <XCircle className="h-3 w-3" />
                                    Reject
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Inconsistencies by Severity */}
              <div className="rounded-2xl border border-surface-border bg-white p-5 shadow-card">
                <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#082B4C]">
                  <ShieldAlert className="h-4 w-4 text-[#08B6A5]" />
                  Detected Issues & Inconsistencies ({sortedInconsistencies.length})
                </h4>
                {sortedInconsistencies.length === 0 ? (
                  <p className="text-xs text-ink-secondary">No cross-document inconsistencies or calculation errors detected.</p>
                ) : (
                  <div className="space-y-2">
                    {sortedInconsistencies.map((issue, idx) => (
                      <div key={idx} className="rounded-xl border border-surface-border bg-surface-canvas/50 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#082B4C]">
                            {issue.affectedDocument || 'Document'} · {issue.field}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {issue.isLegitimateVariation && (
                              <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-800">
                                Expected Stage Difference
                              </span>
                            )}
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${SEVERITY_BADGE_STYLES[issue.severity] || SEVERITY_BADGE_STYLES.MEDIUM}`}>
                              {issue.severity}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1 text-ink-primary">{issue.reason}</p>
                        {(issue.observedValue !== undefined || issue.expectedOrComparisonValue !== undefined) && (
                          <p className="mt-1 text-[11px] text-ink-secondary">
                            Observed: <strong>{String(issue.observedValue ?? 'N/A')}</strong>
                            {issue.expectedOrComparisonValue != null && (
                              <> · Expected/Compared: <strong>{String(issue.expectedOrComparisonValue)}</strong></>
                            )}
                          </p>
                        )}
                        {issue.recommendedAction && (
                          <p className="mt-1 text-[11px] text-[#078F85]">Action: {issue.recommendedAction}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Side-by-Side Cross-Document Comparison */}
              {activeAnalysis.crossDocumentComparison?.length > 0 && (
                <div className="rounded-2xl border border-surface-border bg-white p-5 shadow-card">
                  <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#082B4C]">
                    <Columns3 className="h-4 w-4 text-[#08B6A5]" />
                    Side-by-Side Document Comparison
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-surface-border">
                    <table className="min-w-full divide-y divide-surface-border text-left text-xs">
                      <thead className="bg-[#F5F8FA] text-[#082B4C]">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Field</th>
                          <th className="px-3 py-2 font-semibold">Status</th>
                          {(activeAnalysis.crossDocumentComparison[0]?.values || []).map((col) => (
                            <th key={col.documentId} className="px-3 py-2 font-semibold">
                              {col.documentLabel}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-border bg-white">
                        {activeAnalysis.crossDocumentComparison.map((row) => (
                          <tr key={row.field}>
                            <td className="px-3 py-2 font-medium text-[#082B4C]">{row.fieldLabel}</td>
                            <td className="px-3 py-2">
                              <StatusBadge value={row.status} />
                            </td>
                            {(row.values || []).map((v) => (
                              <td key={v.documentId} className="px-3 py-2 text-ink-secondary">
                                {v.value !== null && v.value !== undefined && String(v.value) !== '' ? String(v.value) : '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Missing Fields & Extracted Fields Grid */}
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                <div className="rounded-2xl border border-surface-border bg-white p-5 shadow-card">
                  <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#082B4C]">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Missing Fields ({activeAnalysis.missingFields?.length || 0})
                  </h4>
                  {!activeAnalysis.missingFields?.length ? (
                    <p className="text-xs text-ink-secondary">All expected fields for these document types were detected.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {activeAnalysis.missingFields.map((mf, idx) => (
                        <li key={idx} className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-amber-900">
                          <strong>{mf.documentLabel}</strong> · {mf.fieldLabel || mf.field} ({mf.severity})
                          <p className="mt-0.5 text-[11px]">{mf.reason}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-2xl border border-surface-border bg-white p-5 shadow-card">
                  <h4 className="mb-3 text-sm font-bold text-[#082B4C]">
                    Extracted Fields ({activeAnalysis.extractedFields?.length || 0})
                  </h4>
                  {!activeAnalysis.extractedFields?.length ? (
                    <p className="text-xs text-ink-secondary">No extracted fields recorded.</p>
                  ) : (
                    <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-xs">
                      {activeAnalysis.extractedFields.map((ef, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-2 rounded-lg border border-surface-border bg-surface-canvas/50 px-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#082B4C]">
                              {ef.fieldLabel || ef.fieldKey}
                              <span className="ml-1.5 font-normal text-ink-secondary">({ef.documentLabel})</span>
                            </p>
                            <p className="truncate text-ink-primary">{String(ef.value ?? '—')}</p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            (ef.confidence || 0) < 0.75 ? 'bg-amber-100 text-amber-900' : 'bg-[#DDF7F2] text-[#078F85]'
                          }`}>
                            {Math.round((ef.confidence || 0) * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
