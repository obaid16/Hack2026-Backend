'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eye, Pencil, Plus, ShoppingCart, Trash2, XCircle } from 'lucide-react';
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
  const [createErrors, setCreateErrors] = useState({});
  const [busyRowId, setBusyRowId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editQuotation, setEditQuotation] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editErrors, setEditErrors] = useState({});
  const [editForm, setEditForm] = useState({
    validUntil: '',
    incoterm: 'FOB',
    paymentTerms: '',
    deliveryTerms: '',
    shippingTerms: '',
    notes: '',
    lineItems: [],
  });

  const canRef = useRef(can);
  canRef.current = can;
  const requestSeqRef = useRef(0);

  const loadReferenceData = useCallback(async () => {
    if (!activeCompanyId) {
      setBuyers([]);
      setProductsList([]);
      return;
    }
    const [bRes, pRes] = await Promise.allSettled([
      canRef.current(PERMISSIONS.BUYERS_READ)
        ? apiClient.get('/buyers', { params: { limit: 100 } })
        : Promise.resolve(null),
      canRef.current(PERMISSIONS.PRODUCTS_READ)
        ? apiClient.get('/products', { params: { limit: 100 } })
        : Promise.resolve(null),
    ]);
    setBuyers(bRes.status === 'fulfilled' ? bRes.value?.data?.buyers || [] : []);
    setProductsList(pRes.status === 'fulfilled' ? pRes.value?.data?.products || [] : []);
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
      const qRes = await apiClient.get('/quotations', {
        params: {
          page,
          limit: 15,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
        },
      });
      if (reqId !== requestSeqRef.current) return;
      setRows(qRes?.data?.quotations || qRes?.data?.items || []);
      setMeta({
        total: qRes?.meta?.total ?? 0,
        totalPages: qRes?.meta?.totalPages ?? 1,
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
  }, [activeCompanyId, page, search, statusFilter]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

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

  const validateCreateForm = () => {
    const nextErrors = {};
    if (!form.buyerId) {
      nextErrors.buyerId = 'Please select a buyer.';
    }
    const currencyCode = form.currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currencyCode)) {
      nextErrors.currency = 'Enter a 3-letter ISO currency code (e.g. USD).';
    }
    if (!form.validUntil || Number.isNaN(new Date(form.validUntil).getTime())) {
      nextErrors.validUntil = 'Please select a valid expiry date.';
    }
    const incotermValue = form.incoterm.trim().toUpperCase();
    if (incotermValue && (incotermValue.length < 2 || incotermValue.length > 10)) {
      nextErrors.incoterm = 'Incoterm must be 2 to 10 characters.';
    }
    if (!Array.isArray(form.lineItems) || form.lineItems.length === 0) {
      nextErrors.lineItems = 'Add at least one line item.';
    } else {
      const invalidItem = form.lineItems.find(
        (item) =>
          !item.productName?.trim() ||
          !Number.isFinite(Number(item.quantity)) ||
          Number(item.quantity) <= 0 ||
          !Number.isFinite(Number(item.unitPrice)) ||
          Number(item.unitPrice) < 0
      );
      if (invalidItem) {
        nextErrors.lineItems =
          'Each line item requires a product name, quantity greater than 0, and a non-negative unit price.';
      }
    }
    setCreateErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!validateCreateForm()) return;
    setSaving(true);
    try {
      const incotermValue = form.incoterm.trim().toUpperCase();
      const paymentTermsValue = form.paymentTerms.trim();
      const notesValue = form.notes.trim();
      await apiClient.post('/quotations', {
        buyerId: form.buyerId,
        validUntil: new Date(form.validUntil).toISOString(),
        currency: form.currency.trim().toUpperCase(),
        ...(incotermValue ? { incoterm: incotermValue } : {}),
        ...(paymentTermsValue ? { paymentTerms: paymentTermsValue } : {}),
        ...(notesValue ? { notes: notesValue } : {}),
        lineItems: form.lineItems.map((item) => {
          const uom = item.unitOfMeasurement?.trim().toUpperCase();
          return {
            ...(item.productId ? { productId: item.productId } : {}),
            productName: item.productName.trim(),
            ...(uom ? { unitOfMeasurement: uom } : {}),
            quantity: Number(item.quantity),
            unitPrice: Number(item.unitPrice),
          };
        }),
      });
      toast.success('Quotation created with backend-calculated totals');
      setCreateErrors({});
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
    setVersions([]);
    setDetailOpen(true);
    setLoadingDetail(true);
    try {
      const [detailRes, versionsRes] = await Promise.allSettled([
        apiClient.get(`/quotations/${quotation._id}`),
        apiClient.get(`/quotations/${quotation._id}/versions`),
      ]);
      if (detailRes.status === 'fulfilled' && detailRes.value?.data?.quotation) {
        setDetailQuotation(detailRes.value.data.quotation);
      }
      if (versionsRes.status === 'fulfilled') {
        setVersions(versionsRes.value?.data?.versions || []);
      }
    } catch {
      // Keep row snapshot if detail fetch fails
    } finally {
      setLoadingDetail(false);
    }
  };

  const openEditQuotation = (quotation) => {
    setEditQuotation(quotation);
    setEditErrors({});
    setEditForm({
      validUntil: quotation.validUntil
        ? new Date(quotation.validUntil).toISOString().slice(0, 10)
        : '',
      incoterm: quotation.incoterm || 'FOB',
      paymentTerms: quotation.paymentTerms || '',
      deliveryTerms: quotation.deliveryTerms || '',
      shippingTerms: quotation.shippingTerms || '',
      notes: quotation.notes || '',
      lineItems: (quotation.lineItems || []).map((li) => ({
        productId: li.productId || '',
        productName: li.productName || '',
        unitOfMeasurement: li.unitOfMeasurement || 'PCS',
        quantity: Number(li.quantity || 1),
        unitPrice: Number(li.unitPrice ?? 0),
      })),
    });
    setEditOpen(true);
  };

  const updateEditLineItem = (idx, patch) => {
    setEditForm((prev) => {
      const next = [...prev.lineItems];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, lineItems: next };
    });
  };

  const handleSaveEditQuotation = async (e) => {
    e.preventDefault();
    if (!editQuotation || savingEdit) return;
    const nextErrors = {};
    if (!editForm.validUntil || Number.isNaN(new Date(editForm.validUntil).getTime())) {
      nextErrors.validUntil = 'Please select a valid expiry date.';
    }
    const incotermVal = editForm.incoterm.trim().toUpperCase();
    if (incotermVal && (incotermVal.length < 2 || incotermVal.length > 10)) {
      nextErrors.incoterm = 'Incoterm must be 2 to 10 characters.';
    }
    if (!editQuotation.financialsRedacted) {
      if (!editForm.lineItems.length) {
        nextErrors.lineItems = 'Add at least one line item.';
      } else {
        const invalid = editForm.lineItems.find(
          (li) =>
            !li.productName?.trim() ||
            !Number.isFinite(Number(li.quantity)) ||
            Number(li.quantity) <= 0 ||
            !Number.isFinite(Number(li.unitPrice)) ||
            Number(li.unitPrice) < 0
        );
        if (invalid) {
          nextErrors.lineItems =
            'Each line item requires a product name, quantity greater than 0, and a non-negative unit price.';
        }
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setEditErrors(nextErrors);
      return;
    }

    setEditErrors({});
    setSavingEdit(true);
    try {
      await apiClient.patch(`/quotations/${editQuotation._id}`, {
        validUntil: new Date(editForm.validUntil).toISOString(),
        ...(incotermVal ? { incoterm: incotermVal } : {}),
        paymentTerms: editForm.paymentTerms.trim(),
        deliveryTerms: editForm.deliveryTerms.trim(),
        shippingTerms: editForm.shippingTerms.trim(),
        notes: editForm.notes.trim(),
        ...(!editQuotation.financialsRedacted
          ? {
              lineItems: editForm.lineItems.map((li) => ({
                ...(li.productId ? { productId: li.productId } : {}),
                productName: li.productName.trim(),
                unitOfMeasurement: (li.unitOfMeasurement || 'PCS').trim().toUpperCase(),
                quantity: Number(li.quantity),
                unitPrice: Number(li.unitPrice),
              })),
            }
          : {}),
      });
      toast.success(`Quotation ${editQuotation.quotationNumber} updated`);
      setEditOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleApprove = async (quotation) => {
    if (busyRowId) return;
    setBusyRowId(quotation._id);
    try {
      await apiClient.post(`/quotations/${quotation._id}/approve`, {});
      toast.success(`Quotation ${quotation.quotationNumber} approved`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyRowId(null);
    }
  };

  const openRejectModal = (quotation) => {
    setRejectTarget(quotation);
    setRejectReason('');
    setRejectError('');
  };

  const closeRejectModal = () => {
    if (rejecting) return;
    setRejectTarget(null);
    setRejectReason('');
    setRejectError('');
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (rejecting || !rejectTarget) return;
    const trimmedReason = rejectReason.trim();
    if (trimmedReason.length < 3) {
      setRejectError('Rejection reason must be at least 3 characters.');
      return;
    }
    if (trimmedReason.length > 500) {
      setRejectError('Rejection reason cannot exceed 500 characters.');
      return;
    }
    setRejectError('');
    setRejecting(true);
    try {
      await apiClient.post(`/quotations/${rejectTarget._id}/reject`, { reason: trimmedReason });
      toast.success(`Quotation ${rejectTarget.quotationNumber} rejected`);
      setRejectTarget(null);
      setRejectReason('');
      await loadData();
    } catch (err) {
      setRejectError(err.message || 'Unable to reject quotation.');
      toast.error(err.message);
    } finally {
      setRejecting(false);
    }
  };

  const handleStatusUpdate = async (quotation, status) => {
    if (busyRowId) return;
    setBusyRowId(quotation._id);
    try {
      await apiClient.patch(`/quotations/${quotation._id}`, { status });
      toast.success(`Quotation ${quotation.quotationNumber} marked ${status}`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyRowId(null);
    }
  };

  const handleConvertToOrder = async (quotation) => {
    if (busyRowId) return;
    setBusyRowId(quotation._id);
    try {
      await apiClient.post(`/quotations/${quotation._id}/convert-to-order`, {});
      toast.success(`Converted ${quotation.quotationNumber} into an export order`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyRowId(null);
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
            aria-label={`View details for quotation ${row.quotationNumber || row._id}`}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            title="View financial breakdown & versions"
          >
            <Eye className="h-4 w-4" />
          </button>
          {can(PERMISSIONS.QUOTATIONS_WRITE) &&
            ['DRAFT', 'UNDER_REVIEW'].includes(row.status) && (
              <button
                type="button"
                disabled={busyRowId === row._id}
                onClick={() => openEditQuotation(row)}
                aria-label={`Edit quotation ${row.quotationNumber || row._id}`}
                title="Edit draft quotation"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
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
                  disabled={busyRowId === row._id}
                  onClick={() => handleApprove(row)}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </button>
                <button
                  type="button"
                  disabled={busyRowId === row._id}
                  onClick={() => openRejectModal(row)}
                  className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </button>
              </>
            )}
          {can(PERMISSIONS.QUOTATIONS_WRITE) && row.status === 'APPROVED' && (
            <button
              type="button"
              disabled={busyRowId === row._id}
              onClick={() => handleStatusUpdate(row, 'SENT')}
              className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Mark Sent
            </button>
          )}
          {can(PERMISSIONS.QUOTATIONS_WRITE) && row.status === 'SENT' && (
              <button
                type="button"
                disabled={busyRowId === row._id}
                onClick={() => handleStatusUpdate(row, 'ACCEPTED')}
                className="rounded-md bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
              >
                Mark Accepted
              </button>
            )}
          {can(PERMISSIONS.QUOTATIONS_CONVERT) && row.status === 'ACCEPTED' && (
              <button
                type="button"
                disabled={busyRowId === row._id}
                onClick={() => handleConvertToOrder(row)}
                className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-50"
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
            onClick={() => {
              setCreateErrors({});
              setModalOpen(true);
            }}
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
            aria-label="Filter quotations by status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:w-auto"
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

      <Modal open={modalOpen} onClose={() => { if (!saving) setModalOpen(false); }} title="Create Quotation">
        <form onSubmit={handleCreate} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label htmlFor="quot-buyer" className="block text-xs font-semibold text-slate-700">Buyer *</label>
              <select
                id="quot-buyer"
                aria-required="true"
                aria-invalid={Boolean(createErrors.buyerId)}
                aria-describedby={createErrors.buyerId ? 'quot-buyer-err' : undefined}
                value={form.buyerId}
                onChange={(e) => {
                  setForm({ ...form, buyerId: e.target.value });
                  setCreateErrors((prev) => ({ ...prev, buyerId: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select Buyer...</option>
                {buyers.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.buyerName} ({b.country})
                  </option>
                ))}
              </select>
              {createErrors.buyerId && (
                <p id="quot-buyer-err" role="alert" className="mt-1 text-xs text-rose-600">{createErrors.buyerId}</p>
              )}
            </div>
            <div>
              <label htmlFor="quot-currency" className="block text-xs font-semibold text-slate-700">Currency *</label>
              <input
                id="quot-currency"
                type="text"
                aria-required="true"
                aria-invalid={Boolean(createErrors.currency)}
                aria-describedby={createErrors.currency ? 'quot-currency-err' : undefined}
                maxLength={3}
                value={form.currency}
                onChange={(e) => {
                  setForm({ ...form, currency: e.target.value.toUpperCase() });
                  setCreateErrors((prev) => ({ ...prev, currency: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
              {createErrors.currency && (
                <p id="quot-currency-err" role="alert" className="mt-1 text-xs text-rose-600">{createErrors.currency}</p>
              )}
            </div>
            <div>
              <label htmlFor="quot-valid-until" className="block text-xs font-semibold text-slate-700">Valid Until *</label>
              <input
                id="quot-valid-until"
                type="date"
                aria-required="true"
                aria-invalid={Boolean(createErrors.validUntil)}
                aria-describedby={createErrors.validUntil ? 'quot-valid-until-err' : undefined}
                value={form.validUntil}
                onChange={(e) => {
                  setForm({ ...form, validUntil: e.target.value });
                  setCreateErrors((prev) => ({ ...prev, validUntil: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {createErrors.validUntil && (
                <p id="quot-valid-until-err" role="alert" className="mt-1 text-xs text-rose-600">{createErrors.validUntil}</p>
              )}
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
                  aria-label={`Catalog link row ${idx + 1}`}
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
                  placeholder="Product name *"
                  aria-label={`Product name row ${idx + 1}`}
                  value={item.productName}
                  onChange={(e) => {
                    updateLineItem(idx, { productName: e.target.value });
                    setCreateErrors((prev) => ({ ...prev, lineItems: undefined }));
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
                />
                <input
                  type="text"
                  maxLength={20}
                  placeholder="UOM"
                  aria-label={`Unit row ${idx + 1}`}
                  value={item.unitOfMeasurement}
                  onChange={(e) => updateLineItem(idx, { unitOfMeasurement: e.target.value.toUpperCase() })}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs uppercase sm:col-span-2"
                />
                <input
                  type="number"
                  min="1"
                  placeholder="Qty"
                  aria-label={`Quantity row ${idx + 1}`}
                  value={item.quantity}
                  onChange={(e) => {
                    updateLineItem(idx, { quantity: e.target.value });
                    setCreateErrors((prev) => ({ ...prev, lineItems: undefined }));
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-1"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Unit Price"
                  aria-label={`Unit price row ${idx + 1}`}
                  value={item.unitPrice}
                  onChange={(e) => {
                    updateLineItem(idx, { unitPrice: e.target.value });
                    setCreateErrors((prev) => ({ ...prev, lineItems: undefined }));
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                />
                <button
                  type="button"
                  aria-label={`Remove line item ${idx + 1}`}
                  disabled={form.lineItems.length <= 1}
                  onClick={() => removeLineItem(idx)}
                  className="flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-40 sm:col-span-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {createErrors.lineItems && (
              <p role="alert" className="text-xs text-rose-600">{createErrors.lineItems}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="quot-incoterm" className="block text-xs font-semibold text-slate-700">Incoterm</label>
              <input
                id="quot-incoterm"
                type="text"
                maxLength={10}
                value={form.incoterm}
                onChange={(e) => {
                  setForm({ ...form, incoterm: e.target.value.toUpperCase() });
                  setCreateErrors((prev) => ({ ...prev, incoterm: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
              {createErrors.incoterm && (
                <p role="alert" className="mt-1 text-xs text-rose-600">{createErrors.incoterm}</p>
              )}
            </div>
            <div>
              <label htmlFor="quot-payment-terms" className="block text-xs font-semibold text-slate-700">Payment Terms</label>
              <input
                id="quot-payment-terms"
                type="text"
                value={form.paymentTerms}
                onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="quot-notes" className="block text-xs font-semibold text-slate-700">Notes (optional)</label>
            <textarea
              id="quot-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Delivery terms, packaging notes, or buyer remarks"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50"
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
        title={`Quotation Details — ${detailQuotation?.quotationNumber || ''}`}
        subtitle="Buyer details, line items, taxes, totals, terms, and version history"
        size="xl"
      >
        {loadingDetail && !detailQuotation ? (
          <LoadingSpinner />
        ) : (
          detailQuotation && (
            <div className="space-y-5 text-xs">
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <span className="text-slate-500">Status</span>
                  <div className="mt-1">
                    <StatusBadge value={detailQuotation.status} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Version &amp; Dates</span>
                  <p className="mt-1 font-semibold text-slate-900">
                    v{detailQuotation.version || 1}
                    {detailQuotation.enquiryId?.enquiryNumber
                      ? ` · Enquiry ${detailQuotation.enquiryId.enquiryNumber}`
                      : ''}
                  </p>
                  <p className="text-slate-600">
                    Valid until {formatDate(detailQuotation.validUntil)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Incoterm &amp; Currency</span>
                  <p className="mt-1 font-semibold text-slate-900">
                    {detailQuotation.incoterm || '—'} · {detailQuotation.currency || '—'}
                  </p>
                  <p className="text-slate-600">
                    Quoted: {formatDate(detailQuotation.quotationDate || detailQuotation.createdAt)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Authoritative Total</span>
                  <p className="mt-1 text-sm font-bold text-slate-900 tabular-nums">
                    {detailQuotation.financialsRedacted
                      ? 'Restricted'
                      : formatCurrency(detailQuotation.totalAmount, detailQuotation.currency)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3.5">
                  <h4 className="mb-2 font-semibold uppercase tracking-wide text-slate-500">
                    Buyer Information
                  </h4>
                  <dl className="grid grid-cols-2 gap-2">
                    <div>
                      <dt className="text-slate-500">Buyer Name</dt>
                      <dd className="font-medium text-slate-900">
                        {detailQuotation.buyerId?.buyerName || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Company</dt>
                      <dd className="font-medium text-slate-900">
                        {detailQuotation.buyerId?.companyName || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Country</dt>
                      <dd className="font-medium text-slate-900">
                        {detailQuotation.buyerId?.country || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Email</dt>
                      <dd className="font-medium text-slate-900">
                        {detailQuotation.buyerId?.email || '—'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-lg border border-slate-200 p-3.5">
                  <h4 className="mb-2 font-semibold uppercase tracking-wide text-slate-500">
                    Commercial &amp; Delivery Terms
                  </h4>
                  <dl className="grid grid-cols-1 gap-2">
                    <div>
                      <dt className="text-slate-500">Payment Terms</dt>
                      <dd className="font-medium text-slate-900">
                        {detailQuotation.paymentTerms || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Delivery Terms</dt>
                      <dd className="font-medium text-slate-900">
                        {detailQuotation.deliveryTerms || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Shipping Terms</dt>
                      <dd className="font-medium text-slate-900">
                        {detailQuotation.shippingTerms || '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div>
                <h4 className="mb-2 font-semibold text-slate-700">Line Items</h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left">
                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Unit Price</th>
                        <th className="px-3 py-2 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detailQuotation.lineItems || []).map((li, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {li.productName}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {li.quantity} {li.unitOfMeasurement || ''}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {detailQuotation.financialsRedacted
                              ? 'Restricted'
                              : formatCurrency(li.unitPrice, detailQuotation.currency)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">
                            {detailQuotation.financialsRedacted
                              ? 'Restricted'
                              : formatCurrency(li.lineTotal, detailQuotation.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {!detailQuotation.financialsRedacted && (
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-4">
                  <div>
                    <span className="text-slate-500">Subtotal</span>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(detailQuotation.subtotal, detailQuotation.currency)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Discount</span>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(detailQuotation.discount?.amount || 0, detailQuotation.currency)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">
                      Taxes{detailQuotation.tax?.rate ? ` (${detailQuotation.tax.rate}%)` : ''} &amp; Charges
                    </span>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(
                        (detailQuotation.tax?.amount || 0) +
                          (detailQuotation.additionalChargesTotal || 0),
                        detailQuotation.currency
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Total Amount</span>
                    <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                      {formatCurrency(detailQuotation.totalAmount, detailQuotation.currency)}
                    </p>
                  </div>
                </div>
              )}

              {detailQuotation.notes && (
                <div className="rounded-lg border border-slate-200 p-3">
                  <span className="font-semibold text-slate-600">Notes: </span>
                  <span className="text-slate-700">{detailQuotation.notes}</span>
                </div>
              )}

              {detailQuotation.rejectionReason && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-800">
                  <span className="font-semibold">Rejection Reason: </span>
                  <span>{detailQuotation.rejectionReason}</span>
                </div>
              )}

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

      <Modal
        open={editOpen}
        onClose={() => {
          if (!savingEdit) setEditOpen(false);
        }}
        title={`Edit Draft Quotation — ${editQuotation?.quotationNumber || ''}`}
        subtitle="Modify valid-until date, commercial terms, notes, and line items before approval"
      >
        <form onSubmit={handleSaveEditQuotation} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="edit-quot-valid-until" className="block text-xs font-semibold text-slate-700">
                Valid Until *
              </label>
              <input
                id="edit-quot-valid-until"
                type="date"
                value={editForm.validUntil}
                onChange={(e) => {
                  setEditForm({ ...editForm, validUntil: e.target.value });
                  setEditErrors((prev) => ({ ...prev, validUntil: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {editErrors.validUntil && (
                <p role="alert" className="mt-1 text-xs text-rose-600">{editErrors.validUntil}</p>
              )}
            </div>
            <div>
              <label htmlFor="edit-quot-incoterm" className="block text-xs font-semibold text-slate-700">
                Incoterm
              </label>
              <input
                id="edit-quot-incoterm"
                type="text"
                maxLength={10}
                value={editForm.incoterm}
                onChange={(e) => {
                  setEditForm({ ...editForm, incoterm: e.target.value.toUpperCase() });
                  setEditErrors((prev) => ({ ...prev, incoterm: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
              {editErrors.incoterm && (
                <p role="alert" className="mt-1 text-xs text-rose-600">{editErrors.incoterm}</p>
              )}
            </div>
            <div>
              <label htmlFor="edit-quot-payment-terms" className="block text-xs font-semibold text-slate-700">
                Payment Terms
              </label>
              <input
                id="edit-quot-payment-terms"
                type="text"
                value={editForm.paymentTerms}
                onChange={(e) => setEditForm({ ...editForm, paymentTerms: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-quot-delivery-terms" className="block text-xs font-semibold text-slate-700">
                Delivery Terms
              </label>
              <input
                id="edit-quot-delivery-terms"
                type="text"
                value={editForm.deliveryTerms}
                onChange={(e) => setEditForm({ ...editForm, deliveryTerms: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-quot-shipping-terms" className="block text-xs font-semibold text-slate-700">
                Shipping Terms
              </label>
              <input
                id="edit-quot-shipping-terms"
                type="text"
                value={editForm.shippingTerms}
                onChange={(e) => setEditForm({ ...editForm, shippingTerms: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {!editQuotation?.financialsRedacted && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase text-slate-600">
                  Line Items ({editQuotation?.currency || 'USD'})
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setEditForm((prev) => ({
                      ...prev,
                      lineItems: [
                        ...prev.lineItems,
                        { productId: '', productName: '', unitOfMeasurement: 'PCS', quantity: 1, unitPrice: 0 },
                      ],
                    }))
                  }
                  className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                >
                  + Add Line Item
                </button>
              </div>
              {editForm.lineItems.map((li, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-12">
                  <input
                    type="text"
                    aria-label={`Edit quotation product row ${idx + 1}`}
                    value={li.productName}
                    onChange={(e) => {
                      updateEditLineItem(idx, { productName: e.target.value });
                      setEditErrors((prev) => ({ ...prev, lineItems: undefined }));
                    }}
                    placeholder="Product name *"
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5"
                  />
                  <input
                    type="text"
                    aria-label={`Edit quotation unit row ${idx + 1}`}
                    value={li.unitOfMeasurement}
                    onChange={(e) => updateEditLineItem(idx, { unitOfMeasurement: e.target.value.toUpperCase() })}
                    placeholder="UOM"
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs uppercase sm:col-span-2"
                  />
                  <input
                    type="number"
                    min="1"
                    aria-label={`Edit quotation quantity row ${idx + 1}`}
                    value={li.quantity}
                    onChange={(e) => {
                      updateEditLineItem(idx, { quantity: e.target.value });
                      setEditErrors((prev) => ({ ...prev, lineItems: undefined }));
                    }}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    aria-label={`Edit quotation unit price row ${idx + 1}`}
                    value={li.unitPrice}
                    onChange={(e) => {
                      updateEditLineItem(idx, { unitPrice: e.target.value });
                      setEditErrors((prev) => ({ ...prev, lineItems: undefined }));
                    }}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                  />
                  <button
                    type="button"
                    aria-label={`Remove edit quotation row ${idx + 1}`}
                    disabled={editForm.lineItems.length <= 1}
                    onClick={() =>
                      setEditForm((prev) => ({
                        ...prev,
                        lineItems: prev.lineItems.filter((_, i) => i !== idx),
                      }))
                    }
                    className="flex items-center justify-center rounded text-rose-500 hover:bg-rose-50 disabled:opacity-40 sm:col-span-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              {editErrors.lineItems && (
                <p role="alert" className="text-xs text-rose-600">{editErrors.lineItems}</p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="edit-quot-notes" className="block text-xs font-semibold text-slate-700">
              Notes
            </label>
            <textarea
              id="edit-quot-notes"
              rows={2}
              value={editForm.notes}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => setEditOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {savingEdit ? 'Saving...' : 'Save Quotation Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(rejectTarget)}
        onClose={closeRejectModal}
        title={`Reject Quotation${rejectTarget?.quotationNumber ? ` — ${rejectTarget.quotationNumber}` : ''}`}
        size="sm"
      >
        <form onSubmit={handleRejectSubmit} noValidate className="space-y-4">
          <p className="text-xs text-slate-600">
            Provide a reason explaining why this quotation is being rejected. At least 3 characters are required.
          </p>
          <div>
              <label htmlFor="quotation-reject-reason" className="block text-xs font-semibold text-slate-700">
                Rejection Reason *
              </label>
              <textarea
                id="quotation-reject-reason"
                rows={3}
                maxLength={500}
                aria-required="true"
                aria-invalid={Boolean(rejectError)}
                aria-describedby={rejectError ? 'quotation-reject-error' : undefined}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  if (rejectError) setRejectError('');
                }}
                placeholder="Explain why the quotation is being rejected (3–500 characters)"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>Minimum 3 characters required</span>
                <span>{rejectReason.trim().length}/500</span>
              </div>
              {rejectError && (
                <p id="quotation-reject-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
                  {rejectError}
                </p>
              )}
          </div>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={rejecting}
              onClick={closeRejectModal}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={rejecting}
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {rejecting ? 'Rejecting...' : 'Reject Quotation'}
            </button>
          </div>
        </form>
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
