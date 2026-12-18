'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Plus } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

export default function EnquiriesPage() {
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
    destinationCountry: '',
    currency: 'USD',
    requestedIncoterm: 'FOB',
    priority: 'MEDIUM',
    productId: '',
    productName: '',
    requestedQuantity: 100,
    unitOfMeasurement: 'PCS',
    targetPrice: '',
    notes: '',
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
    const [buyerRes, prodRes] = await Promise.allSettled([
      canRef.current(PERMISSIONS.BUYERS_READ)
        ? apiClient.get('/buyers', { params: { limit: 100 } })
        : Promise.resolve(null),
      canRef.current(PERMISSIONS.PRODUCTS_READ)
        ? apiClient.get('/products', { params: { limit: 100 } })
        : Promise.resolve(null),
    ]);
    setBuyers(buyerRes.status === 'fulfilled' ? buyerRes.value?.data?.buyers || [] : []);
    setProductsList(prodRes.status === 'fulfilled' ? prodRes.value?.data?.products || [] : []);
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
      const enqRes = await apiClient.get('/enquiries', {
        params: {
          page,
          limit: 15,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
        },
      });
      if (reqId !== requestSeqRef.current) return;
      setRows(enqRes?.data?.enquiries || enqRes?.data?.items || []);
      setMeta({
        total: enqRes?.meta?.total ?? 0,
        totalPages: enqRes?.meta?.totalPages ?? 1,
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

  const handleSelectProduct = (pid) => {
    const found = productsList.find((p) => p._id === pid);
    setForm((prev) => ({
      ...prev,
      productId: pid,
      productName: found ? found.productName : prev.productName,
      unitOfMeasurement: found?.unitOfMeasurement || prev.unitOfMeasurement,
    }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.post('/enquiries', {
        buyerId: form.buyerId,
        destinationCountry: form.destinationCountry.trim(),
        currency: form.currency.trim().toUpperCase(),
        requestedIncoterm: form.requestedIncoterm.trim().toUpperCase(),
        priority: form.priority,
        products: [
          {
            ...(form.productId ? { productId: form.productId } : {}),
            productName: form.productName.trim(),
            requestedQuantity: Number(form.requestedQuantity),
            unitOfMeasurement: form.unitOfMeasurement.trim().toUpperCase(),
            ...(form.targetPrice !== '' ? { targetPrice: Number(form.targetPrice) } : {}),
          },
        ],
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      });
      toast.success('Enquiry created');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleConvertToQuotation = async (enquiry) => {
    const validUntil = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
    try {
      await apiClient.post(`/enquiries/${enquiry._id}/convert-to-quotation`, {
        validUntil,
        currency: enquiry.currency || 'USD',
      });
      toast.success(`Converted ${enquiry.enquiryNumber} into draft quotation`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleStatusChange = async (enquiry, nextStatus) => {
    try {
      await apiClient.patch(`/enquiries/${enquiry._id}`, { status: nextStatus });
      toast.success('Enquiry status updated');
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'enquiryNumber',
      label: 'Enquiry #',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">
            {row.enquiryNumber || row._id}
          </p>
          <p className="text-[11px] text-slate-500">{formatDate(row.enquiryDate || row.createdAt)}</p>
        </div>
      ),
    },
    {
      key: 'buyer',
      label: 'Buyer & Destination',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">{row.buyerId?.buyerName || 'Buyer'}</p>
          <p className="text-slate-500">{row.destinationCountry}</p>
        </div>
      ),
    },
    {
      key: 'products',
      label: 'Requested Items',
      render: (row) => (
        <div className="text-xs">
          {(row.products || []).map((p, i) => (
            <p key={i}>
              {p.productName} — <strong>{p.requestedQuantity}</strong> {p.unitOfMeasurement || 'PCS'}
            </p>
          ))}
        </div>
      ),
    },
    { key: 'priority', label: 'Priority', render: (row) => <StatusBadge value={row.priority} /> },
    {
      key: 'status',
      label: 'Status',
      render: (row) =>
        can(PERMISSIONS.ENQUIRIES_WRITE) ? (
          <select
            aria-label={`Update status for enquiry ${row.enquiryNumber || 'row'}`}
            value={row.status}
            onChange={(e) => handleStatusChange(row, e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
          >
            {[
              'NEW',
              'UNDER_REVIEW',
              'NEEDS_INFORMATION',
              'READY_FOR_QUOTATION',
              'QUOTATION_CREATED',
              'ON_HOLD',
              'REJECTED',
              'CONVERTED_TO_ORDER',
              'CLOSED',
            ].map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        ) : (
          <StatusBadge value={row.status} />
        ),
    },
    {
      key: 'actions',
      label: 'Actions',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (row) =>
        can(PERMISSIONS.ENQUIRIES_CONVERT) &&
        row.status !== 'CONVERTED_TO_ORDER' &&
        row.status !== 'CLOSED' && (
          <button
            type="button"
            onClick={() => handleConvertToQuotation(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            Create Quotation
          </button>
        ),
    },
  ];

  return (
    <AppShell
      title="Buyer Enquiries"
      subtitle="Capture inbound product requests and convert them into structured quotations"
      actions={
        can(PERMISSIONS.ENQUIRIES_WRITE) && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            New Enquiry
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
        searchPlaceholder="Search enquiry number or destination..."
        filters={
          <select
            aria-label="Filter enquiries by status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:w-auto"
          >
            <option value="">All Statuses</option>
            <option value="NEW">NEW</option>
            <option value="UNDER_REVIEW">UNDER REVIEW</option>
            <option value="READY_FOR_QUOTATION">READY FOR QUOTATION</option>
            <option value="QUOTATION_CREATED">QUOTATION CREATED</option>
          </select>
        }
        emptyTitle="No enquiries found"
        emptyDescription="Create an enquiry linked to a buyer to start your commercial export workflow."
        page={page}
        totalPages={meta.totalPages}
        totalItems={meta.total}
        onPageChange={setPage}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Buyer Enquiry">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="enq-buyer" className="block text-xs font-semibold text-slate-700">Buyer *</label>
              <select
                id="enq-buyer"
                required
                aria-required="true"
                value={form.buyerId}
                onChange={(e) => {
                  const b = buyers.find((item) => item._id === e.target.value);
                  setForm({
                    ...form,
                    buyerId: e.target.value,
                    destinationCountry: b?.country || form.destinationCountry,
                  });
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
            </div>
            <div>
              <label htmlFor="enq-destination" className="block text-xs font-semibold text-slate-700">Destination Country *</label>
              <input
                id="enq-destination"
                type="text"
                required
                aria-required="true"
                value={form.destinationCountry}
                onChange={(e) => setForm({ ...form, destinationCountry: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="enq-catalog-product" className="block text-xs font-semibold text-slate-700">Catalog Product (optional)</label>
              <select
                id="enq-catalog-product"
                value={form.productId}
                onChange={(e) => handleSelectProduct(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Custom Product Entry</option>
                {productsList.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.productName} ({p.SKU || 'No SKU'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="enq-product-name" className="block text-xs font-semibold text-slate-700">Product Name *</label>
              <input
                id="enq-product-name"
                type="text"
                required
                aria-required="true"
                value={form.productName}
                onChange={(e) => setForm({ ...form, productName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="enq-quantity" className="block text-xs font-semibold text-slate-700">Requested Quantity *</label>
              <input
                id="enq-quantity"
                type="number"
                required
                aria-required="true"
                min="1"
                value={form.requestedQuantity}
                onChange={(e) => setForm({ ...form, requestedQuantity: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="enq-unit" className="block text-xs font-semibold text-slate-700">Unit &amp; Incoterm</label>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input
                  id="enq-unit"
                  type="text"
                  aria-label="Unit of measurement"
                  value={form.unitOfMeasurement}
                  onChange={(e) => setForm({ ...form, unitOfMeasurement: e.target.value.toUpperCase() })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                />
                <input
                  type="text"
                  aria-label="Requested incoterm"
                  value={form.requestedIncoterm}
                  onChange={(e) => setForm({ ...form, requestedIncoterm: e.target.value.toUpperCase() })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                />
              </div>
            </div>
            <div>
              <label htmlFor="enq-currency" className="block text-xs font-semibold text-slate-700">Currency *</label>
              <input
                id="enq-currency"
                type="text"
                required
                maxLength={3}
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label htmlFor="enq-priority" className="block text-xs font-semibold text-slate-700">Priority</label>
              <select
                id="enq-priority"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
            <div>
              <label htmlFor="enq-target-price" className="block text-xs font-semibold text-slate-700">Target Price (optional)</label>
              <input
                id="enq-target-price"
                type="number"
                min="0"
                step="0.01"
                value={form.targetPrice}
                onChange={(e) => setForm({ ...form, targetPrice: e.target.value })}
                placeholder="Target unit price"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="enq-notes" className="block text-xs font-semibold text-slate-700">Notes (optional)</label>
            <textarea
              id="enq-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Packaging specs, target shipping window, or buyer instructions..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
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
              {saving ? 'Creating...' : 'Create Enquiry'}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
