'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Eye, Plus, ShoppingCart, Trash2, XCircle } from 'lucide-react';
import { ContextualAiButton, ContextualAiModal } from '@/components/ai/ContextualAiPanel';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSpinner } from '@/components/ui/States';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatCurrency, formatDate } from '@/lib/format';

export default function QuotationsPage() {
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [rows, setRows] = useState([]);
  const [buyers, setBuyers] = useState([]);
  const [productsList, setProductsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    buyerId: '',
    validUntil: new Date(Date.now() + 30 * 86400 * 1000).toISOString().slice(0, 10),
    currency: 'USD',
    incoterm: 'FOB',
    paymentTerms: '30% advance, 70% against BL',
    notes: '',
    lineItems: [
      { productId: '', productName: '', unitOfMeasurement: 'PCS', quantity: 100, unitPrice: 12 },
    ],
  });

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailQuotation, setDetailQuotation] = useState(null);
  const [aiAssist, setAiAssist] = useState({ open: false, id: '', label: '' });
  const [versions, setVersions] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [qRes, bRes, pRes] = await Promise.all([
        apiClient.get('/quotations', {
          params: {
            page,
            limit: 15,
            ...(search.trim() ? { search: search.trim() } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        }),
        can(PERMISSIONS.BUYERS_READ)
          ? apiClient.get('/buyers', { params: { limit: 100 } })
          : Promise.resolve(null),
        can(PERMISSIONS.PRODUCTS_READ)
          ? apiClient.get('/products', { params: { limit: 100 } })
          : Promise.resolve(null),
      ]);
      setRows(qRes?.data?.quotations || qRes?.data?.items || []);
      setMeta({
        total: qRes?.meta?.total ?? 0,
        totalPages: qRes?.meta?.totalPages ?? 1,
      });
      setBuyers(bRes?.data?.buyers || []);
      setProductsList(pRes?.data?.products || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, page, search, statusFilter, can]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const addLineItem = () => {
    setForm((prev) => ({
      ...prev,
      lineItems: [
        ...prev.lineItems,
        { productId: '', productName: '', unitOfMeasurement: 'PCS', quantity: 1, unitPrice: 0 },
      ],
    }));
  };

  const updateLineItem = (idx, patch) => {
    setForm((prev) => {
      const next = [...prev.lineItems];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, lineItems: next };
    });
  };

  const removeLineItem = (idx) => {
    setForm((prev) => ({
      ...prev,
      lineItems: prev.lineItems.filter((_, i) => i !== idx),
    }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.post('/quotations', {
        buyerId: form.buyerId,
        validUntil: new Date(form.validUntil).toISOString(),
        currency: form.currency.trim().toUpperCase(),
        incoterm: form.incoterm.trim().toUpperCase(),
        paymentTerms: form.paymentTerms.trim(),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        lineItems: form.lineItems.map((item) => ({
          ...(item.productId ? { productId: item.productId } : {}),
          productName: item.productName.trim(),
          unitOfMeasurement: (item.unitOfMeasurement || 'PCS').toUpperCase(),
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice),
        })),
      });
      toast.success('Quotation created with backend-calculated totals');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openDetails = async (quotation) => {
    setDetailQuotation(quotation);
    setDetailOpen(true);
    setLoadingDetail(true);
    try {
      const res = await apiClient.get(`/quotations/${quotation._id}/versions`);
      setVersions(res?.data?.versions || []);
    } catch {
      setVersions([]);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleApprove = async (quotation) => {
    try {
      await apiClient.post(`/quotations/${quotation._id}/approve`, {});
      toast.success(`Quotation ${quotation.quotationNumber} approved`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleReject = async (quotation) => {
    const reason = window.prompt('Rejection reason (optional):') || '';
    try {
      await apiClient.post(`/quotations/${quotation._id}/reject`, reason ? { reason } : {});
      toast.success(`Quotation ${quotation.quotationNumber} rejected`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleStatusUpdate = async (quotation, status) => {
    try {
      await apiClient.patch(`/quotations/${quotation._id}`, { status });
      toast.success(`Quotation ${quotation.quotationNumber} marked ${status}`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleConvertToOrder = async (quotation) => {
    try {
      await apiClient.post(`/quotations/${quotation._id}/convert-to-order`, {});
      toast.success(`Converted ${quotation.quotationNumber} into an export order`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'quotationNumber',
      label: 'Quotation #',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">
            {row.quotationNumber || row._id}
          </p>
          <p className="text-[11px] text-slate-500">
            v{row.version || 1} · Valid until {formatDate(row.validUntil)}
          </p>
        </div>
      ),
    },
    {
      key: 'buyer',
      label: 'Buyer',
      render: (row) => row.buyerId?.buyerName || '—',
    },
    {
      key: 'totalAmount',
      label: 'Authoritative Total',
      render: (row) => (
        <div className="tabular-nums">
          <p className="font-semibold text-slate-900">
            {formatCurrency(row.totalAmount, row.currency)}
          </p>
          <p className="text-[11px] text-slate-500">
            {row.incoterm || '—'} · {(row.lineItems || []).length} items
          </p>
        </div>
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
            onClick={() => openDetails(row)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            title="View financial breakdown & versions"
          >
            <Eye className="h-4 w-4" />
          </button>
          <ContextualAiButton
            size="xs"
            onClick={() =>
              setAiAssist({ open: true, id: row._id, label: row.quotationNumber || 'Quotation' })
            }
          />
          {can(PERMISSIONS.QUOTATIONS_APPROVE) &&
            ['DRAFT', 'UNDER_REVIEW'].includes(row.status) && (
              <>
                <button
                  type="button"
                  onClick={() => handleApprove(row)}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => handleReject(row)}
                  className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </button>
              </>
            )}
          {can(PERMISSIONS.QUOTATIONS_WRITE) && row.status === 'APPROVED' && (
            <button
              type="button"
              onClick={() => handleStatusUpdate(row, 'SENT')}
              className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Mark Sent
            </button>
          )}
          {can(PERMISSIONS.QUOTATIONS_WRITE) && row.status === 'SENT' && (
              <button
                type="button"
                onClick={() => handleStatusUpdate(row, 'ACCEPTED')}
                className="rounded-md bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
              >
                Mark Accepted
              </button>
            )}
          {can(PERMISSIONS.QUOTATIONS_CONVERT) && row.status === 'ACCEPTED' && (
              <button
                type="button"
                onClick={() => handleConvertToOrder(row)}
                className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                To Order
              </button>
            )}
        </div>
      ),
    },
  ];

  return (
    <AppShell
      title="Commercial Quotations"
      subtitle="Backend decimal-safe pricing, approval controls, versioning, and order conversion"
      actions={
        can(PERMISSIONS.QUOTATIONS_WRITE) && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            New Quotation
          </button>
        )
      }
    >
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        error={error}
        onRetry={loadData}
        searchValue={search}
        onSearchChange={(val) => {
          setPage(1);
          setSearch(val);
        }}
        searchPlaceholder="Search quotation number..."
        filters={
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">DRAFT</option>
            <option value="UNDER_REVIEW">UNDER REVIEW</option>
            <option value="APPROVED">APPROVED</option>
            <option value="CONVERTED_TO_ORDER">CONVERTED TO ORDER</option>
            <option value="REJECTED">REJECTED</option>
          </select>
        }
        emptyTitle="No quotations yet"
        emptyDescription="Create a quotation from an enquiry or directly for a buyer."
        page={page}
        totalPages={meta.totalPages}
        totalItems={meta.total}
        onPageChange={setPage}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Quotation">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Buyer *</label>
              <select
                required
                value={form.buyerId}
                onChange={(e) => setForm({ ...form, buyerId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select Buyer...</option>
                {buyers.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.buyerName} ({b.country})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Currency *</label>
              <input
                type="text"
                required
                maxLength={3}
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Valid Until *</label>
              <input
                type="date"
                required
                value={form.validUntil}
                onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase text-slate-600">Line Items *</label>
              <button
                type="button"
                onClick={addLineItem}
                className="text-xs font-semibold text-brand-600 hover:text-brand-700"
              >
                + Add Line Item
              </button>
            </div>
            {form.lineItems.map((item, idx) => (
              <div key={idx} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12">
                <select
                  value={item.productId}
                  onChange={(e) => {
                    const p = productsList.find((x) => x._id === e.target.value);
                    updateLineItem(idx, {
                      productId: e.target.value,
                      productName: p ? p.productName : item.productName,
                      unitOfMeasurement: p?.unitOfMeasurement || item.unitOfMeasurement,
                    });
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
                >
                  <option value="">Catalog Link...</option>
                  {productsList.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.productName}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="Product name *"
                  value={item.productName}
                  onChange={(e) => updateLineItem(idx, { productName: e.target.value })}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                />
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="Qty"
                  value={item.quantity}
                  onChange={(e) => updateLineItem(idx, { quantity: e.target.value })}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                />
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  placeholder="Unit Price"
                  value={item.unitPrice}
                  onChange={(e) => updateLineItem(idx, { unitPrice: e.target.value })}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                />
                <button
                  type="button"
                  disabled={form.lineItems.length <= 1}
                  onClick={() => removeLineItem(idx)}
                  className="flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-40 sm:col-span-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Incoterm</label>
              <input
                type="text"
                value={form.incoterm}
                onChange={(e) => setForm({ ...form, incoterm: e.target.value.toUpperCase() })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Payment Terms</label>
              <input
                type="text"
                value={form.paymentTerms}
                onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {saving ? 'Calculating...' : 'Create Quotation'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={`Quotation ${detailQuotation?.quotationNumber || ''}`}
        subtitle="Backend-authoritative financial breakdown and version audit"
      >
        {loadingDetail ? (
          <LoadingSpinner />
        ) : (
          detailQuotation && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-4">
                <div>
                  <span className="text-slate-500">Status</span>
                  <div className="mt-1">
                    <StatusBadge value={detailQuotation.status} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Subtotal</span>
                  <p className="mt-1 font-semibold">
                    {formatCurrency(detailQuotation.subtotal, detailQuotation.currency)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Total Amount</span>
                  <p className="mt-1 font-bold text-slate-900">
                    {formatCurrency(detailQuotation.totalAmount, detailQuotation.currency)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Incoterm</span>
                  <p className="mt-1 font-semibold">{detailQuotation.incoterm || '—'}</p>
                </div>
              </div>

              <div>
                <h4 className="mb-2 font-semibold text-slate-700">Line Items</h4>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {(detailQuotation.lineItems || []).map((li, i) => (
                    <div key={i} className="flex items-center justify-between px-3 py-2">
                      <span>
                        {li.productName} ({li.quantity} × {formatCurrency(li.unitPrice, detailQuotation.currency)})
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(li.lineTotal, detailQuotation.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {versions.length > 0 && (
                <div>
                  <h4 className="mb-2 font-semibold text-slate-700">Versions ({versions.length})</h4>
                  <div className="space-y-1.5">
                    {versions.map((v) => (
                      <div key={v._id} className="flex items-center justify-between rounded border border-slate-200 px-3 py-2">
                        <span>
                          v{v.version} — {formatDate(v.createdAt)}
                        </span>
                        <StatusBadge value={v.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        )}
      </Modal>

      <ContextualAiModal
        open={aiAssist.open}
        onClose={() => setAiAssist({ open: false, id: '', label: '' })}
        title={`Quotation AI Assistance — ${aiAssist.label}`}
        contextEntityType="QUOTATION"
        contextEntityId={aiAssist.id}
        contextLabel={aiAssist.label}
        suggestedQuestions={[
          'Explain this quotation status and the next workflow step.',
          'What fields or pricing inputs should be reviewed before approval?',
        ]}
      />
    </AppShell>
  );
}
