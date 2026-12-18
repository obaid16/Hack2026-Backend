'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';

const EMPTY_FORM = {
  supplierName: '',
  companyName: '',
  email: '',
  phone: '',
  country: '',
  city: '',
  supplierCategory: '',
  paymentTerms: '',
  notes: '',
  status: 'ACTIVE',
};

export default function SuppliersPage() {
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const requestSeqRef = useRef(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadSuppliers = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/suppliers', {
        params: {
          page,
          limit: 15,
          ...(search.trim() ? { search: search.trim() } : {}),
        },
      });
      if (reqId !== requestSeqRef.current) return;
      setRows(res?.data?.suppliers || res?.data?.items || []);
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
  }, [activeCompanyId, page, search]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (supplier) => {
    setEditingId(supplier._id);
    setForm({
      supplierName: supplier.supplierName || '',
      companyName: supplier.companyName || '',
      email: supplier.email || '',
      phone: supplier.phone || '',
      country: supplier.country || '',
      city: supplier.city || '',
      supplierCategory: supplier.supplierCategory || '',
      paymentTerms: supplier.paymentTerms || '',
      notes: supplier.notes || '',
      status: supplier.status || 'ACTIVE',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        supplierName: form.supplierName.trim(),
        country: form.country.trim(),
        ...(form.companyName.trim() ? { companyName: form.companyName.trim() } : {}),
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        ...(form.city.trim() ? { city: form.city.trim() } : {}),
        ...(form.supplierCategory.trim() ? { supplierCategory: form.supplierCategory.trim() } : {}),
        ...(form.paymentTerms.trim() ? { paymentTerms: form.paymentTerms.trim() } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        status: form.status,
      };
      if (editingId) {
        await apiClient.patch(`/suppliers/${editingId}`, payload);
        toast.success('Supplier updated');
      } else {
        await apiClient.post('/suppliers', payload);
        toast.success('Supplier created');
      }
      setModalOpen(false);
      await loadSuppliers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (supplier) => {
    setDeleteTarget(supplier);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/suppliers/${deleteTarget._id}`);
      toast.success('Supplier removed');
      setDeleteTarget(null);
      await loadSuppliers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'supplierName',
      label: 'Supplier',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.supplierName}</p>
          {row.companyName && <p className="text-xs text-slate-500">{row.companyName}</p>}
        </div>
      ),
    },
    { key: 'supplierCategory', label: 'Category', render: (row) => row.supplierCategory || '—' },
    {
      key: 'location',
      label: 'Origin',
      render: (row) => (row.city ? `${row.city}, ${row.country}` : row.country || '—'),
    },
    { key: 'paymentTerms', label: 'Payment Terms', render: (row) => row.paymentTerms || '—' },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge value={row.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5">
          {can(PERMISSIONS.SUPPLIERS_WRITE) && (
            <button
              type="button"
              onClick={() => openEdit(row)}
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-600"
            >
              <Edit3 className="h-4 w-4" />
            </button>
          )}
          {can(PERMISSIONS.SUPPLIERS_DELETE) && (
            <button
              type="button"
              onClick={() => handleDelete(row)}
              className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <AppShell
      title="Suppliers & Vendors"
      subtitle="Manage procurement partners, factory categories, and payment terms"
      actions={
        can(PERMISSIONS.SUPPLIERS_WRITE) && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            Add Supplier
          </button>
        )
      }
    >
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        error={error}
        onRetry={loadSuppliers}
        searchValue={search}
        onSearchChange={(val) => {
          setPage(1);
          setSearch(val);
        }}
        searchPlaceholder="Search suppliers..."
        emptyTitle="No suppliers recorded"
        emptyDescription="Add manufacturers and vendors that supply your export inventory."
        page={page}
        totalPages={meta.totalPages}
        totalItems={meta.total}
        onPageChange={setPage}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Supplier' : 'New Supplier'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Supplier Name *</label>
              <input
                type="text"
                required
                value={form.supplierName}
                onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Country *</label>
              <input
                type="text"
                required
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Company Name</label>
              <input
                type="text"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Category</label>
              <input
                type="text"
                value={form.supplierCategory}
                onChange={(e) => setForm({ ...form, supplierCategory: e.target.value })}
                placeholder="Textiles / Industrial"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Payment Terms</label>
              <input
                type="text"
                value={form.paymentTerms}
                onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
                placeholder="Net 30"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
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
              {saving ? 'Saving...' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Remove Supplier"
        description={`Confirm soft-deletion of supplier "${deleteTarget?.supplierName || ''}"?`}
        confirmLabel="Remove Supplier"
        danger
        loading={deleting}
      />
    </AppShell>
  );
}
