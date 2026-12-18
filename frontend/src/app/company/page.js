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
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { COMPANY_ROLES, PERMISSIONS, ROLE_LABELS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { handleTabListKeyDown } from '@/hooks/useQueryTab';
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

const EMPTY_CREATE_COMPANY_FORM = {
  companyName: '',
  country: 'India',
  line1: '',
  city: '',
  defaultCurrency: 'USD',
  defaultIncoterm: 'FOB',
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
  const [profileErrors, setProfileErrors] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE_COMPANY_FORM);
  const [createErrors, setCreateErrors] = useState({});
  const [creatingCompany, setCreatingCompany] = useState(false);

  const [members, setMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState(COMPANY_ROLES.EXPORTER_OPERATOR);
  const [inviteError, setInviteError] = useState('');
  const [inviting, setInviting] = useState(false);
  const [updatingMemberId, setUpdatingMemberId] = useState(null);
  const [removeMemberTarget, setRemoveMemberTarget] = useState(null);
  const [removingMember, setRemovingMember] = useState(false);

  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [revokeSessionTarget, setRevokeSessionTarget] = useState(null);
  const [revokingSession, setRevokingSession] = useState(false);
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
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

  const validateCompanyFields = (values, includeExtendedSettings = false) => {
    const nextErrors = {};
    if (!values.companyName || values.companyName.trim().length < 2) {
      nextErrors.companyName = 'Company name must be at least 2 characters.';
    }
    if (!values.country || values.country.trim().length < 2) {
      nextErrors.country = 'Country must be at least 2 characters.';
    }
    if (!values.line1 || values.line1.trim().length < 2) {
      nextErrors.line1 = 'Address line 1 must be at least 2 characters.';
    }
    if (!values.city || values.city.trim().length < 1) {
      nextErrors.city = 'City is required.';
    }
    const currencyCode = (values.defaultCurrency || '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currencyCode)) {
      nextErrors.defaultCurrency = 'Default currency must be a 3-letter ISO code.';
    }
    const incotermCode = (values.defaultIncoterm || '').trim().toUpperCase();
    if (incotermCode && (incotermCode.length < 2 || incotermCode.length > 10)) {
      nextErrors.defaultIncoterm = 'Default incoterm must be 2 to 10 characters.';
    }
    if (includeExtendedSettings) {
      const tz = (values.timezone || '').trim();
      if (!tz || tz.length > 64) {
        nextErrors.timezone = 'Timezone must be between 1 and 64 characters.';
      }
      const prefix = (values.documentPrefix || '').trim();
      if (!prefix || prefix.length > 12) {
        nextErrors.documentPrefix = 'Document prefix must be between 1 and 12 characters.';
      }
    }
    return nextErrors;
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!activeCompanyId || savingProfile || !can(PERMISSIONS.COMPANY_UPDATE)) return;
    const validation = validateCompanyFields(form, true);
    if (Object.keys(validation).length > 0) {
      setProfileErrors(validation);
      return;
    }
    setProfileErrors({});
    setError('');
    setSavingProfile(true);
    try {
      const incotermCode = form.defaultIncoterm.trim().toUpperCase();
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
          defaultCurrency: form.defaultCurrency.trim().toUpperCase(),
          ...(incotermCode ? { defaultIncoterm: incotermCode } : {}),
          timezone: form.timezone.trim(),
          documentPrefix: form.documentPrefix.trim().toUpperCase(),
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
    if (creatingCompany) return;
    const validation = validateCompanyFields(createForm, false);
    if (Object.keys(validation).length > 0) {
      setCreateErrors(validation);
      return;
    }
    setCreateErrors({});
    setError('');
    setCreatingCompany(true);
    try {
      const incotermCode = createForm.defaultIncoterm.trim().toUpperCase();
      const res = await apiClient.post('/companies', {
        companyName: createForm.companyName.trim(),
        country: createForm.country.trim(),
        companyAddress: {
          line1: createForm.line1.trim(),
          city: createForm.city.trim(),
          country: createForm.country.trim(),
        },
        settings: {
          defaultCurrency: createForm.defaultCurrency.trim().toUpperCase(),
          ...(incotermCode ? { defaultIncoterm: incotermCode } : {}),
        },
      });
      const created = res?.data?.company;
      toast.success(`Company "${created?.companyName}" created`);
      setCreateOpen(false);
      setCreateForm(EMPTY_CREATE_COMPANY_FORM);
      setCreateErrors({});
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
    if (!activeCompanyId || inviting || !can(PERMISSIONS.MEMBERS_MANAGE)) return;
    const trimmedEmail = inviteEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setInviteError('Please enter a valid user email address.');
      return;
    }
    setInviteError('');
    setInviting(true);
    try {
      await apiClient.post(`/companies/${activeCompanyId}/members`, {
        email: trimmedEmail,
        role: inviteRole,
      });
      toast.success(`Added ${trimmedEmail} to company`);
      setInviteOpen(false);
      setInviteEmail('');
      setInviteError('');
      await loadMembers();
    } catch (err) {
      setInviteError(err.message);
      toast.error(err.message);
    } finally {
      setInviting(false);
    }
  };

  const handleRoleUpdate = async (memberId, role) => {
    if (!activeCompanyId || updatingMemberId || !can(PERMISSIONS.MEMBERS_MANAGE)) return;
    setUpdatingMemberId(memberId);
    try {
      await apiClient.patch(`/companies/${activeCompanyId}/members/${memberId}`, { role });
      toast.success('Member role updated');
      await loadMembers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const confirmRemoveMember = async () => {
    if (!activeCompanyId || !removeMemberTarget || removingMember || !can(PERMISSIONS.MEMBERS_MANAGE)) return;
    setRemovingMember(true);
    try {
      await apiClient.delete(`/companies/${activeCompanyId}/members/${removeMemberTarget._id}`);
      toast.success('Member removed from workspace');
      setRemoveMemberTarget(null);
      await loadMembers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRemovingMember(false);
    }
  };

  const confirmRevokeSession = async () => {
    if (!revokeSessionTarget || revokingSession) return;
    const sessionId = revokeSessionTarget._id || revokeSessionTarget.id;
    setRevokingSession(true);
    try {
      await apiClient.delete(`/auth/sessions/${sessionId}`);
      toast.success('Session revoked');
      setRevokeSessionTarget(null);
      await loadSessions();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRevokingSession(false);
    }
  };

  const confirmLogoutAll = async () => {
    if (loggingOutAll) return;
    setLoggingOutAll(true);
    try {
      await logoutAll();
      setLogoutAllOpen(false);
    } catch (err) {
      toast.error(err.message || 'Unable to log out all devices');
    } finally {
      setLoggingOutAll(false);
    }
  };

  return (
    <AppShell
      title="Company & Team Governance"
      subtitle="Manage exporter profile, default trade settings, team RBAC roles, and security sessions"
      actions={
        <button
          type="button"
          onClick={() => {
            setCreateErrors({});
            setCreateOpen(true);
          }}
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
        <div
          role="tablist"
          aria-label="Company governance sections"
          className="flex flex-wrap gap-2 border-b border-surface-border pb-3"
        >
          {[
            { id: 'profile', label: 'Company Profile & Settings', icon: Building2 },
            { id: 'members', label: 'Team & Roles', icon: Users },
            { id: 'permissions', label: 'My Permissions', icon: Shield },
            { id: 'security', label: 'Sessions & Security', icon: KeyRound },
          ].map((item) => {
            const Icon = item.icon;
            const companyTabs = ['profile', 'members', 'permissions', 'security'];
            return (
              <button
                key={item.id}
                id={`company-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                aria-controls={`company-tabpanel-${item.id}`}
                tabIndex={tab === item.id ? 0 : -1}
                onClick={() => setTab(item.id)}
                onKeyDown={(e) => handleTabListKeyDown(e, companyTabs, tab, setTab, 'company-tab')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === item.id
                    ? 'bg-[#082B4C] text-white shadow-sm'
                    : 'border border-surface-border bg-white text-ink-secondary hover:bg-surface-canvas hover:text-ink-primary'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`company-tabpanel-${tab}`}
          aria-labelledby={`company-tab-${tab}`}
        >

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
                  onClick={() => {
                    setCreateErrors({});
                    setCreateOpen(true);
                  }}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <Plus className="h-4 w-4" />
                  Create Company Workspace
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} noValidate className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="profile-company-name" className="block text-xs font-semibold text-slate-700">Company Name *</label>
                    <input
                      id="profile-company-name"
                      type="text"
                      aria-required="true"
                      aria-invalid={profileErrors.companyName ? 'true' : undefined}
                      aria-describedby={profileErrors.companyName ? 'profile-company-name-err' : undefined}
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.companyName}
                      onChange={(e) => {
                        setForm({ ...form, companyName: e.target.value });
                        setProfileErrors((prev) => ({ ...prev, companyName: undefined }));
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                    {profileErrors.companyName && (
                      <p id="profile-company-name-err" role="alert" className="mt-1 text-xs text-rose-600">{profileErrors.companyName}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="profile-country" className="block text-xs font-semibold text-slate-700">Country *</label>
                    <input
                      id="profile-country"
                      type="text"
                      aria-required="true"
                      aria-invalid={profileErrors.country ? 'true' : undefined}
                      aria-describedby={profileErrors.country ? 'profile-country-err' : undefined}
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.country}
                      onChange={(e) => {
                        setForm({ ...form, country: e.target.value });
                        setProfileErrors((prev) => ({ ...prev, country: undefined }));
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                    {profileErrors.country && (
                      <p id="profile-country-err" role="alert" className="mt-1 text-xs text-rose-600">{profileErrors.country}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="profile-line1" className="block text-xs font-semibold text-slate-700">Address Line 1 *</label>
                    <input
                      id="profile-line1"
                      type="text"
                      aria-required="true"
                      aria-invalid={profileErrors.line1 ? 'true' : undefined}
                      aria-describedby={profileErrors.line1 ? 'profile-line1-err' : undefined}
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.line1}
                      onChange={(e) => {
                        setForm({ ...form, line1: e.target.value });
                        setProfileErrors((prev) => ({ ...prev, line1: undefined }));
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                    {profileErrors.line1 && (
                      <p id="profile-line1-err" role="alert" className="mt-1 text-xs text-rose-600">{profileErrors.line1}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="profile-line2" className="block text-xs font-semibold text-slate-700">Address Line 2</label>
                    <input
                      id="profile-line2"
                      type="text"
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.line2}
                      onChange={(e) => setForm({ ...form, line2: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-city" className="block text-xs font-semibold text-slate-700">City *</label>
                    <input
                      id="profile-city"
                      type="text"
                      aria-required="true"
                      aria-invalid={profileErrors.city ? 'true' : undefined}
                      aria-describedby={profileErrors.city ? 'profile-city-err' : undefined}
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.city}
                      onChange={(e) => {
                        setForm({ ...form, city: e.target.value });
                        setProfileErrors((prev) => ({ ...prev, city: undefined }));
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                    {profileErrors.city && (
                      <p id="profile-city-err" role="alert" className="mt-1 text-xs text-rose-600">{profileErrors.city}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="profile-state" className="block text-xs font-semibold text-slate-700">State / Province</label>
                    <input
                      id="profile-state"
                      type="text"
                      disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-postal" className="block text-xs font-semibold text-slate-700">Postal Code</label>
                    <input
                      id="profile-postal"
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
                      <label htmlFor="profile-tax-id" className="block text-xs font-semibold text-slate-700">Tax ID / GST</label>
                      <input
                        id="profile-tax-id"
                        type="text"
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.taxId}
                        onChange={(e) => setForm({ ...form, taxId: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="profile-iec" className="block text-xs font-semibold text-slate-700">IEC Code</label>
                      <input
                        id="profile-iec"
                        type="text"
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.iecCode}
                        onChange={(e) => setForm({ ...form, iecCode: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="profile-reg-no" className="block text-xs font-semibold text-slate-700">Registration Number</label>
                      <input
                        id="profile-reg-no"
                        type="text"
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.registrationNumber}
                        onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="profile-eori" className="block text-xs font-semibold text-slate-700">EORI Number</label>
                      <input
                        id="profile-eori"
                        type="text"
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.eoriNumber}
                        onChange={(e) => setForm({ ...form, eoriNumber: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="profile-currency" className="block text-xs font-semibold text-slate-700">Default Currency *</label>
                      <input
                        id="profile-currency"
                        type="text"
                        aria-required="true"
                        aria-invalid={profileErrors.defaultCurrency ? 'true' : undefined}
                        aria-describedby={profileErrors.defaultCurrency ? 'profile-currency-err' : undefined}
                        maxLength={3}
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.defaultCurrency}
                        onChange={(e) => {
                          setForm({ ...form, defaultCurrency: e.target.value.toUpperCase() });
                          setProfileErrors((prev) => ({ ...prev, defaultCurrency: undefined }));
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase disabled:bg-slate-100"
                      />
                      {profileErrors.defaultCurrency && (
                        <p id="profile-currency-err" role="alert" className="mt-1 text-xs text-rose-600">{profileErrors.defaultCurrency}</p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="profile-incoterm" className="block text-xs font-semibold text-slate-700">Default Incoterm</label>
                      <input
                        id="profile-incoterm"
                        type="text"
                        aria-invalid={profileErrors.defaultIncoterm ? 'true' : undefined}
                        aria-describedby={profileErrors.defaultIncoterm ? 'profile-incoterm-err' : undefined}
                        maxLength={10}
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.defaultIncoterm}
                        onChange={(e) => {
                          setForm({ ...form, defaultIncoterm: e.target.value.toUpperCase() });
                          setProfileErrors((prev) => ({ ...prev, defaultIncoterm: undefined }));
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase disabled:bg-slate-100"
                      />
                      {profileErrors.defaultIncoterm && (
                        <p id="profile-incoterm-err" role="alert" className="mt-1 text-xs text-rose-600">{profileErrors.defaultIncoterm}</p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="profile-timezone" className="block text-xs font-semibold text-slate-700">Timezone *</label>
                      <input
                        id="profile-timezone"
                        type="text"
                        aria-required="true"
                        aria-invalid={profileErrors.timezone ? 'true' : undefined}
                        aria-describedby={profileErrors.timezone ? 'profile-timezone-err' : undefined}
                        maxLength={64}
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.timezone}
                        onChange={(e) => {
                          setForm({ ...form, timezone: e.target.value });
                          setProfileErrors((prev) => ({ ...prev, timezone: undefined }));
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                      />
                      {profileErrors.timezone && (
                        <p id="profile-timezone-err" role="alert" className="mt-1 text-xs text-rose-600">{profileErrors.timezone}</p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="profile-doc-prefix" className="block text-xs font-semibold text-slate-700">Document Prefix *</label>
                      <input
                        id="profile-doc-prefix"
                        type="text"
                        aria-required="true"
                        aria-invalid={profileErrors.documentPrefix ? 'true' : undefined}
                        aria-describedby={profileErrors.documentPrefix ? 'profile-doc-prefix-err' : undefined}
                        maxLength={12}
                        disabled={!can(PERMISSIONS.COMPANY_UPDATE)}
                        value={form.documentPrefix}
                        onChange={(e) => {
                          setForm({ ...form, documentPrefix: e.target.value.toUpperCase() });
                          setProfileErrors((prev) => ({ ...prev, documentPrefix: undefined }));
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase disabled:bg-slate-100"
                      />
                      {profileErrors.documentPrefix && (
                        <p id="profile-doc-prefix-err" role="alert" className="mt-1 text-xs text-rose-600">{profileErrors.documentPrefix}</p>
                      )}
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
                  onClick={() => {
                    setInviteError('');
                    setInviteOpen(true);
                  }}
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
            ) : !can(PERMISSIONS.MEMBERS_READ) ? (
              <p className="text-xs text-slate-500">You do not have permission to view company team members.</p>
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
                                aria-label={`Role for ${memberUser.name || memberUser.email || 'member'}`}
                                disabled={updatingMemberId === m._id || removingMember}
                                value={m.role}
                                onChange={(e) => handleRoleUpdate(m._id, e.target.value)}
                                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs disabled:opacity-50"
                              >
                                {Object.entries(COMPANY_ROLES)
                                  .filter(([, val]) => val !== COMPANY_ROLES.COMPANY_OWNER)
                                  .map(([key, val]) => (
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
                                disabled={removingMember || updatingMemberId === m._id}
                                onClick={() => setRemoveMemberTarget(m)}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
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
                disabled={loggingOutAll}
                onClick={() => setLogoutAllOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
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
                      disabled={revokingSession || loggingOutAll}
                      onClick={() => setRevokeSessionTarget(s)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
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
      </div>

      {/* Create Company Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          if (!creatingCompany) setCreateOpen(false);
        }}
        title="Create Company Workspace"
        subtitle="Creates a tenant-isolated exporter workspace with you as Company Owner"
      >
        <form onSubmit={handleCreateCompany} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="create-company-name" className="block text-xs font-semibold text-slate-700">Company Name *</label>
              <input
                id="create-company-name"
                type="text"
                aria-required="true"
                aria-invalid={createErrors.companyName ? 'true' : undefined}
                aria-describedby={createErrors.companyName ? 'create-company-name-err' : undefined}
                value={createForm.companyName}
                onChange={(e) => {
                  setCreateForm({ ...createForm, companyName: e.target.value });
                  setCreateErrors((prev) => ({ ...prev, companyName: undefined }));
                }}
                placeholder="Apex Global Exports Pvt Ltd"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {createErrors.companyName && (
                <p id="create-company-name-err" role="alert" className="mt-1 text-xs text-rose-600">{createErrors.companyName}</p>
              )}
            </div>
            <div>
              <label htmlFor="create-company-country" className="block text-xs font-semibold text-slate-700">Country *</label>
              <input
                id="create-company-country"
                type="text"
                aria-required="true"
                aria-invalid={createErrors.country ? 'true' : undefined}
                aria-describedby={createErrors.country ? 'create-company-country-err' : undefined}
                value={createForm.country}
                onChange={(e) => {
                  setCreateForm({ ...createForm, country: e.target.value });
                  setCreateErrors((prev) => ({ ...prev, country: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {createErrors.country && (
                <p id="create-company-country-err" role="alert" className="mt-1 text-xs text-rose-600">{createErrors.country}</p>
              )}
            </div>
            <div>
              <label htmlFor="create-company-line1" className="block text-xs font-semibold text-slate-700">Address Line 1 *</label>
              <input
                id="create-company-line1"
                type="text"
                aria-required="true"
                aria-invalid={createErrors.line1 ? 'true' : undefined}
                aria-describedby={createErrors.line1 ? 'create-company-line1-err' : undefined}
                value={createForm.line1}
                onChange={(e) => {
                  setCreateForm({ ...createForm, line1: e.target.value });
                  setCreateErrors((prev) => ({ ...prev, line1: undefined }));
                }}
                placeholder="Plot 42, Export Promotion Park"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {createErrors.line1 && (
                <p id="create-company-line1-err" role="alert" className="mt-1 text-xs text-rose-600">{createErrors.line1}</p>
              )}
            </div>
            <div>
              <label htmlFor="create-company-city" className="block text-xs font-semibold text-slate-700">City *</label>
              <input
                id="create-company-city"
                type="text"
                aria-required="true"
                aria-invalid={createErrors.city ? 'true' : undefined}
                aria-describedby={createErrors.city ? 'create-company-city-err' : undefined}
                value={createForm.city}
                onChange={(e) => {
                  setCreateForm({ ...createForm, city: e.target.value });
                  setCreateErrors((prev) => ({ ...prev, city: undefined }));
                }}
                placeholder="Mumbai"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {createErrors.city && (
                <p id="create-company-city-err" role="alert" className="mt-1 text-xs text-rose-600">{createErrors.city}</p>
              )}
            </div>
            <div>
              <label htmlFor="create-company-currency" className="block text-xs font-semibold text-slate-700">Default Currency *</label>
              <input
                id="create-company-currency"
                type="text"
                aria-required="true"
                aria-invalid={createErrors.defaultCurrency ? 'true' : undefined}
                aria-describedby={createErrors.defaultCurrency ? 'create-company-currency-err' : undefined}
                maxLength={3}
                value={createForm.defaultCurrency}
                onChange={(e) => {
                  setCreateForm({ ...createForm, defaultCurrency: e.target.value.toUpperCase() });
                  setCreateErrors((prev) => ({ ...prev, defaultCurrency: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
              {createErrors.defaultCurrency && (
                <p id="create-company-currency-err" role="alert" className="mt-1 text-xs text-rose-600">{createErrors.defaultCurrency}</p>
              )}
            </div>
            <div>
              <label htmlFor="create-company-incoterm" className="block text-xs font-semibold text-slate-700">Default Incoterm</label>
              <input
                id="create-company-incoterm"
                type="text"
                aria-invalid={createErrors.defaultIncoterm ? 'true' : undefined}
                aria-describedby={createErrors.defaultIncoterm ? 'create-company-incoterm-err' : undefined}
                maxLength={10}
                value={createForm.defaultIncoterm}
                onChange={(e) => {
                  setCreateForm({ ...createForm, defaultIncoterm: e.target.value.toUpperCase() });
                  setCreateErrors((prev) => ({ ...prev, defaultIncoterm: undefined }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
              {createErrors.defaultIncoterm && (
                <p id="create-company-incoterm-err" role="alert" className="mt-1 text-xs text-rose-600">{createErrors.defaultIncoterm}</p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={creatingCompany}
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50"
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
        onClose={() => {
          if (!inviting) setInviteOpen(false);
        }}
        title="Add Existing User to Company"
        subtitle="The user must already have a registered ExportMate AI account"
        size="sm"
      >
        <form onSubmit={handleInviteMember} noValidate className="space-y-4">
          <div>
            <label htmlFor="invite-member-email" className="block text-xs font-semibold text-slate-700">User Email *</label>
            <input
              id="invite-member-email"
              type="email"
              aria-required="true"
              aria-invalid={inviteError ? 'true' : undefined}
              aria-describedby={inviteError ? 'invite-member-email-err' : undefined}
              value={inviteEmail}
              onChange={(e) => {
                setInviteEmail(e.target.value);
                if (inviteError) setInviteError('');
              }}
              placeholder="colleague@company.com"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {inviteError && (
              <p id="invite-member-email-err" role="alert" className="mt-1 text-xs text-rose-600">{inviteError}</p>
            )}
          </div>
          <div>
            <label htmlFor="invite-member-role" className="block text-xs font-semibold text-slate-700">Assigned Role *</label>
            <select
              id="invite-member-role"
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
              disabled={inviting}
              onClick={() => setInviteOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50"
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

      <ConfirmDialog
        open={Boolean(removeMemberTarget)}
        onClose={() => {
          if (!removingMember) setRemoveMemberTarget(null);
        }}
        onConfirm={confirmRemoveMember}
        title="Remove Team Member"
        description={`Remove ${removeMemberTarget?.userId?.name || removeMemberTarget?.userId?.email || 'this member'} from ${activeCompany?.companyName || 'this company'}? They will immediately lose workspace access.`}
        confirmLabel="Remove Member"
        danger
        loading={removingMember}
      />

      <ConfirmDialog
        open={Boolean(revokeSessionTarget)}
        onClose={() => {
          if (!revokingSession) setRevokeSessionTarget(null);
        }}
        onConfirm={confirmRevokeSession}
        title="Revoke Authentication Session"
        description={`Revoke the active session for "${revokeSessionTarget?.userAgent || 'Browser / API Session'}" (IP: ${revokeSessionTarget?.ipAddress || 'unknown'})? That device will be signed out.`}
        confirmLabel="Revoke Session"
        danger
        loading={revokingSession}
      />

      <ConfirmDialog
        open={logoutAllOpen}
        onClose={() => {
          if (!loggingOutAll) setLogoutAllOpen(false);
        }}
        onConfirm={confirmLogoutAll}
        title="Logout All Devices"
        description="Sign out of every active device and revoke all refresh sessions for your account? You will need to log in again."
        confirmLabel="Logout All Devices"
        danger
        loading={loggingOutAll}
      />
    </AppShell>
  );
}
