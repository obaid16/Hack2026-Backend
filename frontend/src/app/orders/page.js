'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileSearch, Plus, Ship } from 'lucide-react';
import { ContextualAiButton, ContextualAiModal } from '@/components/ai/ContextualAiPanel';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatCurrency, formatDate } from '@/lib/format';

export default function OrdersPage() {
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [rows, setRows] = useState([]);
  const [buyers, setBuyers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('search');
      if (q) setSearch(q);
    }
  }, []);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiAssist, setAiAssist] = useState({ open: false, id: '', label: '' });
  const [form, setForm] = useState({
    buyerId: '',
    purchaseOrderNumber: '',
    currency: 'USD',
    incoterm: 'FOB',
    productName: '',
    quantity: 100,
    unitPrice: 10,
  });

  const [compareOpen, setCompareOpen] = useState(false);
  const [compareOrder, setCompareOrder] = useState(null);
  const [comparePoNumber, setComparePoNumber] = useState('');
  const [compareResult, setCompareResult] = useState(null);

  const loadData = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [oRes, bRes] = await Promise.all([
        apiClient.get('/orders', {
          params: {
            page,
            limit: 15,
            ...(search.trim() ? { search: search.trim() } : {}),
            ...(statusFilter ? { orderStatus: statusFilter } : {}),
          },
        }),
        can(PERMISSIONS.BUYERS_READ)
          ? apiClient.get('/buyers', { params: { limit: 100 } })
          : Promise.resolve(null),
      ]);
      setRows(oRes?.data?.orders || oRes?.data?.items || []);
      setMeta({
        total: oRes?.meta?.total ?? 0,
        totalPages: oRes?.meta?.totalPages ?? 1,
      });
      setBuyers(bRes?.data?.buyers || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, page, search, statusFilter, can]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.post('/orders', {
        buyerId: form.buyerId,
        ...(form.purchaseOrderNumber.trim()
          ? { purchaseOrderNumber: form.purchaseOrderNumber.trim() }
          : {}),
        currency: form.currency.trim().toUpperCase(),
        incoterm: form.incoterm.trim().toUpperCase(),
        lineItems: [
          {
            productName: form.productName.trim(),
            unitOfMeasurement: 'PCS',
            quantity: Number(form.quantity),
            unitPrice: Number(form.unitPrice),
          },
        ],
      });
      toast.success('Order created');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async (order) => {
    try {
      await apiClient.post(`/orders/${order._id}/confirm`, {});
      toast.success(`Order ${order.orderNumber} confirmed`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateShipmentFromOrder = async (order) => {
    try {
      await apiClient.post('/shipments', {
        orderId: order._id,
        buyerId: order.buyerId?._id || order.buyerId,
        incoterm: order.incoterm || 'FOB',
        currency: order.currency || 'USD',
      });
      toast.success(`Shipment initialized for ${order.orderNumber}`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleComparePo = async (e) => {
    e.preventDefault();
    if (!compareOrder) return;
    try {
      const res = await apiClient.post(`/orders/${compareOrder._id}/compare-po`, {
        purchaseOrderNumber: comparePoNumber.trim(),
        currency: compareOrder.currency,
        lineItems: (compareOrder.lineItems || []).map((li) => ({
          productName: li.productName,
          quantity: Number(li.quantity),
          unitPrice: Number(li.unitPrice),
        })),
      });
      setCompareResult(res?.data?.comparison || res?.data);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'orderNumber',
      label: 'Order & PO Ref',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">
            {row.orderNumber || row._id}
          </p>
          <p className="text-[11px] text-slate-500">
            PO: {row.purchaseOrderNumber || '—'} · {formatDate(row.createdAt)}
          </p>
        </div>
      ),
    },
    { key: 'buyer', label: 'Buyer', render: (row) => row.buyerId?.buyerName || '—' },
    {
      key: 'totalAmount',
      label: 'Total',
      render: (row) => (
        <span className="font-semibold tabular-nums">
          {formatCurrency(row.totalAmount, row.currency)}
        </span>
      ),
    },
    {
      key: 'orderStatus',
      label: 'Status',
      render: (row) => <StatusBadge value={row.orderStatus || row.status} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (row) => {
        const st = row.orderStatus || row.status;
        return (
          <div className="inline-flex items-center gap-1.5">
            {can(PERMISSIONS.ORDERS_CONFIRM) && st === 'DRAFT' && (
              <button
                type="button"
                onClick={() => handleConfirm(row)}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirm
              </button>
            )}
            {can(PERMISSIONS.ORDERS_WRITE) && (
              <button
                type="button"
                onClick={() => {
                  setCompareOrder(row);
                  setComparePoNumber(row.purchaseOrderNumber || '');
                  setCompareResult(null);
                  setCompareOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileSearch className="h-3.5 w-3.5" />
                Compare PO
              </button>
            )}
            {can(PERMISSIONS.SHIPMENTS_WRITE) && st === 'CONFIRMED' && (
              <button
                type="button"
                onClick={() => handleCreateShipmentFromOrder(row)}
                className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"
              >
                <Ship className="h-3.5 w-3.5" />
                Ship
              </button>
            )}
            <ContextualAiButton
              size="xs"
              onClick={() =>
                setAiAssist({ open: true, id: row._id, label: row.orderNumber || 'Order' })
              }
            />
          </div>
        );
      },
    },
  ];

  return (
    <AppShell
      title="Export Orders"
      subtitle="Purchase order tracking, PO comparison, and order confirmation"
      actions={
        can(PERMISSIONS.ORDERS_WRITE) && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            Create Order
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
        searchPlaceholder="Search order or PO number..."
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
            <option value="CONFIRMED">CONFIRMED</option>
            <option value="IN_PRODUCTION">IN PRODUCTION</option>
            <option value="READY_TO_SHIP">READY TO SHIP</option>
            <option value="SHIPPED">SHIPPED</option>
          </select>
        }
        emptyTitle="No export orders yet"
        emptyDescription="Convert an approved quotation or create a standalone order from a Purchase Order."
        page={page}
        totalPages={meta.totalPages}
        totalItems={meta.total}
        onPageChange={setPage}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New Export Order">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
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
              <label className="block text-xs font-semibold text-slate-700">PO Number</label>
              <input
                type="text"
                value={form.purchaseOrderNumber}
                onChange={(e) => setForm({ ...form, purchaseOrderNumber: e.target.value })}
                placeholder="PO-2026-881"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Product Name *</label>
              <input
                type="text"
                required
                value={form.productName}
                onChange={(e) => setForm({ ...form, productName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Qty *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Price *</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={form.unitPrice}
                  onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Curr *</label>
                <input
                  type="text"
                  required
                  maxLength={3}
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm uppercase"
                />
              </div>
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
              {saving ? 'Creating...' : 'Create Order'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title={`Compare PO vs Order ${compareOrder?.orderNumber || ''}`}
      >
        <form onSubmit={handleComparePo} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Buyer PO Reference</label>
            <input
              type="text"
              value={comparePoNumber}
              onChange={(e) => setComparePoNumber(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            Run Deterministic PO Comparison
          </button>

          {compareResult && (
            <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">
              {JSON.stringify(compareResult, null, 2)}
            </pre>
          )}
        </form>
      </Modal>

      <ContextualAiModal
        open={aiAssist.open}
        onClose={() => setAiAssist({ open: false, id: '', label: '' })}
        title={`Order AI Assistance — ${aiAssist.label}`}
        contextEntityType="ORDER"
        contextEntityId={aiAssist.id}
        contextLabel={aiAssist.label}
        suggestedQuestions={[
          'Explain this order status and readiness for shipment.',
          'What documents and validation checks apply to this order?',
        ]}
      />
    </AppShell>
  );
}
