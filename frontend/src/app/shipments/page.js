'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Eye, Flag, Pencil, Plus } from 'lucide-react';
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
import { SHIPMENT_STATUS, isValidShipmentStatus } from '@/constants/statuses';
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
  const [statusFilter, setStatusFilter] = useState('');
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

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailShipment, setDetailShipment] = useState(null);
  const [detailMilestones, setDetailMilestones] = useState([]);
  const [detailTrackings, setDetailTrackings] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editShipment, setEditShipment] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editErrors, setEditErrors] = useState({});
  const [editForm, setEditForm] = useState({
    originCountry: '',
    destinationCountry: '',
    originPort: '',
    destinationPort: '',
    transportMode: 'SEA',
    incoterm: 'FOB',
    freightForwarder: '',
    carrierName: '',
    containerNumber: '',
    bookingReference: '',
    trackingReference: '',
    expectedDepartureDate: '',
    expectedArrivalDate: '',
    customsStatus: 'NOT_STARTED',
    documentationStatus: 'NOT_STARTED',
  });

  const canRef = useRef(can);
  canRef.current = can;
  const requestSeqRef = useRef(0);

  const loadReferenceData = useCallback(async () => {
    if (!activeCompanyId) {
      setBuyers([]);
      setOrders([]);
      return;
    }
    const [bRes, oRes] = await Promise.allSettled([
      canRef.current(PERMISSIONS.BUYERS_READ)
        ? apiClient.get('/buyers', { params: { limit: 100 } })
        : Promise.resolve(null),
      canRef.current(PERMISSIONS.ORDERS_READ)
        ? apiClient.get('/orders', { params: { limit: 100 } })
        : Promise.resolve(null),
    ]);
    setBuyers(bRes.status === 'fulfilled' ? bRes.value?.data?.buyers || [] : []);
    setOrders(oRes.status === 'fulfilled' ? oRes.value?.data?.orders || [] : []);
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
      const sRes = await apiClient.get('/shipments', {
        params: {
          page,
          limit: 15,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(isValidShipmentStatus(statusFilter) ? { shipmentStatus: statusFilter } : {}),
        },
      });
      if (reqId !== requestSeqRef.current) return;
      setRows(sRes?.data?.shipments || sRes?.data?.items || []);
      setMeta({
        total: sRes?.meta?.total ?? 0,
        totalPages: sRes?.meta?.totalPages ?? 1,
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
    if (saving) return;
    if (!form.orderId && !form.buyerId) {
      toast.error('Select a Linked Order or Buyer to create a shipment.');
      return;
    }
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
    if (!isValidShipmentStatus(nextStatus)) {
      toast.error('Unsupported shipment status selected');
      return;
    }
    try {
      await apiClient.patch(`/shipments/${shipment._id}`, { shipmentStatus: nextStatus });
      toast.success('Shipment status updated');
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openShipmentDetails = async (shipment) => {
    setDetailShipment(shipment);
    setDetailMilestones([]);
    setDetailTrackings([]);
    setDetailOpen(true);
    setLoadingDetail(true);
    try {
      const [shipmentRes, milestonesRes, trackingsRes] = await Promise.allSettled([
        apiClient.get(`/shipments/${shipment._id}`),
        apiClient.get(`/shipments/${shipment._id}/milestones`),
        can(PERMISSIONS.LOGISTICS_TRACKING_VIEW)
          ? apiClient.get('/integrations/logistics/trackings', {
              params: { shipmentId: shipment._id, limit: 10 },
            })
          : Promise.resolve(null),
      ]);
      if (shipmentRes.status === 'fulfilled' && shipmentRes.value?.data?.shipment) {
        setDetailShipment(shipmentRes.value.data.shipment);
      }
      if (milestonesRes.status === 'fulfilled') {
        setDetailMilestones(milestonesRes.value?.data?.milestones || []);
      }
      if (trackingsRes.status === 'fulfilled' && trackingsRes.value?.data) {
        setDetailTrackings(trackingsRes.value.data.trackings || []);
      }
    } catch {
      // Preserve row snapshot if detail lookup fails
    } finally {
      setLoadingDetail(false);
    }
  };

  const openEditShipment = (shipment) => {
    setEditShipment(shipment);
    setEditErrors({});
    setEditForm({
      originCountry: shipment.originCountry || '',
      destinationCountry: shipment.destinationCountry || '',
      originPort: shipment.originPort || '',
      destinationPort: shipment.destinationPort || '',
      transportMode: shipment.transportMode || 'SEA',
      incoterm: shipment.incoterm || 'FOB',
      freightForwarder: shipment.freightForwarder || '',
      carrierName: shipment.carrierName || '',
      containerNumber: shipment.containerNumber || '',
      bookingReference: shipment.bookingReference || '',
      trackingReference: shipment.trackingReference || '',
      expectedDepartureDate: shipment.expectedDepartureDate
        ? new Date(shipment.expectedDepartureDate).toISOString().slice(0, 10)
        : '',
      expectedArrivalDate: shipment.expectedArrivalDate
        ? new Date(shipment.expectedArrivalDate).toISOString().slice(0, 10)
        : '',
      customsStatus: shipment.customsStatus || 'NOT_STARTED',
      documentationStatus: shipment.documentationStatus || 'NOT_STARTED',
    });
    setEditOpen(true);
  };

  const handleSaveEditShipment = async (e) => {
    e.preventDefault();
    if (!editShipment || savingEdit) return;
    const nextErrors = {};
    if (editForm.originCountry.trim().length < 2) {
      nextErrors.originCountry = 'Origin country must be at least 2 characters.';
    }
    if (editForm.destinationCountry.trim().length < 2) {
      nextErrors.destinationCountry = 'Destination country must be at least 2 characters.';
    }
    const incotermVal = editForm.incoterm.trim().toUpperCase();
    if (incotermVal && (incotermVal.length < 2 || incotermVal.length > 10)) {
      nextErrors.incoterm = 'Incoterm must be 2 to 10 characters.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setEditErrors(nextErrors);
      return;
    }

    setEditErrors({});
    setSavingEdit(true);
    try {
      await apiClient.patch(`/shipments/${editShipment._id}`, {
        originCountry: editForm.originCountry.trim(),
        destinationCountry: editForm.destinationCountry.trim(),
        originPort: editForm.originPort.trim(),
        destinationPort: editForm.destinationPort.trim(),
        transportMode: editForm.transportMode,
        ...(incotermVal ? { incoterm: incotermVal } : {}),
        freightForwarder: editForm.freightForwarder.trim(),
        carrierName: editForm.carrierName.trim(),
        containerNumber: editForm.containerNumber.trim().toUpperCase(),
        bookingReference: editForm.bookingReference.trim(),
        trackingReference: editForm.trackingReference.trim(),
        expectedDepartureDate: editForm.expectedDepartureDate
          ? new Date(editForm.expectedDepartureDate).toISOString()
          : null,
        expectedArrivalDate: editForm.expectedArrivalDate
          ? new Date(editForm.expectedArrivalDate).toISOString()
          : null,
        customsStatus: editForm.customsStatus,
        documentationStatus: editForm.documentationStatus,
      });
      toast.success(`Shipment ${editShipment.shipmentNumber} updated`);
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
            aria-label={`Update status for shipment ${row.shipmentNumber || row._id}`}
            value={row.shipmentStatus}
            onChange={(e) => handleStatusChange(row, e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
          >
            {Object.values(SHIPMENT_STATUS).map((st) => (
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
      label: 'Actions',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openShipmentDetails(row)}
            aria-label={`View details for shipment ${row.shipmentNumber || row._id}`}
            title="View shipment details"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <Eye className="h-4 w-4" />
          </button>
          {can(PERMISSIONS.SHIPMENTS_WRITE) &&
            !['COMPLETED', 'CANCELLED'].includes(row.shipmentStatus) && (
              <button
                type="button"
                onClick={() => openEditShipment(row)}
                aria-label={`Edit shipment ${row.shipmentNumber || row._id}`}
                title="Edit shipment"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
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
        filters={
          <select
            aria-label="Filter shipments by status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:w-auto"
          >
            <option value="">All Statuses</option>
            {Object.values(SHIPMENT_STATUS).map((st) => (
              <option key={st} value={st}>
                {st.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        }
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
              <label htmlFor="create-ship-order" className="block text-xs font-semibold text-slate-700">Linked Order (optional)</label>
              <select
                id="create-ship-order"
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
              <label htmlFor="create-ship-buyer" className="block text-xs font-semibold text-slate-700">Buyer</label>
              <select
                id="create-ship-buyer"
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
              <label htmlFor="create-ship-origin" className="block text-xs font-semibold text-slate-700">Origin Country</label>
              <input
                id="create-ship-origin"
                type="text"
                value={form.originCountry}
                onChange={(e) => setForm({ ...form, originCountry: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="create-ship-dest" className="block text-xs font-semibold text-slate-700">Destination Country</label>
              <input
                id="create-ship-dest"
                type="text"
                value={form.destinationCountry}
                onChange={(e) => setForm({ ...form, destinationCountry: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="create-ship-mode" className="block text-xs font-semibold text-slate-700">Transport Mode</label>
              <select
                id="create-ship-mode"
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
              <label htmlFor="create-ship-carrier" className="block text-xs font-semibold text-slate-700">Carrier / Forwarder</label>
              <input
                id="create-ship-carrier"
                type="text"
                value={form.carrierName}
                onChange={(e) => setForm({ ...form, carrierName: e.target.value })}
                placeholder="Maersk / DHL Global"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="create-ship-origin-port" className="block text-xs font-semibold text-slate-700">Origin Port</label>
              <input
                id="create-ship-origin-port"
                type="text"
                value={form.originPort}
                onChange={(e) => setForm({ ...form, originPort: e.target.value })}
                placeholder="Nhava Sheva"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="create-ship-dest-port" className="block text-xs font-semibold text-slate-700">Destination Port</label>
              <input
                id="create-ship-dest-port"
                type="text"
                value={form.destinationPort}
                onChange={(e) => setForm({ ...form, destinationPort: e.target.value })}
                placeholder="Hamburg / Rotterdam"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="create-ship-incoterm" className="block text-xs font-semibold text-slate-700">Incoterm</label>
              <input
                id="create-ship-incoterm"
                type="text"
                maxLength={10}
                value={form.incoterm}
                onChange={(e) => setForm({ ...form, incoterm: e.target.value.toUpperCase() })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label htmlFor="create-ship-container" className="block text-xs font-semibold text-slate-700">Container Number</label>
              <input
                id="create-ship-container"
                type="text"
                value={form.containerNumber}
                onChange={(e) => setForm({ ...form, containerNumber: e.target.value.toUpperCase() })}
                placeholder="MSKU1234567"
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
                aria-label="Milestone type"
                required
                aria-required="true"
                value={milestoneType}
                onChange={(e) => setMilestoneType(e.target.value.toUpperCase())}
                placeholder="CARGO_DISPATCHED"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs uppercase"
              />
              <input
                type="text"
                aria-label="Milestone notes"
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

      {/* Shipment Details Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={`Shipment Details — ${detailShipment?.shipmentNumber || ''}`}
        subtitle="Consignment route, carrier tracking, customs readiness, cargo details, and history"
        size="xl"
      >
        {loadingDetail && !detailShipment ? (
          <LoadingSpinner />
        ) : (
          detailShipment && (
            <div className="space-y-5 text-xs">
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <span className="text-slate-500">Current Status</span>
                  <div className="mt-1">
                    <StatusBadge value={detailShipment.shipmentStatus} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Linked Order &amp; Buyer</span>
                  <p className="mt-1 font-mono font-semibold text-slate-900">
                    {detailShipment.orderId?.orderNumber || 'Direct Consignment'}
                  </p>
                  <p className="text-slate-600">
                    {detailShipment.buyerId?.buyerName ||
                      detailShipment.importerDetails?.companyName ||
                      '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Origin → Destination</span>
                  <p className="mt-1 font-semibold text-slate-900">
                    {detailShipment.originCountry || '—'} → {detailShipment.destinationCountry || '—'}
                  </p>
                  <p className="text-slate-600">
                    {detailShipment.originPort || '—'} → {detailShipment.destinationPort || '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Estimated Delivery (ETA)</span>
                  <p className="mt-1 font-semibold text-slate-900">
                    {detailShipment.expectedArrivalDate
                      ? formatDate(detailShipment.expectedArrivalDate)
                      : '—'}
                  </p>
                  <p className="text-slate-600">
                    {detailShipment.transportMode || 'SEA'} · {detailShipment.incoterm || 'FOB'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3.5">
                  <h4 className="mb-2 font-semibold uppercase tracking-wide text-slate-500">
                    Carrier &amp; Tracking References
                  </h4>
                  <dl className="grid grid-cols-2 gap-2">
                    <div>
                      <dt className="text-slate-500">Carrier</dt>
                      <dd className="font-medium text-slate-900">
                        {detailShipment.carrierName || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Freight Forwarder</dt>
                      <dd className="font-medium text-slate-900">
                        {detailShipment.freightForwarder || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Tracking Number</dt>
                      <dd className="font-mono font-medium text-slate-900">
                        {detailShipment.trackingReference || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Container / Booking</dt>
                      <dd className="font-mono font-medium text-slate-900">
                        {[detailShipment.containerNumber, detailShipment.bookingReference]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-lg border border-slate-200 p-3.5">
                  <h4 className="mb-2 font-semibold uppercase tracking-wide text-slate-500">
                    Customs &amp; Compliance Readiness
                  </h4>
                  <dl className="grid grid-cols-2 gap-2">
                    <div>
                      <dt className="text-slate-500">Customs Status</dt>
                      <dd className="mt-0.5">
                        <StatusBadge value={detailShipment.customsStatus || 'NOT_STARTED'} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Documentation</dt>
                      <dd className="mt-0.5">
                        <StatusBadge value={detailShipment.documentationStatus || 'NOT_STARTED'} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Expected Departure</dt>
                      <dd className="font-medium text-slate-900">
                        {detailShipment.expectedDepartureDate
                          ? formatDate(detailShipment.expectedDepartureDate)
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Actual Arrival</dt>
                      <dd className="font-medium text-slate-900">
                        {detailShipment.actualArrivalDate
                          ? formatDate(detailShipment.actualArrivalDate)
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              {(detailShipment.products || []).length > 0 && (
                <div>
                  <h4 className="mb-2 font-semibold text-slate-700">Cargo &amp; Products</h4>
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {detailShipment.products.map((prod, idx) => (
                      <div key={idx} className="flex items-center justify-between px-3 py-2">
                        <div>
                          <span className="font-medium text-slate-900">{prod.productName}</span>
                          {prod.hsCode && (
                            <span className="ml-2 font-mono text-slate-500">HS {prod.hsCode}</span>
                          )}
                        </div>
                        <span className="font-semibold tabular-nums text-slate-700">
                          {prod.quantity} {prod.unitOfMeasurement || 'UNIT'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 className="mb-2 font-semibold text-slate-700">
                  Tracking History &amp; Milestones
                </h4>
                {detailTrackings.length === 0 &&
                detailMilestones.length === 0 &&
                (detailShipment.history || []).length === 0 ? (
                  <p className="rounded-lg border border-slate-200 p-3 text-slate-500">
                    No tracking events or milestones logged yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detailTrackings.map((t) => (
                      <div
                        key={t._id}
                        className="flex items-center justify-between rounded border border-slate-200 px-3 py-2"
                      >
                        <div>
                          <span className="font-mono font-semibold text-slate-900">
                            {t.trackingNumber}
                          </span>
                          <span className="ml-2 text-slate-500">{t.provider}</span>
                        </div>
                        <StatusBadge value={t.trackingStatus || 'REGISTERED'} />
                      </div>
                    ))}
                    {detailMilestones.map((m) => (
                      <div
                        key={m._id}
                        className="flex items-center justify-between rounded border border-slate-200 px-3 py-2"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{m.milestoneType}</p>
                          <p className="text-slate-500">
                            {m.notes || m.description || '—'} ·{' '}
                            {formatDate(m.actualDate || m.plannedDate || m.createdAt)}
                          </p>
                        </div>
                        <StatusBadge value={m.status} />
                      </div>
                    ))}
                    {(detailShipment.history || []).map((h, i) => (
                      <div
                        key={`hist-${i}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2"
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

      {/* Edit Shipment Modal */}
      <Modal
        open={editOpen}
        onClose={() => {
          if (!savingEdit) setEditOpen(false);
        }}
        title={`Edit Shipment — ${editShipment?.shipmentNumber || ''}`}
        subtitle="Update carrier details, ports, schedule, and customs documentation status"
      >
        <form onSubmit={handleSaveEditShipment} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-ship-origin-country" className="block text-xs font-semibold text-slate-700">
                Origin Country *
              </label>
              <input
                id="edit-ship-origin-country"
                type="text"
                aria-required="true"
                aria-invalid={editErrors.originCountry ? 'true' : undefined}
                aria-describedby={editErrors.originCountry ? 'edit-ship-origin-country-err' : undefined}
                value={editForm.originCountry}
                onChange={(e) => {
                  setEditForm({ ...editForm, originCountry: e.target.value });
                  setEditErrors((prev) => ({ ...prev, originCountry: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {editErrors.originCountry && (
                <p id="edit-ship-origin-country-err" role="alert" className="mt-1 text-xs text-rose-600">{editErrors.originCountry}</p>
              )}
            </div>
            <div>
              <label htmlFor="edit-ship-dest-country" className="block text-xs font-semibold text-slate-700">
                Destination Country *
              </label>
              <input
                id="edit-ship-dest-country"
                type="text"
                aria-required="true"
                aria-invalid={editErrors.destinationCountry ? 'true' : undefined}
                aria-describedby={editErrors.destinationCountry ? 'edit-ship-dest-country-err' : undefined}
                value={editForm.destinationCountry}
                onChange={(e) => {
                  setEditForm({ ...editForm, destinationCountry: e.target.value });
                  setEditErrors((prev) => ({ ...prev, destinationCountry: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {editErrors.destinationCountry && (
                <p id="edit-ship-dest-country-err" role="alert" className="mt-1 text-xs text-rose-600">{editErrors.destinationCountry}</p>
              )}
            </div>
            <div>
              <label htmlFor="edit-ship-origin-port" className="block text-xs font-semibold text-slate-700">
                Origin Port
              </label>
              <input
                id="edit-ship-origin-port"
                type="text"
                value={editForm.originPort}
                onChange={(e) => setEditForm({ ...editForm, originPort: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-ship-dest-port" className="block text-xs font-semibold text-slate-700">
                Destination Port
              </label>
              <input
                id="edit-ship-dest-port"
                type="text"
                value={editForm.destinationPort}
                onChange={(e) => setEditForm({ ...editForm, destinationPort: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-ship-mode" className="block text-xs font-semibold text-slate-700">
                Transport Mode
              </label>
              <select
                id="edit-ship-mode"
                value={editForm.transportMode}
                onChange={(e) => setEditForm({ ...editForm, transportMode: e.target.value })}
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
              <label htmlFor="edit-ship-incoterm" className="block text-xs font-semibold text-slate-700">
                Incoterm
              </label>
              <input
                id="edit-ship-incoterm"
                type="text"
                aria-invalid={editErrors.incoterm ? 'true' : undefined}
                aria-describedby={editErrors.incoterm ? 'edit-ship-incoterm-err' : undefined}
                maxLength={10}
                value={editForm.incoterm}
                onChange={(e) => {
                  setEditForm({ ...editForm, incoterm: e.target.value.toUpperCase() });
                  setEditErrors((prev) => ({ ...prev, incoterm: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
              {editErrors.incoterm && (
                <p id="edit-ship-incoterm-err" role="alert" className="mt-1 text-xs text-rose-600">{editErrors.incoterm}</p>
              )}
            </div>
            <div>
              <label htmlFor="edit-ship-carrier" className="block text-xs font-semibold text-slate-700">
                Carrier Name
              </label>
              <input
                id="edit-ship-carrier"
                type="text"
                value={editForm.carrierName}
                onChange={(e) => setEditForm({ ...editForm, carrierName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-ship-forwarder" className="block text-xs font-semibold text-slate-700">
                Freight Forwarder
              </label>
              <input
                id="edit-ship-forwarder"
                type="text"
                value={editForm.freightForwarder}
                onChange={(e) => setEditForm({ ...editForm, freightForwarder: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-ship-tracking" className="block text-xs font-semibold text-slate-700">
                Tracking Reference
              </label>
              <input
                id="edit-ship-tracking"
                type="text"
                value={editForm.trackingReference}
                onChange={(e) => setEditForm({ ...editForm, trackingReference: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-ship-container" className="block text-xs font-semibold text-slate-700">
                Container Number
              </label>
              <input
                id="edit-ship-container"
                type="text"
                value={editForm.containerNumber}
                onChange={(e) => setEditForm({ ...editForm, containerNumber: e.target.value.toUpperCase() })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label htmlFor="edit-ship-booking" className="block text-xs font-semibold text-slate-700">
                Booking Reference
              </label>
              <input
                id="edit-ship-booking"
                type="text"
                value={editForm.bookingReference}
                onChange={(e) => setEditForm({ ...editForm, bookingReference: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-ship-eta" className="block text-xs font-semibold text-slate-700">
                Estimated Delivery (ETA)
              </label>
              <input
                id="edit-ship-eta"
                type="date"
                value={editForm.expectedArrivalDate}
                onChange={(e) => setEditForm({ ...editForm, expectedArrivalDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-ship-etd" className="block text-xs font-semibold text-slate-700">
                Expected Departure (ETD)
              </label>
              <input
                id="edit-ship-etd"
                type="date"
                value={editForm.expectedDepartureDate}
                onChange={(e) => setEditForm({ ...editForm, expectedDepartureDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-ship-customs" className="block text-xs font-semibold text-slate-700">
                Customs Status
              </label>
              <select
                id="edit-ship-customs"
                value={editForm.customsStatus}
                onChange={(e) => setEditForm({ ...editForm, customsStatus: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="NOT_STARTED">NOT STARTED</option>
                <option value="DOCUMENTS_SUBMITTED">DOCUMENTS SUBMITTED</option>
                <option value="UNDER_EXAMINATION">UNDER EXAMINATION</option>
                <option value="CLEARED">CLEARED</option>
                <option value="HELD">HELD</option>
              </select>
            </div>
            <div>
              <label htmlFor="edit-ship-docs" className="block text-xs font-semibold text-slate-700">
                Documentation Status
              </label>
              <select
                id="edit-ship-docs"
                value={editForm.documentationStatus}
                onChange={(e) => setEditForm({ ...editForm, documentationStatus: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="NOT_STARTED">NOT STARTED</option>
                <option value="IN_PROGRESS">IN PROGRESS</option>
                <option value="READY">READY</option>
                <option value="COMPLETED">COMPLETED</option>
              </select>
            </div>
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
              {savingEdit ? 'Saving...' : 'Save Shipment Changes'}
            </button>
          </div>
        </form>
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
