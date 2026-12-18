'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eye, FileSearch, Pencil, Plus, Ship, Trash2 } from 'lucide-react';
import { ContextualAiButton, ContextualAiModal } from '@/components/ai/ContextualAiPanel';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { ORDER_STATUS, isValidOrderStatus } from '@/constants/statuses';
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
  const [comparingPo, setComparingPo] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailOrder, setDetailOrder] = useState(null);
  const [detailShipments, setDetailShipments] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editOrder, setEditOrder] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editErrors, setEditErrors] = useState({});
  const [editForm, setEditForm] = useState({
    purchaseOrderNumber: '',
    purchaseOrderDate: '',
    incoterm: 'FOB',
    paymentTerms: '',
    deliveryTerms: '',
    requestedDeliveryDate: '',
    notes: '',
    lineItems: [],
  });

  const canRef = useRef(can);
  canRef.current = can;
  const requestSeqRef = useRef(0);

  const loadReferenceData = useCallback(async () => {
    if (!activeCompanyId || !canRef.current(PERMISSIONS.BUYERS_READ)) {
      setBuyers([]);
      return;
    }
    try {
      const bRes = await apiClient.get('/buyers', { params: { limit: 100 } });
      setBuyers(bRes?.data?.buyers || []);
    } catch {
      // Keep dropdown non-blocking if buyer list fails independently
    }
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
      const oRes = await apiClient.get('/orders', {
        params: {
          page,
          limit: 15,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(isValidOrderStatus(statusFilter) ? { orderStatus: statusFilter } : {}),
        },
      });
      if (reqId !== requestSeqRef.current) return;
      setRows(oRes?.data?.orders || oRes?.data?.items || []);
      setMeta({
        total: oRes?.meta?.total ?? 0,
        totalPages: oRes?.meta?.totalPages ?? 1,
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
    if (!compareOrder || comparingPo) return;
    setComparingPo(true);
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
      setCompareResult(res?.data?.comparisonResult || res?.data?.comparison || res?.data);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setComparingPo(false);
    }
  };

  const openOrderDetails = async (order) => {
    setDetailOrder(order);
    setDetailShipments([]);
    setDetailOpen(true);
    setLoadingDetail(true);
    try {
      const [orderRes, shipmentsRes] = await Promise.allSettled([
        apiClient.get(`/orders/${order._id}`),
        can(PERMISSIONS.SHIPMENTS_READ)
          ? apiClient.get(`/orders/${order._id}/shipments`, { params: { limit: 10 } })
          : Promise.resolve(null),
      ]);
      if (orderRes.status === 'fulfilled' && orderRes.value?.data?.order) {
        setDetailOrder(orderRes.value.data.order);
      }
      if (shipmentsRes.status === 'fulfilled' && shipmentsRes.value?.data) {
        setDetailShipments(shipmentsRes.value.data.shipments || shipmentsRes.value.data.items || []);
      }
    } catch {
      // Keep row snapshot if detail lookup fails
    } finally {
      setLoadingDetail(false);
    }
  };

  const openEditOrder = (order) => {
    setEditOrder(order);
    setEditErrors({});
    setEditForm({
      purchaseOrderNumber: order.purchaseOrderNumber || '',
      purchaseOrderDate: order.purchaseOrderDate
        ? new Date(order.purchaseOrderDate).toISOString().slice(0, 10)
        : '',
      incoterm: order.incoterm || 'FOB',
      paymentTerms: order.paymentTerms || '',
      deliveryTerms: order.deliveryTerms || '',
      requestedDeliveryDate: order.requestedDeliveryDate
        ? new Date(order.requestedDeliveryDate).toISOString().slice(0, 10)
        : '',
      notes: order.notes || '',
      lineItems: (order.lineItems || []).map((li) => ({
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

  const canEditOrderLineItems = (order) =>
    !['CONFIRMED', 'SHIPPED', 'COMPLETED', 'CANCELLED'].includes(
      order?.orderStatus || order?.status
    );

  const handleSaveEditOrder = async (e) => {
    e.preventDefault();
    if (!editOrder || savingEdit) return;
    const nextErrors = {};
    const incotermVal = editForm.incoterm.trim().toUpperCase();
    if (incotermVal && (incotermVal.length < 2 || incotermVal.length > 10)) {
      nextErrors.incoterm = 'Incoterm must be 2 to 10 characters.';
    }
    const lineItemsEditable = canEditOrderLineItems(editOrder) && !editOrder.financialsRedacted;
    if (lineItemsEditable) {
      if (!editForm.lineItems.length) {
        nextErrors.lineItems = 'At least one line item is required.';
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
            'Each line item requires a product name, quantity > 0, and non-negative unit price.';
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
      const payload = {
        purchaseOrderNumber: editForm.purchaseOrderNumber.trim(),
        purchaseOrderDate: editForm.purchaseOrderDate
          ? new Date(editForm.purchaseOrderDate).toISOString()
          : null,
        ...(incotermVal ? { incoterm: incotermVal } : {}),
        paymentTerms: editForm.paymentTerms.trim(),
        deliveryTerms: editForm.deliveryTerms.trim(),
        requestedDeliveryDate: editForm.requestedDeliveryDate
          ? new Date(editForm.requestedDeliveryDate).toISOString()
          : null,
        notes: editForm.notes.trim(),
        ...(lineItemsEditable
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
      };
      await apiClient.patch(`/orders/${editOrder._id}`, payload);
      toast.success(`Order ${editOrder.orderNumber} updated`);
      setEditOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingEdit(false);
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
            <button
              type="button"
              onClick={() => openOrderDetails(row)}
              aria-label={`View details for order ${row.orderNumber || row._id}`}
              title="View order details"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <Eye className="h-4 w-4" />
            </button>
            {can(PERMISSIONS.ORDERS_WRITE) &&
              !['COMPLETED', 'CANCELLED'].includes(st) && (
              <button
                type="button"
                onClick={() => openEditOrder(row)}
                aria-label={`Edit order ${row.orderNumber || row._id}`}
                title="Edit order"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
            {can(PERMISSIONS.ORDERS_CONFIRM) &&
              ['DRAFT', 'PO_RECEIVED', 'UNDER_REVIEW', 'NEEDS_CLARIFICATION'].includes(st) && (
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
            {can(PERMISSIONS.SHIPMENTS_WRITE) &&
              ['CONFIRMED', 'PROCUREMENT', 'READY_FOR_SHIPMENT', 'PARTIALLY_SHIPPED'].includes(st) && (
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
            aria-label="Filter orders by status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:w-auto"
          >
            <option value="">All Statuses</option>
            {Object.values(ORDER_STATUS).map((st) => (
              <option key={st} value={st}>
                {st.replace(/_/g, ' ')}
              </option>
            ))}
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
              <label htmlFor="create-order-buyer" className="block text-xs font-semibold text-slate-700">Buyer *</label>
              <select
                id="create-order-buyer"
                required
                aria-required="true"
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
              <label htmlFor="create-order-po" className="block text-xs font-semibold text-slate-700">PO Number</label>
              <input
                id="create-order-po"
                type="text"
                value={form.purchaseOrderNumber}
                onChange={(e) => setForm({ ...form, purchaseOrderNumber: e.target.value })}
                placeholder="PO-2026-881"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="create-order-product" className="block text-xs font-semibold text-slate-700">Product Name *</label>
              <input
                id="create-order-product"
                type="text"
                required
                aria-required="true"
                value={form.productName}
                onChange={(e) => setForm({ ...form, productName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <label htmlFor="create-order-qty" className="block text-xs font-semibold text-slate-700">Qty *</label>
                <input
                  id="create-order-qty"
                  type="number"
                  required
                  aria-required="true"
                  min="1"
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="create-order-price" className="block text-xs font-semibold text-slate-700">Price *</label>
                <input
                  id="create-order-price"
                  type="number"
                  required
                  aria-required="true"
                  min="0"
                  step="0.01"
                  value={form.unitPrice}
                  onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="create-order-curr" className="block text-xs font-semibold text-slate-700">Curr *</label>
                <input
                  id="create-order-curr"
                  type="text"
                  required
                  maxLength={3}
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm uppercase"
                />
              </div>
            </div>
            <div>
              <label htmlFor="create-order-incoterm" className="block text-xs font-semibold text-slate-700">Incoterm</label>
              <input
                id="create-order-incoterm"
                type="text"
                maxLength={10}
                value={form.incoterm}
                onChange={(e) => setForm({ ...form, incoterm: e.target.value.toUpperCase() })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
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
            <label htmlFor="compare-po-ref" className="block text-xs font-semibold text-slate-700">Buyer PO Reference</label>
            <input
              id="compare-po-ref"
              type="text"
              value={comparePoNumber}
              onChange={(e) => setComparePoNumber(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={comparingPo}
            className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {comparingPo ? 'Comparing...' : 'Run Deterministic PO Comparison'}
          </button>

          {compareResult && (() => {
            const comp = compareResult.comparisonResult || compareResult;
            const discrepancies = comp?.discrepancies || [];
            return (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StatusBadge value={comp?.matched ? 'MATCHED' : 'DISCREPANCIES'} />
                    {comp?.comparedAt && (
                      <span className="text-slate-500">
                        Compared {formatDate(comp.comparedAt, true)}
                      </span>
                    )}
                  </div>
                  <span className="font-semibold text-slate-700">
                    {discrepancies.length} issue{discrepancies.length === 1 ? '' : 's'}
                  </span>
                </div>

                {comp?.summary && <p className="text-slate-700">{comp.summary}</p>}

                {discrepancies.length === 0 ? (
                  <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">
                    No discrepancies detected between the order and Purchase Order reference.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
                    {discrepancies.map((d, idx) => (
                      <div key={idx} className="space-y-1 p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {d.field} {d.category ? `(${d.category})` : ''}
                          </span>
                          <StatusBadge value={d.severity || 'WARNING'} />
                        </div>
                        {d.message && <p className="text-slate-600">{d.message}</p>}
                        {(d.quotationValue !== undefined || d.purchaseOrderValue !== undefined) && (
                          <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-slate-500">
                            <div>Order/Quote: {String(d.quotationValue ?? '—')}</div>
                            <div>Buyer PO: {String(d.purchaseOrderValue ?? '—')}</div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <details className="rounded border border-slate-200 bg-white px-3 py-2">
                  <summary className="cursor-pointer font-medium text-slate-600">
                    Technical Details
                  </summary>
                  <pre className="mt-2 max-h-48 overflow-auto rounded bg-slate-900 p-2.5 text-[11px] text-slate-100">
                    {JSON.stringify(compareResult, null, 2)}
                  </pre>
                </details>
              </div>
            );
          })()}
        </form>
      </Modal>

      {/* Order Details Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={`Order Details — ${detailOrder?.orderNumber || ''}`}
        subtitle="Order summary, buyer details, line items, pricing, delivery terms, and status history"
        size="xl"
      >
        {loadingDetail && !detailOrder ? (
          <p className="py-6 text-center text-xs text-slate-500">Loading order details...</p>
        ) : (
          detailOrder && (
            <div className="space-y-5 text-xs">
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <span className="text-slate-500">Order Status</span>
                  <div className="mt-1">
                    <StatusBadge value={detailOrder.orderStatus || detailOrder.status} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Order &amp; PO Reference</span>
                  <p className="mt-1 font-mono font-semibold text-slate-900">
                    {detailOrder.orderNumber || '—'}
                  </p>
                  <p className="text-slate-600">
                    PO: {detailOrder.purchaseOrderNumber || '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Linked Quotation &amp; Dates</span>
                  <p className="mt-1 font-medium text-slate-900">
                    Quote: {detailOrder.quotationId?.quotationNumber || 'Standalone Order'}
                  </p>
                  <p className="text-slate-600">Created: {formatDate(detailOrder.createdAt)}</p>
                </div>
                <div>
                  <span className="text-slate-500">Total Amount</span>
                  <p className="mt-1 text-sm font-bold text-slate-900 tabular-nums">
                    {detailOrder.financialsRedacted
                      ? 'Restricted'
                      : formatCurrency(detailOrder.totalAmount, detailOrder.currency)}
                  </p>
                  <p className="text-slate-600">Currency: {detailOrder.currency || '—'}</p>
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
                        {detailOrder.buyerId?.buyerName || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Company</dt>
                      <dd className="font-medium text-slate-900">
                        {detailOrder.buyerId?.companyName || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Country</dt>
                      <dd className="font-medium text-slate-900">
                        {detailOrder.buyerId?.country || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Email</dt>
                      <dd className="font-medium text-slate-900">
                        {detailOrder.buyerId?.email || '—'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-lg border border-slate-200 p-3.5">
                  <h4 className="mb-2 font-semibold uppercase tracking-wide text-slate-500">
                    Delivery &amp; Commercial Terms
                  </h4>
                  <dl className="grid grid-cols-2 gap-2">
                    <div>
                      <dt className="text-slate-500">Incoterm</dt>
                      <dd className="font-medium text-slate-900">{detailOrder.incoterm || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Requested Delivery</dt>
                      <dd className="font-medium text-slate-900">
                        {detailOrder.requestedDeliveryDate
                          ? formatDate(detailOrder.requestedDeliveryDate)
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Payment Terms</dt>
                      <dd className="font-medium text-slate-900">
                        {detailOrder.paymentTerms || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Delivery Terms</dt>
                      <dd className="font-medium text-slate-900">
                        {detailOrder.deliveryTerms || '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div>
                <h4 className="mb-2 font-semibold text-slate-700">Products &amp; Line Items</h4>
                {(detailOrder.lineItems || []).length === 0 ? (
                  <p className="rounded-lg border border-slate-200 p-3 text-slate-500">
                    No line items recorded.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-200 text-left">
                      <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Product</th>
                          <th className="px-3 py-2">SKU / HS</th>
                          <th className="px-3 py-2 text-right">Qty</th>
                          <th className="px-3 py-2 text-right">Unit Price</th>
                          <th className="px-3 py-2 text-right">Line Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(detailOrder.lineItems || []).map((li, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2 font-medium text-slate-900">
                              {li.productName}
                            </td>
                            <td className="px-3 py-2 text-slate-500">
                              {[li.sku, li.hsCode].filter(Boolean).join(' · ') || '—'}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {li.quantity} {li.unitOfMeasurement || ''}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {detailOrder.financialsRedacted
                                ? 'Restricted'
                                : formatCurrency(li.unitPrice, detailOrder.currency)}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums">
                              {detailOrder.financialsRedacted
                                ? 'Restricted'
                                : formatCurrency(li.lineTotal, detailOrder.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {!detailOrder.financialsRedacted && (
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-4">
                  <div>
                    <span className="text-slate-500">Subtotal</span>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(detailOrder.subtotal, detailOrder.currency)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Discount</span>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(detailOrder.discount?.amount || 0, detailOrder.currency)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Tax &amp; Charges</span>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(
                        (detailOrder.tax?.amount || 0) + (detailOrder.additionalChargesTotal || 0),
                        detailOrder.currency
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Total Amount</span>
                    <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                      {formatCurrency(detailOrder.totalAmount, detailOrder.currency)}
                    </p>
                  </div>
                </div>
              )}

              {detailOrder.notes && (
                <div className="rounded-lg border border-slate-200 p-3">
                  <span className="font-semibold text-slate-600">Notes: </span>
                  <span className="text-slate-700">{detailOrder.notes}</span>
                </div>
              )}

              {detailShipments.length > 0 && (
                <div>
                  <h4 className="mb-2 font-semibold text-slate-700">Linked Shipments</h4>
                  <div className="space-y-1.5">
                    {detailShipments.map((sh) => (
                      <div
                        key={sh._id}
                        className="flex items-center justify-between rounded border border-slate-200 px-3 py-2"
                      >
                        <span className="font-mono font-medium text-slate-900">
                          {sh.shipmentNumber} · {sh.originCountry} → {sh.destinationCountry}
                        </span>
                        <StatusBadge value={sh.shipmentStatus} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 className="mb-2 font-semibold text-slate-700">Status History</h4>
                {(detailOrder.history || []).length === 0 ? (
                  <p className="text-slate-500">No history entries recorded.</p>
                ) : (
                  <div className="space-y-1.5">
                    {detailOrder.history.map((h, i) => (
                      <div
                        key={i}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2"
                      >
                        <div>
                          <span className="font-semibold text-slate-900">{h.action}</span>
                          {h.toStatus && (
                            <span className="ml-2 text-slate-600">
                              {h.fromStatus ? `${h.fromStatus} → ` : ''}
                              {h.toStatus}
                            </span>
                          )}
                          {h.note && <p className="text-slate-500">{h.note}</p>}
                        </div>
                        <span className="text-slate-400">{formatDate(h.changedAt, true)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </Modal>

      {/* Edit Order Modal */}
      <Modal
        open={editOpen}
        onClose={() => {
          if (!savingEdit) setEditOpen(false);
        }}
        title={`Edit Order — ${editOrder?.orderNumber || ''}`}
        subtitle={
          canEditOrderLineItems(editOrder)
            ? 'Update PO references, delivery terms, notes, or line items'
            : 'Line items are locked after order confirmation; PO & delivery terms remain editable'
        }
      >
        <form onSubmit={handleSaveEditOrder} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-order-po-num" className="block text-xs font-semibold text-slate-700">
                PO Number
              </label>
              <input
                id="edit-order-po-num"
                type="text"
                value={editForm.purchaseOrderNumber}
                onChange={(e) => setEditForm({ ...editForm, purchaseOrderNumber: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-order-po-date" className="block text-xs font-semibold text-slate-700">
                PO Date
              </label>
              <input
                id="edit-order-po-date"
                type="date"
                value={editForm.purchaseOrderDate}
                onChange={(e) => setEditForm({ ...editForm, purchaseOrderDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-order-incoterm" className="block text-xs font-semibold text-slate-700">
                Incoterm
              </label>
              <input
                id="edit-order-incoterm"
                type="text"
                maxLength={10}
                aria-invalid={editErrors.incoterm ? 'true' : undefined}
                aria-describedby={editErrors.incoterm ? 'edit-order-incoterm-err' : undefined}
                value={editForm.incoterm}
                onChange={(e) => {
                  setEditForm({ ...editForm, incoterm: e.target.value.toUpperCase() });
                  setEditErrors((prev) => ({ ...prev, incoterm: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
              {editErrors.incoterm && (
                <p id="edit-order-incoterm-err" role="alert" className="mt-1 text-xs text-rose-600">{editErrors.incoterm}</p>
              )}
            </div>
            <div>
              <label htmlFor="edit-order-delivery-date" className="block text-xs font-semibold text-slate-700">
                Requested Delivery Date
              </label>
              <input
                id="edit-order-delivery-date"
                type="date"
                value={editForm.requestedDeliveryDate}
                onChange={(e) => setEditForm({ ...editForm, requestedDeliveryDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-order-payment-terms" className="block text-xs font-semibold text-slate-700">
                Payment Terms
              </label>
              <input
                id="edit-order-payment-terms"
                type="text"
                value={editForm.paymentTerms}
                onChange={(e) => setEditForm({ ...editForm, paymentTerms: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-order-delivery-terms" className="block text-xs font-semibold text-slate-700">
                Delivery Terms
              </label>
              <input
                id="edit-order-delivery-terms"
                type="text"
                value={editForm.deliveryTerms}
                onChange={(e) => setEditForm({ ...editForm, deliveryTerms: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {canEditOrderLineItems(editOrder) && !editOrder?.financialsRedacted && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase text-slate-600">
                Line Items ({editOrder?.currency || 'USD'})
              </label>
              {editForm.lineItems.map((li, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-12">
                  <input
                    type="text"
                    aria-label={`Edit order product row ${idx + 1}`}
                    aria-invalid={editErrors.lineItems ? 'true' : undefined}
                    aria-describedby={editErrors.lineItems ? 'edit-order-line-items-err' : undefined}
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
                    aria-label={`Edit order unit row ${idx + 1}`}
                    value={li.unitOfMeasurement}
                    onChange={(e) => updateEditLineItem(idx, { unitOfMeasurement: e.target.value.toUpperCase() })}
                    placeholder="UOM"
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs uppercase sm:col-span-2"
                  />
                  <input
                    type="number"
                    min="1"
                    aria-label={`Edit order quantity row ${idx + 1}`}
                    aria-invalid={editErrors.lineItems ? 'true' : undefined}
                    aria-describedby={editErrors.lineItems ? 'edit-order-line-items-err' : undefined}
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
                    aria-label={`Edit order unit price row ${idx + 1}`}
                    aria-invalid={editErrors.lineItems ? 'true' : undefined}
                    aria-describedby={editErrors.lineItems ? 'edit-order-line-items-err' : undefined}
                    value={li.unitPrice}
                    onChange={(e) => {
                      updateEditLineItem(idx, { unitPrice: e.target.value });
                      setEditErrors((prev) => ({ ...prev, lineItems: undefined }));
                    }}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                  />
                  <button
                    type="button"
                    aria-label={`Remove edit order row ${idx + 1}`}
                    disabled={editForm.lineItems.length <= 1}
                    onClick={() =>
                      setEditForm((prev) => ({
                        ...prev,
                        lineItems: prev.lineItems.filter((_, i) => i !== idx),
                      }))
                    }
                    className="flex items-center justify-center rounded text-rose-500 hover:bg-rose-50 disabled:opacity-40 sm:col-span-1"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
              {editErrors.lineItems && (
                <p id="edit-order-line-items-err" role="alert" className="text-xs text-rose-600">{editErrors.lineItems}</p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="edit-order-notes" className="block text-xs font-semibold text-slate-700">
              Notes
            </label>
            <textarea
              id="edit-order-notes"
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
              {savingEdit ? 'Saving...' : 'Save Order Changes'}
            </button>
          </div>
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
