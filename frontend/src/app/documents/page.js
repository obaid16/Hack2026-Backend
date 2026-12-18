'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  History,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { ContextualAiButton, ContextualAiModal } from '@/components/ai/ContextualAiPanel';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSpinner } from '@/components/ui/States';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient, downloadProxyFile } from '@/lib/apiClient';
import { formatBytes, formatDate, toProxyUrl } from '@/lib/format';

const DOC_CATEGORIES = [
  'PURCHASE_ORDER',
  'PROFORMA_INVOICE',
  'COMMERCIAL_INVOICE',
  'PACKING_LIST',
  'BILL_OF_LADING',
  'AIR_WAYBILL',
  'CERTIFICATE_OF_ORIGIN',
  'PRODUCT_SPECIFICATION',
  'CUSTOMS_DOCUMENT',
  'OTHER',
];

const ENTITY_TYPES = ['ORDER', 'SHIPMENT', 'QUOTATION', 'ENQUIRY', 'BUYER', 'SUPPLIER', 'PRODUCT'];

export default function DocumentsPage() {
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('search');
      if (q) setSearch(q);
    }
  }, []);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const requestSeqRef = useRef(0);

  // Entities for dropdown linking
  const [entityOptions, setEntityOptions] = useState({});

  // Upload modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadForm, setUploadForm] = useState({
    category: 'PURCHASE_ORDER',
    entityType: 'ORDER',
    entityId: '',
    documentTitle: '',
    description: '',
  });

  // Version modal
  const [versionOpen, setVersionOpen] = useState(false);
  const [activeDoc, setActiveDoc] = useState(null);
  const [versions, setVersions] = useState([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [newVersionFile, setNewVersionFile] = useState(null);
  const [versionNote, setVersionNote] = useState('');

  // AI Processing & Human Review modal
  const [aiOpen, setAiOpen] = useState(false);
  const [aiDoc, setAiDoc] = useState(null);
  const [processings, setProcessings] = useState([]);
  const [selectedProcId, setSelectedProcId] = useState(null);
  const [reviewData, setReviewData] = useState(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState(null);
  const [editingFieldVal, setEditingFieldVal] = useState('');
  const [aiAssist, setAiAssist] = useState({ open: false, id: '', label: '' });

  const loadDocuments = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/documents', {
        params: {
          page,
          limit: 15,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(categoryFilter ? { category: categoryFilter } : {}),
        },
      });
      if (reqId !== requestSeqRef.current) return;
      setRows(res?.data?.documents || res?.data?.items || []);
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
  }, [activeCompanyId, page, search, categoryFilter]);

  const loadEntityRefs = useCallback(async () => {
    if (!activeCompanyId) return;
    const settled = await Promise.allSettled([
      apiClient.get('/orders', { params: { limit: 50 } }),
      apiClient.get('/shipments', { params: { limit: 50 } }),
      apiClient.get('/quotations', { params: { limit: 50 } }),
      apiClient.get('/buyers', { params: { limit: 50 } }),
    ]);
    const pickList = (res, key) =>
      res.status === 'fulfilled' ? res.value?.data?.[key] || res.value?.data?.items || [] : [];
    setEntityOptions({
      ORDER: pickList(settled[0], 'orders').map((x) => ({ id: x._id, label: x.orderNumber || x._id })),
      SHIPMENT: pickList(settled[1], 'shipments').map((x) => ({
        id: x._id,
        label: x.shipmentNumber || x._id,
      })),
      QUOTATION: pickList(settled[2], 'quotations').map((x) => ({
        id: x._id,
        label: x.quotationNumber || x._id,
      })),
      BUYER: pickList(settled[3], 'buyers').map((x) => ({ id: x._id, label: x.buyerName || x._id })),
    });
  }, [activeCompanyId]);

  useEffect(() => {
    loadDocuments();
    loadEntityRefs();
  }, [loadDocuments, loadEntityRefs]);

  const executeSignedOrFallbackUpload = async (file, uploadMeta, docId, versionNumber = 1) => {
    const uploadPath = toProxyUrl(uploadMeta?.uploadPath || uploadMeta?.uploadUrl);
    if (uploadPath) {
      const isSameOriginProxy = uploadPath.startsWith('/api/');
      const putRes = await fetch(uploadPath, {
        method: uploadMeta?.method || 'PUT',
        ...(isSameOriginProxy ? { credentials: 'include' } : {}),
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          ...(uploadMeta?.headers || {}),
        },
        body: file,
      });
      if (!putRes.ok) {
        const msg = await putRes.text();
        throw new Error(msg || `Binary upload failed (${putRes.status})`);
      }
    } else {
      if (file.size > 4 * 1024 * 1024) {
        throw new Error('Files larger than 4 MB require direct presigned cloud storage upload');
      }
      const formData = new FormData();
      formData.append('file', file);
      await apiClient.put(`/documents/${docId}/upload-content`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    }

    await apiClient.post(`/documents/${docId}/complete-upload`, { versionNumber });
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      toast.error('Select a file to upload');
      return;
    }
    setUploading(true);
    try {
      const intentRes = await apiClient.post('/documents/upload-intent', {
        originalFileName: selectedFile.name,
        mimeType: selectedFile.type || 'application/pdf',
        fileSize: selectedFile.size,
        category: uploadForm.category,
        entityType: uploadForm.entityType,
        entityId: uploadForm.entityId.trim(),
        ...(uploadForm.documentTitle.trim()
          ? { documentTitle: uploadForm.documentTitle.trim() }
          : {}),
        ...(uploadForm.description.trim() ? { description: uploadForm.description.trim() } : {}),
        allowDuplicate: true,
      });

      const doc = intentRes?.data?.document;
      const uploadMeta = intentRes?.data?.upload;
      await executeSignedOrFallbackUpload(selectedFile, uploadMeta, doc._id, doc.versionNumber || 1);

      toast.success('Document uploaded & SHA-256 verified');
      setUploadOpen(false);
      setSelectedFile(null);
      await loadDocuments();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (doc) => {
    try {
      const res = await apiClient.get(`/documents/${doc._id}/download-url`);
      const target = res?.data?.downloadPath || res?.data?.downloadUrl;
      const proxyUrl = toProxyUrl(target);
      if (!proxyUrl) throw new Error('Download URL missing');
      await downloadProxyFile(proxyUrl, doc.originalFileName || `${doc.documentNumber}.pdf`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openVersions = async (doc) => {
    setActiveDoc(doc);
    setVersionOpen(true);
    setLoadingVersions(true);
    try {
      const res = await apiClient.get(`/documents/${doc._id}/versions`);
      setVersions(res?.data?.versions || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingVersions(false);
    }
  };

  const handleUploadNewVersion = async (e) => {
    e.preventDefault();
    if (!activeDoc || !newVersionFile) return;
    setLoadingVersions(true);
    try {
      const verRes = await apiClient.post(`/documents/${activeDoc._id}/new-version`, {
        originalFileName: newVersionFile.name,
        mimeType: newVersionFile.type || 'application/pdf',
        fileSize: newVersionFile.size,
        ...(versionNote.trim() ? { changeDescription: versionNote.trim() } : {}),
      });
      const verNum = verRes?.data?.version?.versionNumber || (activeDoc.versionNumber || 1) + 1;
      await executeSignedOrFallbackUpload(newVersionFile, verRes?.data?.upload, activeDoc._id, verNum);
      toast.success(`Uploaded version ${verNum}`);
      setNewVersionFile(null);
      setVersionNote('');
      await openVersions(activeDoc);
      await loadDocuments();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingVersions(false);
    }
  };

  const loadAiProcessings = useCallback(
    async (doc, preferProcId = null, silent = false) => {
      if (!silent) setLoadingAi(true);
      try {
        const res = await apiClient.get(`/document-processing/documents/${doc._id}/processings`);
        const list = res?.data?.processings || [];
        setProcessings(list);
        const targetId = preferProcId || list[0]?._id || null;
        setSelectedProcId(targetId);
        if (targetId) {
          const rev = await apiClient.get(`/document-processing/processings/${targetId}/review`);
          setReviewData(rev?.data || null);
        } else {
          setReviewData(null);
        }
      } catch (err) {
        if (!silent) toast.error(err.message);
      } finally {
        if (!silent) setLoadingAi(false);
      }
    },
    [toast]
  );

  const openAiWorkspace = async (doc) => {
    setAiDoc(doc);
    setAiOpen(true);
    await loadAiProcessings(doc);
  };

  const handleTriggerAi = async () => {
    if (!aiDoc) return;
    setLoadingAi(true);
    try {
      const res = await apiClient.post(`/document-processing/documents/${aiDoc._id}/process`, {});
      const procId = res?.data?.processing?._id;
      toast.success('AI & OCR processing started');
      await loadAiProcessings(aiDoc, procId);
    } catch (err) {
      toast.error(err.message);
      setLoadingAi(false);
    }
  };

  const handleFieldAction = async (fieldId, action, payload = {}) => {
    if (!selectedProcId) return;
    try {
      if (action === 'edit') {
        await apiClient.patch(`/document-processing/processings/${selectedProcId}/fields/${fieldId}`, payload);
        setEditingFieldId(null);
        toast.success('Field updated');
      } else if (action === 'approve') {
        await apiClient.post(`/document-processing/processings/${selectedProcId}/fields/${fieldId}/approve`, {});
        toast.success('Field approved');
      } else if (action === 'reject') {
        await apiClient.post(`/document-processing/processings/${selectedProcId}/fields/${fieldId}/reject`, payload);
        toast.success('Field rejected');
      }
      await loadAiProcessings(aiDoc, selectedProcId);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleApproveOverallExtraction = async () => {
    if (!selectedProcId) return;
    try {
      await apiClient.post(`/document-processing/processings/${selectedProcId}/approve`, {});
      toast.success('Extraction batch approved for downstream document generation');
      await loadAiProcessings(aiDoc, selectedProcId);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'documentTitle',
      label: 'Document',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">
            {row.documentTitle || row.originalFileName}
          </p>
          <p className="font-mono text-[11px] text-slate-500">
            {row.documentNumber} · v{row.versionNumber || 1} · {formatBytes(row.fileSize)}
          </p>
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Category & Record',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">{row.category?.replace(/_/g, ' ')}</p>
          <p className="text-slate-500">
            {row.entityType} ({String(row.entityId || '').slice(-6)})
          </p>
        </div>
      ),
    },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge value={row.status} /> },
    {
      key: 'createdAt',
      label: 'Uploaded',
      render: (row) => <span className="text-xs text-slate-500">{formatDate(row.createdAt)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5">
          {can(PERMISSIONS.DOCUMENTS_DOWNLOAD) && (
            <button
              type="button"
              onClick={() => handleDownload(row)}
              title="Signed Download"
              aria-label={`Download ${row.documentTitle || row.originalFileName || 'document'}`}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => openVersions(row)}
            title="Version History"
            aria-label={`View version history for ${row.documentTitle || row.originalFileName || 'document'}`}
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <History className="h-4 w-4" aria-hidden="true" />
          </button>
          {(can(PERMISSIONS.AI_READ_PROCESSING) || can(PERMISSIONS.AI_PROCESS_DOCUMENT)) && (
            <button
              type="button"
              onClick={() => openAiWorkspace(row)}
              className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Cpu className="h-3.5 w-3.5" />
              AI Review
            </button>
          )}
          <ContextualAiButton
            size="xs"
            label="Explain"
            onClick={() =>
              setAiAssist({
                open: true,
                id: row._id,
                label: row.documentTitle || row.originalFileName || 'Document',
              })
            }
          />
        </div>
      ),
    },
  ];

  const currentEntities = entityOptions[uploadForm.entityType] || [];
  const reviewFields = reviewData?.processing?.extractedFields || reviewData?.fields || [];
  const activeProc = reviewData?.processing || processings.find((p) => p._id === selectedProcId);

  useEffect(() => {
    const procState = activeProc?.status || activeProc?.processingStatus;
    const activeStatuses = ['QUEUED', 'DOWNLOADING', 'OCR_PROCESSING', 'AI_EXTRACTING', 'VALIDATING'];
    if (!aiOpen || !aiDoc || !selectedProcId || !activeStatuses.includes(procState)) {
      return undefined;
    }
    const timer = setInterval(() => {
      loadAiProcessings(aiDoc, selectedProcId, true);
    }, 1500);
    return () => clearInterval(timer);
  }, [aiOpen, aiDoc, selectedProcId, activeProc?.status, activeProc?.processingStatus, loadAiProcessings]);

  return (
    <AppShell
      title="Document Vault & AI Review"
      subtitle="SHA-256 verified private document storage, version history, OCR extraction, and human approval gates"
      actions={
        can(PERMISSIONS.DOCUMENTS_UPLOAD) && (
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <UploadCloud className="h-4 w-4" />
            Upload Document
          </button>
        )
      }
    >
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        error={error}
        onRetry={loadDocuments}
        searchValue={search}
        onSearchChange={(val) => {
          setPage(1);
          setSearch(val);
        }}
        searchPlaceholder="Search document number or title..."
        filters={
          <select
            aria-label="Filter documents by category"
            value={categoryFilter}
            onChange={(e) => {
              setPage(1);
              setCategoryFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            <option value="">All Categories</option>
            {DOC_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        }
        emptyTitle="No documents uploaded"
        emptyDescription="Upload a Purchase Order, Commercial Invoice, or Packing List to run OCR & AI extraction."
        page={page}
        totalPages={meta.totalPages}
        totalItems={meta.total}
        onPageChange={setPage}
      />

      {/* Upload Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Secure Document Upload"
        subtitle="Creates signed upload intent, streams file to private storage, and verifies SHA-256 integrity"
      >
        <form onSubmit={handleUpload} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="doc-upload-category" className="block text-xs font-semibold text-slate-700">Document Category *</label>
              <select
                id="doc-upload-category"
                value={uploadForm.category}
                onChange={(e) => setUploadForm({ ...uploadForm, category: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {DOC_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="doc-upload-entity-type" className="block text-xs font-semibold text-slate-700">Linked Entity Type *</label>
              <select
                id="doc-upload-entity-type"
                value={uploadForm.entityType}
                onChange={(e) => setUploadForm({ ...uploadForm, entityType: e.target.value, entityId: '' })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {ENTITY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="doc-upload-entity-id" className="block text-xs font-semibold text-slate-700">Linked Record *</label>
              {currentEntities.length > 0 ? (
                <select
                  id="doc-upload-entity-id"
                  required
                  aria-required="true"
                  value={uploadForm.entityId}
                  onChange={(e) => setUploadForm({ ...uploadForm, entityId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select {uploadForm.entityType}...</option>
                  {currentEntities.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="doc-upload-entity-id"
                  type="text"
                  required
                  aria-required="true"
                  value={uploadForm.entityId}
                  onChange={(e) => setUploadForm({ ...uploadForm, entityId: e.target.value })}
                  placeholder="Enter MongoDB ObjectId"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              )}
            </div>
            <div>
              <label htmlFor="doc-upload-title" className="block text-xs font-semibold text-slate-700">Title (optional)</label>
              <input
                id="doc-upload-title"
                type="text"
                value={uploadForm.documentTitle}
                onChange={(e) => setUploadForm({ ...uploadForm, documentTitle: e.target.value })}
                placeholder="Buyer Signed PO #881"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="doc-upload-file" className="block text-xs font-semibold text-slate-700">Select File (PDF, Office, Image) *</label>
            <input
              id="doc-upload-file"
              type="file"
              required
              aria-required="true"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg,.webp"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="mt-1 w-full rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUploadOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {uploading ? 'Uploading & Verifying...' : 'Upload Document'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Version History Modal */}
      <Modal
        open={versionOpen}
        onClose={() => setVersionOpen(false)}
        title={`Version History — ${activeDoc?.documentNumber || ''}`}
      >
        <div className="space-y-4">
          {can(PERMISSIONS.DOCUMENTS_MANAGE_VERSIONS) && (
            <form onSubmit={handleUploadNewVersion} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-800">Upload New Immutable Version</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="file"
                  required
                  onChange={(e) => setNewVersionFile(e.target.files?.[0] || null)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={versionNote}
                  onChange={(e) => setVersionNote(e.target.value)}
                  placeholder="Change description..."
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={loadingVersions}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                Upload Version
              </button>
            </form>
          )}

          {loadingVersions ? (
            <LoadingSpinner />
          ) : (
            <div className="space-y-2">
              {versions.map((v) => (
                <div key={v._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      v{v.versionNumber} — {v.originalFileName}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      SHA-256: {v.checksumSHA256 ? `${v.checksumSHA256.slice(0, 16)}...` : 'Pending'} ·{' '}
                      {formatDate(v.createdAt, true)}
                    </p>
                  </div>
                  <StatusBadge value={v.status || 'AVAILABLE'} />
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* AI Processing & Human Review Modal */}
      <Modal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        title={`AI OCR & Human Field Review — ${aiDoc?.documentTitle || aiDoc?.originalFileName || ''}`}
        subtitle="AI-extracted fields remain reviewable candidates until explicitly accepted or edited by a human reviewer"
        size="xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-700">Processing Run:</span>
              {processings.length > 0 ? (
                <select
                  value={selectedProcId || ''}
                  onChange={(e) => loadAiProcessings(aiDoc, e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  {processings.map((p) => (
                    <option key={p._id} value={p._id}>
                      {(p.status || p.processingStatus)} ({formatDate(p.createdAt, true)})
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-slate-500">Not processed yet</span>
              )}
              {activeProc && <StatusBadge value={activeProc.status || activeProc.processingStatus} />}
            </div>

            <div className="flex flex-wrap gap-2">
              {can(PERMISSIONS.AI_PROCESS_DOCUMENT) && (
                <button
                  type="button"
                  onClick={handleTriggerAi}
                  disabled={loadingAi}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <Cpu className="h-3.5 w-3.5" />
                  Run AI Extraction
                </button>
              )}
              {can(PERMISSIONS.AI_APPROVE_EXTRACTION) &&
                activeProc &&
                (activeProc.status || activeProc.processingStatus) !== 'APPROVED' && (
                  <button
                    type="button"
                    onClick={handleApproveOverallExtraction}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve Extraction
                  </button>
                )}
            </div>
          </div>

          {activeProc?.errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <strong>Processing Notice:</strong> {activeProc.errorMessage}
            </div>
          )}

          {loadingAi ? (
            <LoadingSpinner label="Loading OCR & structured fields..." />
          ) : reviewFields.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No extracted fields available for this processing run yet. Click &ldquo;Run AI Extraction&rdquo; to analyze the document.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Field</th>
                    <th className="px-3 py-2.5">Extracted / Reviewed Value</th>
                    <th className="px-3 py-2.5">Confidence & Evidence</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Review Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reviewFields.map((f) => {
                    const displayVal = f.reviewedValue ?? f.extractedValue ?? f.value;
                    const isEditing = editingFieldId === f._id;
                    return (
                      <tr key={f._id}>
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-800">
                          {f.fieldPath || f.fieldKey || f.fieldName}
                        </td>
                        <td className="px-3 py-2.5">
                          {isEditing ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editingFieldVal}
                                onChange={(e) => setEditingFieldVal(e.target.value)}
                                className="rounded border border-brand-400 px-2 py-1 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleFieldAction(f._id, 'edit', {
                                    value: editingFieldVal,
                                    reviewStatus: 'EDITED',
                                  })
                                }
                                className="rounded bg-brand-600 px-2 py-1 text-white"
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <span className="font-medium text-slate-900">
                              {displayVal === null || displayVal === undefined
                                ? 'MISSING'
                                : String(displayVal)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">
                          <div>Conf: {Math.round((f.confidence || 0) * 100)}%</div>
                          {f.source?.evidenceText && (
                            <div className="max-w-xs truncate italic">
                              p.{f.source?.page || 1}: &ldquo;{f.source.evidenceText}&rdquo;
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge value={f.reviewStatus} />
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {can(PERMISSIONS.AI_REVIEW_EXTRACTION) && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleFieldAction(f._id, 'approve')}
                                title="Accept / Approve Field"
                                aria-label={`Approve field ${f.fieldName || f.fieldKey || ''}`}
                                className="rounded p-1 text-emerald-700 hover:bg-emerald-50"
                              >
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingFieldId(f._id);
                                  setEditingFieldVal(displayVal ?? '');
                                }}
                                title="Edit Field"
                                aria-label={`Edit field ${f.fieldName || f.fieldKey || ''}`}
                                className="rounded p-1 text-brand-700 hover:bg-brand-50"
                              >
                                <Edit3 className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleFieldAction(f._id, 'reject', {
                                    reason: 'Rejected during human review',
                                  })
                                }
                                title="Reject Field"
                                aria-label={`Reject field ${f.fieldName || f.fieldKey || ''}`}
                                className="rounded p-1 text-rose-700 hover:bg-rose-50"
                              >
                                <XCircle className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>

      <ContextualAiModal
        open={aiAssist.open}
        onClose={() => setAiAssist({ open: false, id: '', label: '' })}
        title={`Document AI Assistant — ${aiAssist.label}`}
        contextEntityType="DOCUMENT"
        contextEntityId={aiAssist.id}
        contextLabel={aiAssist.label}
        suggestedQuestions={[
          'Summarize this document and its extracted information status.',
          'What missing fields or validation checks remain on this document?',
        ]}
      />
    </AppShell>
  );
}
