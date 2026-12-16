'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Flag, Plus } from 'lucide-react';
import { ContextualAiButton, ContextualAiModal } from '@/components/ai/ContextualAiPanel';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Card, LoadingSpinner } from '@/components/ui/States';

const TradeRouteMap = dynamic(() => import('@/components/maps/TradeRouteMap'), {
  ssr: false,
  loading: () => <div className="h-52 animate-pulse rounded-xl bg-surface-canvas" />,
});
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

export default function ShipmentsPage() {
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [rows, setRows] = useState([]);
  const [buyers, setBuyers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('search');
      if (q) setSearch(q);
    }
  }, []);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiAssist, setAiAssist] = useState({ open: false, id: '', label: '' });
  const [form, setForm] = useState({
    orderId: '',
    buyerId: '',
    originCountry: 'India',
    destinationCountry: '',
    originPort: '',
    destinationPort: '',
    transportMode: 'SEA',
    incoterm: 'FOB',
    carrierName: '',
    containerNumber: '',
  });

  const [milestonesOpen, setMilestonesOpen] = useState(false);
  const [activeShipment, setActiveShipment] = useState(null);
  const [milestones, setMilestones] = useState([]);
  const [loadingMilestones, setLoadingMilestones] = useState(false);
  const [milestoneType, setMilestoneType] = useState('BOOKED');
  const [milestoneNotes, setMilestoneNotes] = useState('');

  const loadData = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [sRes, bRes, oRes] = await Promise.all([
        apiClient.get('/shipments', {
          params: {
            page,
            limit: 15,
            ...(search.trim() ? { search: search.trim() } : {}),
          },
        }),
        can(PERMISSIONS.BUYERS_READ)
          ? apiClient.get('/buyers', { params: { limit: 100 } })
          : Promise.resolve(null),
        can(PERMISSIONS.ORDERS_READ)
          ? apiClient.get('/orders', { params: { limit: 100 } })
          : Promise.resolve(null),
      ]);
      setRows(sRes?.data?.shipments || sRes?.data?.items || []);
      setMeta({
        total: sRes?.meta?.total ?? 0,
        totalPages: sRes?.meta?.totalPages ?? 1,
      });
      setBuyers(bRes?.data?.buyers || []);
      setOrders(oRes?.data?.orders || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, page, search, can]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.post('/shipments', {
        ...(form.orderId ? { orderId: form.orderId } : {}),
        ...(form.buyerId ? { buyerId: form.buyerId } : {}),
        ...(form.originCountry.trim() ? { originCountry: form.originCountry.trim() } : {}),
        ...(form.destinationCountry.trim()
          ? { destinationCountry: form.destinationCountry.trim() }
          : {}),
        ...(form.originPort.trim() ? { originPort: form.originPort.trim() } : {}),
        ...(form.destinationPort.trim() ? { destinationPort: form.destinationPort.trim() } : {}),
        transportMode: form.transportMode,
        incoterm: form.incoterm.trim().toUpperCase(),
        ...(form.carrierName.trim() ? { carrierName: form.carrierName.trim() } : {}),
        ...(form.containerNumber.trim()
          ? { containerNumber: form.containerNumber.trim().toUpperCase() }
          : {}),
      });
      toast.success('Shipment created');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openMilestones = async (shipment) => {
    setActiveShipment(shipment);
    setMilestonesOpen(true);
    setLoadingMilestones(true);
    try {
      const res = await apiClient.get(`/shipments/${shipment._id}/milestones`);
      setMilestones(res?.data?.milestones || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingMilestones(false);
    }
  };

  const handleAddMilestone = async (e) => {
    e.preventDefault();
    if (!activeShipment) return;
    try {
      await apiClient.post(`/shipments/${activeShipment._id}/milestones`, {
        milestoneType: milestoneType.trim().toUpperCase(),
        status: 'COMPLETED',
        actualDate: new Date().toISOString(),
        ...(milestoneNotes.trim() ? { notes: milestoneNotes.trim() } : {}),
      });
      toast.success('Milestone added');
      setMilestoneNotes('');
      await openMilestones(activeShipment);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleStatusChange = async (shipment, nextStatus) => {
    try {
      await apiClient.patch(`/shipments/${shipment._id}`, { shipmentStatus: nextStatus });
      toast.success('Shipment status updated');
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'shipmentNumber',
      label: 'Shipment #',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">
            {row.shipmentNumber || row._id}
          </p>
          <p className="text-[11px] text-slate-500">
            {row.transportMode || 'SEA'} · {row.carrierName || 'No carrier'}
          </p>
        </div>
      ),
    },
    {
      key: 'route',
      label: 'Trade Route',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">
            {row.originCountry || 'Origin'} → {row.destinationCountry || 'Dest'}
          </p>
          <p className="text-slate-500">
            {row.originPort || '—'} → {row.destinationPort || '—'}
          </p>
        </div>
      ),
    },
    { key: 'incoterm', label: 'Incoterm', render: (row) => row.incoterm || '—' },
    {
      key: 'shipmentStatus',
      label: 'Shipment Status',
      render: (row) =>
        can(PERMISSIONS.SHIPMENTS_WRITE) ? (
          <select
            value={row.shipmentStatus}
            onChange={(e) => handleStatusChange(row, e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
          >
            {[
              'PLANNED',
              'BOOKED',
              'CARGO_READY',
              'DISPATCHED',
              'IN_TRANSIT',
              'ARRIVED',
              'CUSTOMS_CLEARED',
              'DELIVERED',
              'CANCELLED',
            ].map((st) => (
              <option key={st} value={st}>
                {st.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        ) : (
          <StatusBadge value={row.shipmentStatus} />
        ),
    },
    {
      key: 'actions',
      label: 'Milestones',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openMilestones(row)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Flag className="h-3.5 w-3.5 text-brand-600" />
            Milestones
          </button>
          <ContextualAiButton
            size="xs"
            onClick={() =>
              setAiAssist({ open: true, id: row._id, label: row.shipmentNumber || 'Shipment' })
            }
          />
        </div>
      ),
    },
  ];

  return (
    <AppShell
      title="Shipments & Consignments"
      subtitle="Manage logistics routes, incoterms, container references, and execution milestones"
      actions={
        can(PERMISSIONS.SHIPMENTS_WRITE) && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            New Shipment
          </button>
        )
      }
    >
      <div className="space-y-6">
        {rows.length > 0 && (
          <Card title="Shipment Corridors" subtitle="Active consignment origins and destination hubs">
            <TradeRouteMap
              markers={rows.flatMap((s) => [
                ...(s.originCountry ? [{ country: s.originCountry, label: `Origin: ${s.originCountry}` }] : []),
                ...(s.destinationCountry
                  ? [{ country: s.destinationCountry, label: `Destination: ${s.destinationCountry}` }]
                  : []),
              ])}
              routes={rows
                .filter((s) => s.originCountry && s.destinationCountry)
                .map((s) => ({ from: s.originCountry, to: s.destinationCountry }))}
              heightClass="h-52"
            />
          </Card>
        )}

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
        searchPlaceholder="Search shipment number or destination..."
        emptyTitle="No shipments created"
        emptyDescription="Create a shipment linked to an order or buyer to manage milestones, docs, and tracking."
        page={page}
        totalPages={meta.totalPages}
        totalItems={meta.total}
        onPageChange={setPage}
      />
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Shipment">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Linked Order (optional)</label>
              <select
                value={form.orderId}
                onChange={(e) => setForm({ ...form, orderId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">None (Select Buyer below)</option>
                {orders.map((o) => (
                  <option key={o._id} value={o._id}>
                    {o.orderNumber} ({o.currency})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Buyer</label>
              <select
                value={form.buyerId}
                onChange={(e) => {
                  const b = buyers.find((x) => x._id === e.target.value);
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
              <label className="block text-xs font-semibold text-slate-700">Origin Country</label>
              <input
                type="text"
                value={form.originCountry}
                onChange={(e) => setForm({ ...form, originCountry: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Destination Country</label>
              <input
                type="text"
                value={form.destinationCountry}
                onChange={(e) => setForm({ ...form, destinationCountry: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Transport Mode</label>
              <select
                value={form.transportMode}
                onChange={(e) => setForm({ ...form, transportMode: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="SEA">SEA</option>
                <option value="AIR">AIR</option>
                <option value="ROAD">ROAD</option>
                <option value="RAIL">RAIL</option>
                <option value="MULTIMODAL">MULTIMODAL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Carrier / Forwarder</label>
              <input
                type="text"
                value={form.carrierName}
                onChange={(e) => setForm({ ...form, carrierName: e.target.value })}
                placeholder="Maersk / DHL Global"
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
              {saving ? 'Creating...' : 'Create Shipment'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={milestonesOpen}
        onClose={() => setMilestonesOpen(false)}
        title={`Milestones — ${activeShipment?.shipmentNumber || ''}`}
      >
        <div className="space-y-4">
          {can(PERMISSIONS.SHIPMENTS_WRITE) && (
            <form onSubmit={handleAddMilestone} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
              <input
                type="text"
                required
                value={milestoneType}
                onChange={(e) => setMilestoneType(e.target.value.toUpperCase())}
                placeholder="CARGO_DISPATCHED"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs uppercase"
              />
              <input
                type="text"
                value={milestoneNotes}
                onChange={(e) => setMilestoneNotes(e.target.value)}
                placeholder="Notes..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
              >
                Add Milestone
              </button>
            </form>
          )}

          {loadingMilestones ? (
            <LoadingSpinner />
          ) : milestones.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">No milestones logged yet.</p>
          ) : (
            <div className="space-y-2">
              {milestones.map((m) => (
                <div key={m._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{m.milestoneType}</p>
                    <p className="text-slate-500">
                      {m.notes || m.description || '—'} · {formatDate(m.actualDate || m.createdAt)}
                    </p>
                  </div>
                  <StatusBadge value={m.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <ContextualAiModal
        open={aiAssist.open}
        onClose={() => setAiAssist({ open: false, id: '', label: '' })}
        title={`Shipment AI Assistance — ${aiAssist.label}`}
        contextEntityType="SHIPMENT"
        contextEntityId={aiAssist.id}
        contextLabel={aiAssist.label}
        suggestedQuestions={[
          'Summarize this shipment status, route, and logistics milestones.',
          'What destination compliance or validation checks should I review before dispatch?',
        ]}
      />
    </AppShell>
  );
}
