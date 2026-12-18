'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Edit3, Eye, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSpinner } from '@/components/ui/States';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

const EMPTY_FORM = {
  buyerName: '',
  companyName: '',
  email: '',
  phone: '',
  country: '',
  city: '',
  address: '',
  taxIdentificationNumber: '',
  website: '',
  contactName: '',
  contactEmail: '',
  notes: '',
  status: 'ACTIVE',
};

export default function BuyersPage() {
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('search');
      if (q) setSearch(q);
    }
  }, []);
  const [countryFilter, setCountryFilter] = useState('');
  const [debouncedCountryFilter, setDebouncedCountryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedCountryFilter(countryFilter);
    }, 300);
    return () => clearTimeout(timer);
  }, [countryFilter]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [activitiesOpen, setActivitiesOpen] = useState(false);
  const [selectedBuyer, setSelectedBuyer] = useState(null);
  const [activities, setActivities] = useState(null);
  const [loadingActivities, setLoadingActivities] = useState(false);

  const loadBuyers = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/buyers', {
        params: {
          page,
          limit: 15,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(debouncedCountryFilter.trim() ? { country: debouncedCountryFilter.trim() } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
        },
      });
      if (reqId !== requestSeqRef.current) return;
      setRows(res?.data?.buyers || res?.data?.items || []);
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
  }, [activeCompanyId, page, search, debouncedCountryFilter, statusFilter]);

  useEffect(() => {
    loadBuyers();
  }, [loadBuyers]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (buyer) => {
    setEditingId(buyer._id);
    setForm({
      buyerName: buyer.buyerName || '',
      companyName: buyer.companyName || '',
      email: buyer.email || '',
      phone: buyer.phone || '',
      country: buyer.country || '',
      city: buyer.city || '',
      address: buyer.address || '',
      taxIdentificationNumber: buyer.taxIdentificationNumber || '',
      website: buyer.website || '',
      contactName: buyer.contactPerson?.name || '',
      contactEmail: buyer.contactPerson?.email || '',
      notes: buyer.notes || '',
      status: buyer.status || 'ACTIVE',
    });
    setModalOpen(true);
  };

  const openActivities = async (buyer) => {
    setSelectedBuyer(buyer);
    setActivitiesOpen(true);
    setLoadingActivities(true);
    try {
      const res = await apiClient.get(`/buyers/${buyer._id}/activities`);
      setActivities(res?.data || {});
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingActivities(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        buyerName: form.buyerName.trim(),
        country: form.country.trim(),
        ...(form.companyName.trim() ? { companyName: form.companyName.trim() } : {}),
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        ...(form.city.trim() ? { city: form.city.trim() } : {}),
        ...(form.address.trim() ? { address: form.address.trim() } : {}),
        ...(form.taxIdentificationNumber.trim()
          ? { taxIdentificationNumber: form.taxIdentificationNumber.trim() }
          : {}),
        ...(form.website.trim() ? { website: form.website.trim() } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        status: form.status,
        ...(form.contactName.trim() || form.contactEmail.trim()
          ? {
              contactPerson: {
                ...(form.contactName.trim() ? { name: form.contactName.trim() } : {}),
                ...(form.contactEmail.trim() ? { email: form.contactEmail.trim() } : {}),
              },
            }
          : {}),
      };

      if (editingId) {
        await apiClient.patch(`/buyers/${editingId}`, payload);
        toast.success('Buyer updated');
      } else {
        await apiClient.post('/buyers', payload);
        toast.success('Buyer created');
      }
      setModalOpen(false);
      await loadBuyers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (buyer) => {
    setDeleteTarget(buyer);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/buyers/${deleteTarget._id}`);
      toast.success('Buyer archived');
      setDeleteTarget(null);
      await loadBuyers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'buyerName',
      label: 'Buyer / Organization',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.buyerName}</p>
          {row.companyName && <p className="text-xs text-slate-500">{row.companyName}</p>}
        </div>
      ),
    },
    {
      key: 'country',
      label: 'Destination',
      render: (row) => (
        <span className="text-xs text-slate-700">
          {row.city ? `${row.city}, ` : ''}
          {row.country}
        </span>
      ),
    },
    {
      key: 'contact',
      label: 'Contact',
      render: (row) => (
        <div className="text-xs">
          <p className="text-slate-800">{row.email || row.contactPerson?.email || '—'}</p>
          <p className="text-slate-500">{row.phone || '—'}</p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge value={row.status} />,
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
            onClick={() => openActivities(row)}
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            title="View related trade history"
            aria-label={`View trade history for ${row.buyerName || 'buyer'}`}
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
          </button>
          {can(PERMISSIONS.BUYERS_WRITE) && (
            <button
              type="button"
              onClick={() => openEdit(row)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-brand-600"
              title="Edit buyer"
              aria-label={`Edit ${row.buyerName || 'buyer'}`}
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {can(PERMISSIONS.BUYERS_DELETE) && (
            <button
              type="button"
              onClick={() => handleDelete(row)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-600"
              title="Delete buyer"
              aria-label={`Delete ${row.buyerName || 'buyer'}`}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <AppShell
      title="Buyers Directory"
      subtitle="Manage international importers, billing contacts, and transaction history"
      actions={
        can(PERMISSIONS.BUYERS_WRITE) && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            Add Buyer
          </button>
        )
      }
    >
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        error={error}
        onRetry={loadBuyers}
        searchValue={search}
        onSearchChange={(val) => {
          setPage(1);
          setSearch(val);
        }}
        searchPlaceholder="Search buyers by name, email, or company..."
        filters={
          <>
            <input
              type="text"
              aria-label="Filter buyers by country"
              value={countryFilter}
              onChange={(e) => {
                setPage(1);
                setCountryFilter(e.target.value);
              }}
              placeholder="Country filter..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:w-36"
            />
            <select
              aria-label="Filter buyers by status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:w-auto"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </>
        }
        emptyTitle="No buyers yet"
        emptyDescription="Add your first international buyer to link enquiries, quotations, and shipments."
        page={page}
        totalPages={meta.totalPages}
        totalItems={meta.total}
        onPageChange={setPage}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Buyer' : 'New Buyer'}
        subtitle="Tenant-isolated importer record"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="buyer-name" className="block text-xs font-semibold text-slate-700">Buyer Name *</label>
              <input
                id="buyer-name"
                type="text"
                required
                aria-required="true"
                value={form.buyerName}
                onChange={(e) => setForm({ ...form, buyerName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="buyer-company-name" className="block text-xs font-semibold text-slate-700">Legal Company Name</label>
              <input
                id="buyer-company-name"
                type="text"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="buyer-country" className="block text-xs font-semibold text-slate-700">Country *</label>
              <input
                id="buyer-country"
                type="text"
                required
                aria-required="true"
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="buyer-city" className="block text-xs font-semibold text-slate-700">City</label>
              <input
                id="buyer-city"
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="buyer-email" className="block text-xs font-semibold text-slate-700">Email</label>
              <input
                id="buyer-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="buyer-phone" className="block text-xs font-semibold text-slate-700">Phone</label>
              <input
                id="buyer-phone"
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+49 40 123456"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="buyer-tax-id" className="block text-xs font-semibold text-slate-700">Tax ID / EORI</label>
              <input
                id="buyer-tax-id"
                type="text"
                value={form.taxIdentificationNumber}
                onChange={(e) => setForm({ ...form, taxIdentificationNumber: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="buyer-status" className="block text-xs font-semibold text-slate-700">Status</label>
              <select
                id="buyer-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </div>
            <div>
              <label htmlFor="buyer-website" className="block text-xs font-semibold text-slate-700">Website</label>
              <input
                id="buyer-website"
                type="url"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                placeholder="https://buyer.example.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="buyer-contact-name" className="block text-xs font-semibold text-slate-700">Contact Person Name</label>
              <input
                id="buyer-contact-name"
                type="text"
                value={form.contactName}
                onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="buyer-contact-email" className="block text-xs font-semibold text-slate-700">Contact Person Email</label>
              <input
                id="buyer-contact-email"
                type="email"
                value={form.contactEmail}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="buyer-address" className="block text-xs font-semibold text-slate-700">Address</label>
            <textarea
              id="buyer-address"
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="buyer-notes" className="block text-xs font-semibold text-slate-700">Notes</label>
            <textarea
              id="buyer-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Buyer'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={activitiesOpen}
        onClose={() => setActivitiesOpen(false)}
        title={`Buyer Trade History — ${selectedBuyer?.buyerName || ''}`}
        subtitle="Linked enquiries, quotations, orders, and shipments"
      >
        {loadingActivities ? (
          <LoadingSpinner />
        ) : (
          <div className="space-y-4 text-xs">
            {['enquiries', 'quotations', 'orders', 'shipments'].map((group) => {
              const list = activities?.[group] || [];
              return (
                <div key={group} className="rounded-lg border border-slate-200 p-3.5">
                  <h4 className="mb-2 font-semibold uppercase tracking-wider text-slate-600">
                    {group} ({list.length})
                  </h4>
                  {list.length === 0 ? (
                    <p className="text-slate-400">No linked {group}.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {list.slice(0, 6).map((item) => (
                        <li key={item._id} className="flex items-center justify-between">
                          <span className="font-medium text-slate-800">
                            {item.enquiryNumber ||
                              item.quotationNumber ||
                              item.orderNumber ||
                              item.shipmentNumber ||
                              item._id}
                          </span>
                          <span className="text-slate-500">
                            {formatDate(item.createdAt)} ·{' '}
                            <StatusBadge value={item.status || item.orderStatus || item.shipmentStatus} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Archive Buyer"
        description={`Are you sure you want to archive buyer "${deleteTarget?.buyerName || ''}"? Historical transactions remain intact.`}
        confirmLabel="Archive Buyer"
        danger
        loading={deleting}
      />
    </AppShell>
  );
}
