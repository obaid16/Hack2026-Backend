'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  KeyRound,
  LogOut,
  Plus,
  Save,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Card, ErrorAlert, LoadingSpinner } from '@/components/ui/States';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { COMPANY_ROLES, PERMISSIONS, ROLE_LABELS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

const EMPTY_COMPANY_FORM = {
  companyName: '',
  country: 'India',
  line1: '',
  line2: '',
  city: '',
  state: '',
  postalCode: '',
  taxId: '',
  iecCode: '',
  registrationNumber: '',
  eoriNumber: '',
  defaultCurrency: 'USD',
  defaultIncoterm: 'FOB',
  timezone: 'UTC',
  documentPrefix: 'EM',
};

export default function CompanyManagementPage() {
  const toast = useToast();
  const {
    user,
    activeCompanyId,
    activeCompany,
    activeRole,
    permissions,
    can,
    refreshSession,
    switchCompany,
    logoutAll,
  } = useAuth();

  const [tab, setTab] = useState('profile');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const qTab = new URLSearchParams(window.location.search).get('tab');
      if (qTab && ['profile', 'members', 'permissions', 'security'].includes(qTab)) {
        setTab(qTab);
      }
    }
  }, []);
  const [form, setForm] = useState(EMPTY_COMPANY_FORM);
  const [savingProfile, setSavingProfile] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_COMPANY_FORM);
  const [creatingCompany, setCreatingCompany] = useState(false);

  const [members, setMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState(COMPANY_ROLES.EXPORTER_OPERATOR);
  const [inviting, setInviting] = useState(false);

  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!activeCompany) {
      setForm(EMPTY_COMPANY_FORM);
      return;
    }
    setForm({
      companyName: activeCompany.companyName || '',
      country: activeCompany.country || '',
      line1: activeCompany.companyAddress?.line1 || '',
      line2: activeCompany.companyAddress?.line2 || '',
      city: activeCompany.companyAddress?.city || '',
      state: activeCompany.companyAddress?.state || '',
      postalCode: activeCompany.companyAddress?.postalCode || '',
      taxId: activeCompany.businessIdentifiers?.taxId || '',
      iecCode: activeCompany.businessIdentifiers?.iecCode || '',
      registrationNumber: activeCompany.businessIdentifiers?.registrationNumber || '',
      eoriNumber: activeCompany.businessIdentifiers?.eoriNumber || '',
      defaultCurrency: activeCompany.settings?.defaultCurrency || 'USD',
      defaultIncoterm: activeCompany.settings?.defaultIncoterm || 'FOB',
      timezone: activeCompany.settings?.timezone || 'UTC',
      documentPrefix: activeCompany.settings?.documentPrefix || 'EM',
    });
  }, [activeCompany]);

  const loadMembers = useCallback(async () => {
    if (!activeCompanyId || !can(PERMISSIONS.MEMBERS_READ)) return;
    setLoadingMembers(true);
    try {
      const res = await apiClient.get(`/companies/${activeCompanyId}/members`, {
        params: { limit: 50 },
      });
      setMembers(res?.data?.members || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMembers(false);
    }
  }, [activeCompanyId, can]);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res = await apiClient.get('/auth/sessions');
      setSessions(res?.data?.sessions || []);
    } catch {
      // Ignore if session endpoint not accessible
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    loadMembers();
    loadSessions();
  }, [loadMembers, loadSessions]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError('');
    setSavingProfile(true);
    try {
      const payload = {
        companyName: form.companyName.trim(),
        country: form.country.trim(),
        companyAddress: {
          line1: form.line1.trim(),
          ...(form.line2.trim() ? { line2: form.line2.trim() } : {}),
          city: form.city.trim(),
          ...(form.state.trim() ? { state: form.state.trim() } : {}),
          ...(form.postalCode.trim() ? { postalCode: form.postalCode.trim() } : {}),
          country: form.country.trim(),
        },
        businessIdentifiers: {
          ...(form.taxId.trim() ? { taxId: form.taxId.trim() } : {}),
          ...(form.iecCode.trim() ? { iecCode: form.iecCode.trim() } : {}),
          ...(form.registrationNumber.trim()
            ? { registrationNumber: form.registrationNumber.trim() }
            : {}),
          ...(form.eoriNumber.trim() ? { eoriNumber: form.eoriNumber.trim() } : {}),
        },
        settings: {
          defaultCurrency: (form.defaultCurrency || 'USD').trim().toUpperCase(),
          defaultIncoterm: (form.defaultIncoterm || 'FOB').trim().toUpperCase(),
          timezone: (form.timezone || 'UTC').trim(),
          documentPrefix: (form.documentPrefix || 'EM').trim().toUpperCase(),
        },
      };

      await apiClient.patch(`/companies/${activeCompanyId}`, payload);
      await refreshSession();
      toast.success('Company profile & settings updated');
    } catch (err) {
      setError(err.message);
      toast.error(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateCompany = async (e) => {
    e.preventDefault();
    setError('');
    setCreatingCompany(true);
    try {
      const res = await apiClient.post('/companies', {
        companyName: createForm.companyName.trim(),
        country: createForm.country.trim(),
        companyAddress: {
          line1: createForm.line1.trim(),
          ...(createForm.line2.trim() ? { line2: createForm.line2.trim() } : {}),
          city: createForm.city.trim(),
          ...(createForm.state.trim() ? { state: createForm.state.trim() } : {}),
          ...(createForm.postalCode.trim() ? { postalCode: createForm.postalCode.trim() } : {}),
          country: createForm.country.trim(),
        },
        businessIdentifiers: {
          ...(createForm.taxId.trim() ? { taxId: createForm.taxId.trim() } : {}),
          ...(createForm.iecCode.trim() ? { iecCode: createForm.iecCode.trim() } : {}),
          ...(createForm.registrationNumber.trim()
            ? { registrationNumber: createForm.registrationNumber.trim() }
            : {}),
        },
        settings: {
          defaultCurrency: (createForm.defaultCurrency || 'USD').toUpperCase(),
          defaultIncoterm: (createForm.defaultIncoterm || 'FOB').toUpperCase(),
          timezone: createForm.timezone || 'UTC',
          documentPrefix: (createForm.documentPrefix || 'EM').toUpperCase(),
        },
      });
      const created = res?.data?.company;
      toast.success(`Company "${created?.companyName}" created`);
      setCreateOpen(false);
      setCreateForm(EMPTY_COMPANY_FORM);
      if (created?._id) {
        await switchCompany(created._id);
      } else {
        await refreshSession();
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreatingCompany(false);
    }
  };

  const handleInviteMember = async (e) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setInviting(true);
    try {
      await apiClient.post(`/companies/${activeCompanyId}/members`, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      toast.success(`Added ${inviteEmail.trim()} to company`);
      setInviteOpen(false);
      setInviteEmail('');
      await loadMembers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setInviting(false);
    }
  };

  const handleRoleUpdate = async (memberId, role) => {
    if (!activeCompanyId) return;
    try {
      await apiClient.patch(`/companies/${activeCompanyId}/members/${memberId}`, { role });
      toast.success('Member role updated');
      await loadMembers();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRemoveMember = async (memberId) => {
    if (!activeCompanyId) return;
    try {
      await apiClient.delete(`/companies/${activeCompanyId}/members/${memberId}`);
      toast.success('Member removed from workspace');
      await loadMembers();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRevokeSession = async (sessionId) => {
    try {
      await apiClient.delete(`/auth/sessions/${sessionId}`);
      toast.success('Session revoked');
      await loadSessions();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      title="Company & Team Governance"
      subtitle="Manage exporter profile, default trade settings, team RBAC roles, and security sessions"
      actions={
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
        >
          <Plus className="h-4 w-4" />
          New Company
        </button>
      }
    >
      <div className="space-y-6">
        <ErrorAlert message={error} />

        {/* Tab Bar */}
        <div className="flex flex-wrap gap-2 border-b border-surface-border pb-3">
          {[
            { id: 'profile', label: 'Company Profile & Settings', icon: Building2 },
            { id: 'members', label: 'Team & Roles', icon: Users },
            { id: 'permissions', label: 'My Permissions', icon: Shield },
            { id: 'security', label: 'Sessions & Security', icon: KeyRound },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === item.id
                    ? 'bg-[#082B4C] text-white shadow-sm'
                    : 'border border-surface-border bg-white text-ink-secondary hover:bg-surface-canvas hover:text-ink-primary'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        {tab === 'profile' && (
          <Card
            title="Exporter Profile & Trade Defaults"
            subtitle={
              activeCompany
                ? `Managing ${activeCompany.companyName}`
                : 'No active company selected. Create a company workspace first.'
            }
          >
            {!activeCompanyId ? (
              <div className="py-8 text-center">
                <p className="text-sm text-slate-600">Create your company workspace to get started.</p>
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <Plus className="h-4 w-4" />
                  Create Company Workspace
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Company Name *</label>
                    <input
                      type="text"
                      required
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.companyName}
                      onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Country *</label>
                    <input
                      type="text"
                      required
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.country}
                      onChange={(e) => setForm({ ...form, country: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Address Line 1 *</label>
                    <input
                      type="text"
                      required
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.line1}
                      onChange={(e) => setForm({ ...form, line1: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">City *</label>
                    <input
                      type="text"
                      required
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">State / Province</label>
                    <input
                      type="text"
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Postal Code</label>
                    <input
                      type="text"
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.postalCode}
                      onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-4">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Trade Identifiers & Default Document Settings
                  </h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Tax ID / GST</label>
                      <input
                        type="text"
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.taxId}
                        onChange={(e) => setForm({ ...form, taxId: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">IEC Code</label>
                      <input
                        type="text"
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.iecCode}
                        onChange={(e) => setForm({ ...form, iecCode: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Default Currency</label>
                      <input
                        type="text"
                        maxLength={3}
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.defaultCurrency}
                        onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value.toUpperCase() })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Default Incoterm</label>
                      <input
                        type="text"
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.defaultIncoterm}
                        onChange={(e) => setForm({ ...form, defaultIncoterm: e.target.value.toUpperCase() })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase disabled:bg-slate-100"
                      />
                    </div>
                  </div>
                </div>

                {can(PERMISSIONS.COMPANY_UPDATE) && (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                    >
                      <Save className="h-4 w-4" />
                      {savingProfile ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                )}
              </form>
            )}
          </Card>
        )}

        {tab === 'members' && (
          <Card
            title="Team Members & Role Assignments"
            subtitle="Role-based access control isolated per company"
            action={
              can(PERMISSIONS.MEMBERS_MANAGE) &&
              activeCompanyId && (
                <button
                  type="button"
                  onClick={() => setInviteOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add Member
                </button>
              )
            }
          >
            {loadingMembers ? (
              <LoadingSpinner />
            ) : !activeCompanyId ? (
              <p className="text-xs text-slate-500">Select or create a company to manage members.</p>
            ) : members.length === 0 ? (
              <p className="text-xs text-slate-500">No members returned.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {members.map((m) => {
                      const memberUser = m.userId || {};
                      return (
                        <tr key={m._id}>
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {memberUser.name || 'User'}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{memberUser.email || '—'}</td>
                          <td className="px-4 py-3">
                            {can(PERMISSIONS.MEMBERS_MANAGE) && m.role !== COMPANY_ROLES.COMPANY_OWNER ? (
                              <select
                                value={m.role}
                                onChange={(e) => handleRoleUpdate(m._id, e.target.value)}
                                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
                              >
                                {Object.entries(COMPANY_ROLES).map(([key, val]) => (
                                  <option key={key} value={val}>
                                    {ROLE_LABELS[val] || val}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span>{ROLE_LABELS[m.role] || m.role}</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge value={m.status} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            {can(PERMISSIONS.MEMBERS_MANAGE) && m.role !== COMPANY_ROLES.COMPANY_OWNER && (
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(m._id)}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Remove
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        {tab === 'permissions' && (
          <Card
            title="Current Role & Permission Scope"
            subtitle={`Signed in as ${user?.email || '—'} · Role: ${ROLE_LABELS[activeRole] || activeRole || 'None'}`}
          >
            {permissions.length === 0 ? (
              <p className="text-xs text-slate-500">No active company permissions assigned.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {permissions.map((perm) => (
                  <span
                    key={perm}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            )}
          </Card>
        )}

        {tab === 'security' && (
          <Card
            title="Active Authentication Sessions"
            subtitle="HttpOnly refresh sessions tracked server-side"
            action={
              <button
                type="button"
                onClick={logoutAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout All Devices
              </button>
            }
          >
            {loadingSessions ? (
              <LoadingSpinner />
            ) : sessions.length === 0 ? (
              <p className="text-xs text-slate-500">No active session metadata returned.</p>
            ) : (
              <div className="space-y-2.5">
                {sessions.map((s) => (
                  <div
                    key={s._id || s.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {s.userAgent || 'Browser / API Session'}
                      </p>
                      <p className="text-slate-500">
                        IP: {s.ipAddress || '—'} · Expires: {formatDate(s.expiresAt, true)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(s._id || s.id)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-rose-600 hover:bg-rose-50"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>

      {/* Create Company Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Company Workspace"
        subtitle="Creates a tenant-isolated exporter workspace with you as Company Owner"
      >
        <form onSubmit={handleCreateCompany} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Company Name *</label>
              <input
                type="text"
                required
                value={createForm.companyName}
                onChange={(e) => setCreateForm({ ...createForm, companyName: e.target.value })}
                placeholder="Apex Global Exports Pvt Ltd"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Country *</label>
              <input
                type="text"
                required
                value={createForm.country}
                onChange={(e) => setCreateForm({ ...createForm, country: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Address Line 1 *</label>
              <input
                type="text"
                required
                value={createForm.line1}
                onChange={(e) => setCreateForm({ ...createForm, line1: e.target.value })}
                placeholder="Plot 42, Export Promotion Park"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">City *</label>
              <input
                type="text"
                required
                value={createForm.city}
                onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })}
                placeholder="Mumbai"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Default Currency</label>
              <input
                type="text"
                maxLength={3}
                value={createForm.defaultCurrency}
                onChange={(e) =>
                  setCreateForm({ ...createForm, defaultCurrency: e.target.value.toUpperCase() })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Default Incoterm</label>
              <input
                type="text"
                value={createForm.defaultIncoterm}
                onChange={(e) =>
                  setCreateForm({ ...createForm, defaultIncoterm: e.target.value.toUpperCase() })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingCompany}
              className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {creatingCompany ? 'Creating...' : 'Create Workspace'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Invite Member Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Add Existing User to Company"
        subtitle="The user must already have a registered ExportMate AI account"
        size="sm"
      >
        <form onSubmit={handleInviteMember} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">User Email *</label>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="colleague@company.com"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Assigned Role *</label>
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {Object.values(COMPANY_ROLES)
                .filter((r) => r !== COMPANY_ROLES.COMPANY_OWNER)
                .map((roleVal) => (
                  <option key={roleVal} value={roleVal}>
                    {ROLE_LABELS[roleVal] || roleVal}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={inviting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {inviting ? 'Adding...' : 'Add Member'}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
