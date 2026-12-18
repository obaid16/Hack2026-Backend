'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Compass, Edit3, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';

const EMPTY_FORM = {
  productName: '',
  SKU: '',
  category: '',
  material: '',
  composition: '',
  intendedUse: '',
  unitOfMeasurement: 'PCS',
  countryOfOrigin: '',
  description: '',
  status: 'ACTIVE',
};

export default function ProductsPage() {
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
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const requestSeqRef = useRef(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadProducts = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/products', {
        params: {
          page,
          limit: 15,
          ...(search.trim() ? { search: search.trim() } : {}),
        },
      });
      if (reqId !== requestSeqRef.current) return;
      setRows(res?.data?.products || res?.data?.items || []);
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
    loadProducts();
  }, [loadProducts]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (product) => {
    setEditingId(product._id);
    setForm({
      productName: product.productName || '',
      SKU: product.SKU || '',
      category: product.category || '',
      material: product.material || '',
      composition: product.composition || '',
      intendedUse: product.intendedUse || '',
      unitOfMeasurement: product.unitOfMeasurement || 'PCS',
      countryOfOrigin: product.countryOfOrigin || '',
      description: product.description || '',
      status: product.status || 'ACTIVE',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        productName: form.productName.trim(),
        ...(form.SKU.trim() ? { SKU: form.SKU.trim().toUpperCase() } : {}),
        ...(form.category.trim() ? { category: form.category.trim() } : {}),
        ...(form.material.trim() ? { material: form.material.trim() } : {}),
        ...(form.composition.trim() ? { composition: form.composition.trim() } : {}),
        ...(form.intendedUse.trim() ? { intendedUse: form.intendedUse.trim() } : {}),
        ...(form.unitOfMeasurement.trim()
          ? { unitOfMeasurement: form.unitOfMeasurement.trim().toUpperCase() }
          : {}),
        ...(form.countryOfOrigin.trim() ? { countryOfOrigin: form.countryOfOrigin.trim() } : {}),
        ...(form.description.trim() ? { description: form.description.trim() } : {}),
        status: form.status,
      };

      if (editingId) {
        await apiClient.patch(`/products/${editingId}`, payload);
        toast.success('Product updated');
      } else {
        await apiClient.post('/products', payload);
        toast.success('Product created');
      }
      setModalOpen(false);
      await loadProducts();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (product) => {
    setDeleteTarget(product);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/products/${deleteTarget._id}`);
      toast.success('Product deleted');
      setDeleteTarget(null);
      await loadProducts();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'productName',
      label: 'Product & SKU',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.productName}</p>
          <p className="font-mono text-[11px] text-slate-500">{row.SKU || 'No SKU'}</p>
        </div>
      ),
    },
    { key: 'category', label: 'Category', render: (row) => row.category || '—' },
    {
      key: 'countryOfOrigin',
      label: 'Origin / UOM',
      render: (row) => `${row.countryOfOrigin || '—'} · ${row.unitOfMeasurement || 'PCS'}`,
    },
    {
      key: 'hsCode',
      label: 'Verified HS Code',
      render: (row) => (
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold text-slate-800">
            {row.selectedHsCode || 'Unclassified'}
          </span>
          <StatusBadge value={row.hsCodeReviewStatus || 'PENDING'} />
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
          <Link
            href={`/intelligence?tab=hs&productId=${row._id}`}
            title="Recommend HS Code"
            aria-label={`Recommend HS Code for ${row.productName || 'product'}`}
            className="rounded-md p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600"
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
          </Link>
          {can(PERMISSIONS.PRODUCTS_WRITE) && (
            <button
              type="button"
              onClick={() => openEdit(row)}
              aria-label={`Edit ${row.productName || 'product'}`}
              title="Edit product"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-brand-600"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {can(PERMISSIONS.PRODUCTS_DELETE) && (
            <button
              type="button"
              onClick={() => handleDelete(row)}
              aria-label={`Delete ${row.productName || 'product'}`}
              title="Delete product"
              className="rounded-md p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-600"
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
      title="Products Catalog"
      subtitle="Specifications, origin declarations, and reviewed HS classifications"
      actions={
        can(PERMISSIONS.PRODUCTS_WRITE) && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        )
      }
    >
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        error={error}
        onRetry={loadProducts}
        searchValue={search}
        onSearchChange={(val) => {
          setPage(1);
          setSearch(val);
        }}
        searchPlaceholder="Search by product name or SKU..."
        emptyTitle="No products yet"
        emptyDescription="Add your export SKUs with composition and origin to use across enquiries, quotes, and HS compliance."
        page={page}
        totalPages={meta.totalPages}
        totalItems={meta.total}
        onPageChange={setPage}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Product' : 'New Product'}
        subtitle="Verified HS codes are managed through Export Intelligence human review"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="product-name" className="block text-xs font-semibold text-slate-700">Product Name *</label>
              <input
                id="product-name"
                type="text"
                required
                aria-required="true"
                value={form.productName}
                onChange={(e) => setForm({ ...form, productName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="product-sku" className="block text-xs font-semibold text-slate-700">SKU</label>
              <input
                id="product-sku"
                type="text"
                value={form.SKU}
                onChange={(e) => setForm({ ...form, SKU: e.target.value.toUpperCase() })}
                placeholder="SKU-1001"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
              />
            </div>
            <div>
              <label htmlFor="product-category" className="block text-xs font-semibold text-slate-700">Category</label>
              <input
                id="product-category"
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="product-uom" className="block text-xs font-semibold text-slate-700">Unit of Measurement</label>
              <input
                id="product-uom"
                type="text"
                value={form.unitOfMeasurement}
                onChange={(e) => setForm({ ...form, unitOfMeasurement: e.target.value.toUpperCase() })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label htmlFor="product-material" className="block text-xs font-semibold text-slate-700">Material</label>
              <input
                id="product-material"
                type="text"
                value={form.material}
                onChange={(e) => setForm({ ...form, material: e.target.value })}
                placeholder="Organic Cotton / 316L Stainless Steel"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="product-composition" className="block text-xs font-semibold text-slate-700">Composition</label>
              <input
                id="product-composition"
                type="text"
                value={form.composition}
                onChange={(e) => setForm({ ...form, composition: e.target.value })}
                placeholder="100% Cotton / Alloy mix"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="product-origin" className="block text-xs font-semibold text-slate-700">Country of Origin</label>
              <input
                id="product-origin"
                type="text"
                value={form.countryOfOrigin}
                onChange={(e) => setForm({ ...form, countryOfOrigin: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="product-status" className="block text-xs font-semibold text-slate-700">Status</label>
              <select
                id="product-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="product-intended-use" className="block text-xs font-semibold text-slate-700">Intended Use</label>
            <input
              id="product-intended-use"
              type="text"
              value={form.intendedUse}
              onChange={(e) => setForm({ ...form, intendedUse: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="product-description" className="block text-xs font-semibold text-slate-700">Description</label>
            <textarea
              id="product-description"
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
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
              {saving ? 'Saving...' : 'Save Product'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Product"
        description={`Confirm soft-deletion of product "${deleteTarget?.productName || ''}"?`}
        confirmLabel="Delete Product"
        danger
        loading={deleting}
      />
    </AppShell>
  );
}
