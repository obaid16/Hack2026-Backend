'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Bell,
  CheckCheck,
  Clock,
  Layers,
  Mail,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  Ship,
  Trash2,
  Webhook,
  Workflow,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { ConfirmDialog } from '@/components/ui/Modal';
import { Card, ErrorAlert } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { handleTabListKeyDown, useQueryTab } from '@/hooks/useQueryTab';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

const TradeRouteMap = dynamic(() => import('@/components/maps/TradeRouteMap'), {
  ssr: false,
  loading: () => <div className="h-56 animate-pulse rounded-xl bg-slate-100" />,
});

const TABS = [
  { id: 'notifications', label: 'Notifications & Reminders', icon: Bell, perm: PERMISSIONS.NOTIFICATIONS_VIEW },
  { id: 'workflows', label: 'Workflows', icon: Workflow, perm: PERMISSIONS.AUTOMATION_VIEW },
  { id: 'logistics', label: 'Logistics Tracking', icon: Ship, perm: PERMISSIONS.SHIPMENT_TRACKING_VIEW },
  { id: 'communications', label: 'Communications', icon: MessageSquare, perm: PERMISSIONS.COMMUNICATION_VIEW },
  { id: 'email', label: 'Email Accounts', icon: Mail, perm: PERMISSIONS.EMAIL_CONNECTION_VIEW },
  { id: 'webhooks', label: 'Webhooks', icon: Webhook, perm: PERMISSIONS.WEBHOOK_VIEW },
  { id: 'integrations', label: 'Integrations Hub', icon: Layers, perm: PERMISSIONS.INTEGRATIONS_VIEW },
];

const REMINDER_TYPES = [
  'GENERAL_FOLLOW_UP',
  'PENDING_ENQUIRY',
  'QUOTATION_APPROVAL',
  'SHIPMENT_DEPARTURE',
  'SHIPMENT_ARRIVAL',
  'EXPIRING_DOCUMENT',
  'OVERDUE_PAYMENT',
];

const LOGISTICS_PROVIDER_OPTIONS = [
  'GENERIC_CARRIER_API',
  'PROJECT44',
  'FOURKITES',
  'MARINETRAFFIC',
];

const WEBHOOK_EVENT_OPTIONS = [
  'order.confirmed',
  'shipment.dispatched',
  'shipment.delayed',
  'shipment.arrived',
  'document.uploaded',
  'document.validation.completed',
  'quotation.approved',
  'validation.critical_finding',
];

const AUTO_TAB_RESOURCES = {
  notifications: ['notifications', 'reminders'],
  workflows: ['workflows', 'executions'],
  logistics: ['trackings', 'shipments'],
  communications: ['templates', 'communications'],
  email: ['emailConnections'],
  webhooks: ['webhooks'],
  integrations: ['integrationsOverview', 'syncLogs'],
};

const AUTO_RESOURCE_SPECS = {
  notifications: {
    perm: PERMISSIONS.NOTIFICATIONS_VIEW,
    request: () => apiClient.get('/notifications', { params: { limit: 25 } }),
  },
  reminders: {
    perm: PERMISSIONS.NOTIFICATIONS_VIEW,
    request: () => apiClient.get('/reminders', { params: { limit: 25 } }),
  },
  workflows: {
    perm: PERMISSIONS.AUTOMATION_VIEW,
    request: () => apiClient.get('/automation/workflows', { params: { limit: 25 } }),
  },
  executions: {
    perm: PERMISSIONS.AUTOMATION_VIEW,
    request: () => apiClient.get('/automation/workflows/executions', { params: { limit: 20 } }),
  },
  trackings: {
    perm: PERMISSIONS.SHIPMENT_TRACKING_VIEW,
    request: () => apiClient.get('/integrations/logistics/trackings', { params: { limit: 25 } }),
  },
  shipments: {
    perm: PERMISSIONS.SHIPMENTS_READ,
    request: () => apiClient.get('/shipments', { params: { limit: 50 } }),
  },
  templates: {
    perm: PERMISSIONS.COMMUNICATION_VIEW,
    request: () => apiClient.get('/communications/templates'),
  },
  communications: {
    perm: PERMISSIONS.COMMUNICATION_VIEW,
    request: () => apiClient.get('/communications', { params: { limit: 20 } }),
  },
  emailConnections: {
    perm: PERMISSIONS.EMAIL_CONNECTION_VIEW,
    request: () => apiClient.get('/integrations/email/connections'),
  },
  webhooks: {
    perm: PERMISSIONS.WEBHOOK_VIEW,
    request: () => apiClient.get('/integrations/webhooks'),
  },
  integrationsOverview: {
    perm: PERMISSIONS.INTEGRATIONS_VIEW,
    request: () => apiClient.get('/integrations'),
  },
  syncLogs: {
    perm: PERMISSIONS.INTEGRATIONS_VIEW,
    request: () => apiClient.get('/integrations/sync-logs', { params: { limit: 20 } }),
  },
};

function AutomationWorkspace() {
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();
  const canRef = useRef(can);
  canRef.current = can;

  const visibleTabs = useMemo(
    () => TABS.filter((item) => !item.perm || can(item.perm)),
    [can]
  );
  const visibleTabIds = useMemo(
    () => (visibleTabs.length > 0 ? visibleTabs.map((item) => item.id) : TABS.map((item) => item.id)),
    [visibleTabs]
  );
  const [tab, setTab] = useQueryTab(visibleTabIds, visibleTabIds[0] || 'notifications');
  const [error, setError] = useState('');
  const [loadingTab, setLoadingTab] = useState(false);

  // State across modules
  const [notifications, setNotifications] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [workflows, setWorkflows] = useState([]);
  const [executions, setExecutions] = useState([]);
  const [trackings, setTrackings] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [communications, setCommunications] = useState([]);
  const [emailConnections, setEmailConnections] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [integrationsOverview, setIntegrationsOverview] = useState(null);
  const [syncLogs, setSyncLogs] = useState([]);

  // Forms & submission / validation states
  const [remTitle, setRemTitle] = useState('');
  const [remType, setRemType] = useState('GENERAL_FOLLOW_UP');
  const [remDue, setRemDue] = useState(new Date(Date.now() + 86400 * 1000).toISOString().slice(0, 16));
  const [remError, setRemError] = useState('');
  const [submittingReminder, setSubmittingReminder] = useState(false);

  const [wfName, setWfName] = useState('');
  const [wfTrigger, setWfTrigger] = useState('ORDER_CONFIRMED');
  const [wfActionType, setWfActionType] = useState('CREATE_NOTIFICATION');
  const [wfError, setWfError] = useState('');
  const [submittingWorkflow, setSubmittingWorkflow] = useState(false);
  const [busyWorkflowId, setBusyWorkflowId] = useState(null);

  const [trkShipmentId, setTrkShipmentId] = useState('');
  const [trkProvider, setTrkProvider] = useState('GENERIC_CARRIER_API');
  const [trkNumber, setTrkNumber] = useState('');
  const [trkError, setTrkError] = useState('');
  const [submittingTracking, setSubmittingTracking] = useState(false);

  const [commEmail, setCommEmail] = useState('');
  const [commSubject, setCommSubject] = useState('');
  const [commBody, setCommBody] = useState('');
  const [commApproved, setCommApproved] = useState(false);
  const [commError, setCommError] = useState('');
  const [submittingComm, setSubmittingComm] = useState(false);

  const [emailProvider, setEmailProvider] = useState('GMAIL');
  const [emailAccount, setEmailAccount] = useState('');
  const [emailError, setEmailError] = useState('');
  const [submittingEmail, setSubmittingEmail] = useState(false);

  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState([
    'order.confirmed',
    'shipment.dispatched',
    'document.validation.completed',
  ]);
  const [whError, setWhError] = useState('');
  const [submittingWebhook, setSubmittingWebhook] = useState(false);
  const [deleteWebhookTarget, setDeleteWebhookTarget] = useState(null);
  const [deletingWebhook, setDeletingWebhook] = useState(false);

  const cacheRef = useRef({
    companyId: null,
    loaded: new Set(),
    inFlight: new Map(),
  });

  useEffect(() => {
    if (cacheRef.current.companyId === activeCompanyId) return;
    cacheRef.current.companyId = activeCompanyId;
    cacheRef.current.loaded.clear();
    cacheRef.current.inFlight.clear();
    setNotifications([]);
    setReminders([]);
    setWorkflows([]);
    setExecutions([]);
    setTrackings([]);
    setShipments([]);
    setTemplates([]);
    setCommunications([]);
    setEmailConnections([]);
    setWebhooks([]);
    setIntegrationsOverview(null);
    setSyncLogs([]);
    setError('');
  }, [activeCompanyId]);

  const applyResourcePayload = useCallback((key, res) => {
    const data = res?.data;
    switch (key) {
      case 'notifications':
        setNotifications(data?.notifications || []);
        break;
      case 'reminders':
        setReminders(data?.reminders || []);
        break;
      case 'workflows':
        setWorkflows(data?.workflows || []);
        break;
      case 'executions':
        setExecutions(data?.executions || []);
        break;
      case 'trackings':
        setTrackings(data?.trackings || []);
        break;
      case 'shipments':
        setShipments(data?.shipments || []);
        break;
      case 'templates':
        setTemplates(data?.templates || []);
        break;
      case 'communications':
        setCommunications(data?.communications || []);
        break;
      case 'emailConnections':
        setEmailConnections(data?.connections || []);
        break;
      case 'webhooks':
        setWebhooks(data?.webhooks || []);
        break;
      case 'integrationsOverview':
        setIntegrationsOverview(data || null);
        break;
      case 'syncLogs':
        setSyncLogs(data?.logs || []);
        break;
      default:
        break;
    }
  }, []);

  const loadResources = useCallback(
    async (keys = [], { force = false } = {}) => {
      if (!activeCompanyId) return;
      const cache = cacheRef.current;
      const targetCompany = activeCompanyId;

      const eligibleKeys = keys.filter((key) => {
        const spec = AUTO_RESOURCE_SPECS[key];
        if (!spec) return false;
        if (spec.perm && !canRef.current(spec.perm)) return false;
        if (!force && cache.loaded.has(key)) return false;
        return true;
      });

      if (eligibleKeys.length === 0) return;

      setLoadingTab(true);
      setError('');

      try {
        const settled = await Promise.allSettled(
          eligibleKeys.map((key) => {
            if (!force && cache.inFlight.has(key)) {
              return cache.inFlight.get(key);
            }
            const reqPromise = AUTO_RESOURCE_SPECS[key]
              .request()
              .then((res) => {
                if (cacheRef.current.companyId === targetCompany) {
                  applyResourcePayload(key, res);
                  cacheRef.current.loaded.add(key);
                }
                return res;
              })
              .finally(() => {
                if (cacheRef.current.inFlight.get(key) === reqPromise) {
                  cacheRef.current.inFlight.delete(key);
                }
              });
            cache.inFlight.set(key, reqPromise);
            return reqPromise;
          })
        );

        const failed = settled.find((r) => r.status === 'rejected');
        if (failed && cacheRef.current.companyId === targetCompany) {
          setError(failed.reason?.message || 'Unable to load automation workspace data');
        }
      } catch (err) {
        setError(err.message);
      } finally {
        if (cacheRef.current.companyId === targetCompany) {
          setLoadingTab(false);
        }
      }
    },
    [activeCompanyId, applyResourcePayload]
  );

  const loadTabData = useCallback(
    (tabId, opts) => {
      const resourceKeys = AUTO_TAB_RESOURCES[tabId] || [];
      return loadResources(resourceKeys, opts);
    },
    [loadResources]
  );

  const syncActiveTab = useCallback(async () => {
    cacheRef.current.loaded.clear();
    await loadTabData(tab, { force: true });
  }, [tab, loadTabData]);

  useEffect(() => {
    if (!activeCompanyId || visibleTabs.length === 0) return;
    loadTabData(tab);
  }, [activeCompanyId, tab, visibleTabs.length, loadTabData]);

  // Handlers
  const handleMarkAllRead = async () => {
    if (!can(PERMISSIONS.NOTIFICATIONS_VIEW)) return;
    try {
      await apiClient.post('/notifications/read-all', {});
      toast.success('All notifications marked read');
      await loadResources(['notifications'], { force: true });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateReminder = async (e) => {
    e.preventDefault();
    if (submittingReminder || !can(PERMISSIONS.NOTIFICATIONS_MANAGE)) return;
    if (remTitle.trim().length < 2) {
      setRemError('Reminder title must be at least 2 characters.');
      return;
    }
    const parsedDue = new Date(remDue);
    if (!remDue || Number.isNaN(parsedDue.getTime())) {
      setRemError('Please enter a valid reminder date and time.');
      return;
    }
    setRemError('');
    setSubmittingReminder(true);
    try {
      await apiClient.post('/reminders', {
        title: remTitle.trim(),
        reminderType: remType,
        dueAt: parsedDue.toISOString(),
      });
      toast.success('Reminder scheduled');
      setRemTitle('');
      await loadResources(['reminders'], { force: true });
    } catch (err) {
      setRemError(err.message);
      toast.error(err.message);
    } finally {
      setSubmittingReminder(false);
    }
  };

  const handleCompleteReminder = async (id) => {
    if (!can(PERMISSIONS.NOTIFICATIONS_MANAGE)) return;
    try {
      await apiClient.patch(`/reminders/${id}/complete`, {});
      toast.success('Reminder completed');
      await loadResources(['reminders'], { force: true });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateWorkflow = async (e) => {
    e.preventDefault();
    if (submittingWorkflow || !can(PERMISSIONS.AUTOMATION_CREATE)) return;
    if (wfName.trim().length < 2) {
      setWfError('Workflow name must be at least 2 characters.');
      return;
    }
    setWfError('');
    setSubmittingWorkflow(true);
    try {
      await apiClient.post('/automation/workflows', {
        name: wfName.trim(),
        trigger: wfTrigger,
        actions: [{ actionType: wfActionType }],
      });
      toast.success('Workflow rule created');
      setWfName('');
      await loadResources(['workflows', 'executions'], { force: true });
    } catch (err) {
      setWfError(err.message);
      toast.error(err.message);
    } finally {
      setSubmittingWorkflow(false);
    }
  };

  const handleWorkflowAction = async (id, action) => {
    if (busyWorkflowId) return;
    if (action === 'test' && !can(PERMISSIONS.AUTOMATION_VIEW)) return;
    if ((action === 'activate' || action === 'pause') && !can(PERMISSIONS.AUTOMATION_MANAGE)) return;
    setBusyWorkflowId(id);
    try {
      await apiClient.post(`/automation/workflows/${id}/${action}`, {});
      toast.success(`Workflow ${action} completed`);
      await loadResources(['workflows', 'executions'], { force: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyWorkflowId(null);
    }
  };

  const handleRegisterTracking = async (e) => {
    e.preventDefault();
    if (submittingTracking || !can(PERMISSIONS.SHIPMENT_TRACKING_MANAGE)) return;
    if (!trkShipmentId) {
      setTrkError('Please select a shipment.');
      return;
    }
    if (trkNumber.trim().length < 2) {
      setTrkError('Tracking / container number must be at least 2 characters.');
      return;
    }
    setTrkError('');
    setSubmittingTracking(true);
    try {
      await apiClient.post('/integrations/logistics/trackings', {
        shipmentId: trkShipmentId,
        provider: trkProvider,
        trackingNumber: trkNumber.trim(),
      });
      toast.success('Logistics tracking registered');
      setTrkNumber('');
      await loadResources(['trackings'], { force: true });
    } catch (err) {
      setTrkError(err.message);
      toast.error(err.message);
    } finally {
      setSubmittingTracking(false);
    }
  };

  const handleSendComm = async (e) => {
    e.preventDefault();
    if (submittingComm || !can(PERMISSIONS.COMMUNICATION_SEND)) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(commEmail.trim())) {
      setCommError('Please enter a valid recipient email address.');
      return;
    }
    if (!commSubject.trim()) {
      setCommError('Subject line is required.');
      return;
    }
    if (!commBody.trim()) {
      setCommError('Message body is required.');
      return;
    }
    if (!commApproved) {
      setCommError('Please confirm dispatch approval before sending an external message.');
      return;
    }
    setCommError('');
    setSubmittingComm(true);
    try {
      await apiClient.post('/communications/send', {
        recipientType: 'CUSTOM',
        recipientEmail: commEmail.trim(),
        subject: commSubject.trim(),
        body: commBody.trim(),
        approvalGranted: true,
      });
      toast.success('Communication queued / dispatched');
      setCommEmail('');
      setCommSubject('');
      setCommBody('');
      setCommApproved(false);
      await loadResources(['communications'], { force: true });
    } catch (err) {
      setCommError(err.message);
      toast.error(err.message);
    } finally {
      setSubmittingComm(false);
    }
  };

  const handleConnectEmail = async (e) => {
    e.preventDefault();
    if (submittingEmail || !can(PERMISSIONS.EMAIL_CONNECTION_MANAGE)) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAccount.trim())) {
      setEmailError('Please enter a valid mailbox email address.');
      return;
    }
    setEmailError('');
    setSubmittingEmail(true);
    try {
      const res = await apiClient.post('/integrations/email/connect', {
        provider: emailProvider,
        accountEmail: emailAccount.trim(),
      });
      toast.success(
        res?.data?.authorizationUrl
          ? 'OAuth URL generated (check email connection status)'
          : 'Email connection initiated'
      );
      setEmailAccount('');
      await loadResources(['emailConnections'], { force: true });
    } catch (err) {
      setEmailError(err.message);
      toast.error(err.message);
    } finally {
      setSubmittingEmail(false);
    }
  };

  const toggleWebhookEvent = (eventKey) => {
    setWhEvents((prev) =>
      prev.includes(eventKey) ? prev.filter((item) => item !== eventKey) : [...prev, eventKey]
    );
    if (whError) setWhError('');
  };

  const handleCreateWebhook = async (e) => {
    e.preventDefault();
    if (submittingWebhook || !can(PERMISSIONS.WEBHOOK_MANAGE)) return;
    if (whName.trim().length < 2) {
      setWhError('Webhook name must be at least 2 characters.');
      return;
    }
    let validUrl = false;
    try {
      const parsed = new URL(whUrl.trim());
      validUrl = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      validUrl = false;
    }
    if (!validUrl) {
      setWhError('Enter a valid http:// or https:// webhook URL.');
      return;
    }
    if (whEvents.length === 0) {
      setWhError('Select at least one webhook event.');
      return;
    }
    setWhError('');
    setSubmittingWebhook(true);
    try {
      await apiClient.post('/integrations/webhooks', {
        name: whName.trim(),
        url: whUrl.trim(),
        events: whEvents,
      });
      toast.success('Webhook endpoint registered');
      setWhName('');
      setWhUrl('');
      await loadResources(['webhooks'], { force: true });
    } catch (err) {
      setWhError(err.message);
      toast.error(err.message);
    } finally {
      setSubmittingWebhook(false);
    }
  };

  const confirmDeleteWebhook = async () => {
    if (!deleteWebhookTarget || deletingWebhook || !can(PERMISSIONS.WEBHOOK_MANAGE)) return;
    setDeletingWebhook(true);
    try {
      await apiClient.delete(`/integrations/webhooks/${deleteWebhookTarget._id}`);
      toast.success('Webhook deleted');
      setDeleteWebhookTarget(null);
      await loadResources(['webhooks'], { force: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeletingWebhook(false);
    }
  };

  const logisticsMapData = useMemo(
    () => ({
      markers: shipments.flatMap((s) => [
        ...(s.originCountry ? [{ country: s.originCountry, label: `Origin: ${s.originCountry}` }] : []),
        ...(s.destinationCountry
          ? [{ country: s.destinationCountry, label: `Dest: ${s.destinationCountry}` }]
          : []),
      ]),
      routes: shipments
        .filter((s) => s.originCountry && s.destinationCountry)
        .map((s) => ({ from: s.originCountry, to: s.destinationCountry })),
    }),
    [shipments]
  );

  return (
    <AppShell
      title="Automation, Channels & Integrations"
      subtitle="Declarative workflows, logistics tracking, notifications, email intake, communications, and webhooks"
      actions={
        <button
          type="button"
          disabled={loadingTab}
          onClick={syncActiveTab}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingTab ? 'animate-spin' : ''}`} aria-hidden="true" />
          Sync All
        </button>
      }
    >
      <div className="space-y-6">
        <ErrorAlert message={error} onRetry={() => loadTabData(tab, { force: true })} />

        {loadingTab && (
          <div role="status" aria-live="polite" className="text-xs font-medium text-ink-secondary">
            Loading automation workspace...
          </div>
        )}

        {visibleTabs.length === 0 ? (
          <Card title="Automation &amp; Integrations Restricted">
            <p className="text-xs text-slate-600">
              Your current role does not have permission to access automation, notifications, or integration modules.
            </p>
          </Card>
        ) : (
          <>
        <div
          role="tablist"
          aria-label="Automation and integrations sections"
          className="flex gap-1.5 overflow-x-auto border-b border-surface-border pb-3 sm:flex-wrap sm:gap-2"
        >
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                id={`auto-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                aria-controls={`auto-tabpanel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => handleTabListKeyDown(e, visibleTabIds, tab, setTab, 'auto-tab')}
                className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? 'bg-[#082B4C] text-white shadow-sm'
                    : 'border border-surface-border bg-white text-ink-secondary hover:bg-surface-canvas hover:text-ink-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`auto-tabpanel-${tab}`}
          aria-labelledby={`auto-tab-${tab}`}
        >

        {/* NOTIFICATIONS & REMINDERS */}
        {tab === 'notifications' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card
              title="Notifications Feed"
              action={
                notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark All Read
                  </button>
                )
              }
            >
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500">No notifications yet.</p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {notifications.map((n) => (
                    <div key={n._id} className="rounded-lg border border-slate-200 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{n.title}</span>
                        <StatusBadge value={n.isRead ? 'READ' : 'UNREAD'} />
                      </div>
                      <p className="mt-1 text-slate-600">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card title="Operational Reminders">
              {can(PERMISSIONS.NOTIFICATIONS_MANAGE) && (
              <form onSubmit={handleCreateReminder} noValidate className="mb-4 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    aria-label="Reminder title"
                    aria-required="true"
                    aria-invalid={remError ? 'true' : undefined}
                    aria-describedby={remError ? 'auto-rem-err' : undefined}
                    value={remTitle}
                    onChange={(e) => {
                      setRemTitle(e.target.value);
                      if (remError) setRemError('');
                    }}
                    placeholder="Follow up buyer on LC draft..."
                    className="min-w-0 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs sm:min-w-44 sm:flex-1"
                  />
                  <select
                    aria-label="Reminder type"
                    value={remType}
                    onChange={(e) => setRemType(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs sm:w-auto"
                  >
                    {REMINDER_TYPES.map((typeOption) => (
                      <option key={typeOption} value={typeOption}>
                        {typeOption}
                      </option>
                    ))}
                  </select>
                  <input
                    type="datetime-local"
                    aria-label="Reminder due date"
                    aria-required="true"
                    aria-invalid={remError ? 'true' : undefined}
                    aria-describedby={remError ? 'auto-rem-err' : undefined}
                    value={remDue}
                    onChange={(e) => {
                      setRemDue(e.target.value);
                      if (remError) setRemError('');
                    }}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:w-auto"
                  />
                  <button
                    type="submit"
                    disabled={submittingReminder}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {submittingReminder ? 'Adding...' : 'Add'}
                  </button>
                </div>
                {remError && (
                  <p id="auto-rem-err" role="alert" className="text-xs text-rose-600">{remError}</p>
                )}
              </form>
              )}
              <div className="space-y-2 text-xs">
                {reminders.map((r) => (
                  <div key={r._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5">
                    <div>
                      <p className="font-semibold text-slate-900">{r.title}</p>
                      <p className="flex items-center gap-1 text-slate-500">
                        <Clock className="h-3 w-3" /> {formatDate(r.dueAt, true)}
                      </p>
                    </div>
                    {r.status === 'PENDING' && can(PERMISSIONS.NOTIFICATIONS_MANAGE) ? (
                      <button
                        type="button"
                        onClick={() => handleCompleteReminder(r._id)}
                        className="rounded bg-emerald-50 px-2 py-1 font-semibold text-emerald-700"
                      >
                        Done
                      </button>
                    ) : (
                      <StatusBadge value={r.status} />
                    )}
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* WORKFLOWS */}
        {tab === 'workflows' && (
          <div className="space-y-6">
            {can(PERMISSIONS.AUTOMATION_CREATE) && (
              <Card title="Create Declarative Automation Rule">
                <form onSubmit={handleCreateWorkflow} noValidate className="space-y-2">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <input
                      type="text"
                      aria-label="Workflow name"
                      aria-required="true"
                      aria-invalid={wfError ? 'true' : undefined}
                      aria-describedby={wfError ? 'auto-wf-err' : undefined}
                      value={wfName}
                      onChange={(e) => {
                        setWfName(e.target.value);
                        if (wfError) setWfError('');
                      }}
                      placeholder="Notify ops on order confirm"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <select
                      aria-label="Workflow trigger"
                      value={wfTrigger}
                      onChange={(e) => setWfTrigger(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      {[
                        'ORDER_CONFIRMED',
                        'QUOTATION_APPROVED',
                        'DOCUMENT_UPLOADED',
                        'CRITICAL_FINDING_CREATED',
                        'SHIPMENT_DISPATCHED',
                        'SHIPMENT_DELAYED',
                      ].map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Workflow action"
                      value={wfActionType}
                      onChange={(e) => setWfActionType(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      {[
                        'CREATE_NOTIFICATION',
                        'CREATE_REMINDER',
                        'START_VALIDATION',
                        'CREATE_RISK_ASSESSMENT',
                        'TRIGGER_SHIPMENT_SYNC',
                      ].map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={submittingWorkflow}
                      className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      {submittingWorkflow ? 'Saving...' : 'Save Workflow'}
                    </button>
                  </div>
                  {wfError && (
                    <p id="auto-wf-err" role="alert" className="text-xs text-rose-600">{wfError}</p>
                  )}
                </form>
              </Card>
            )}

            <Card title="Configured Workflows" subtitle={`Recent executions: ${executions.length}`}>
              <div className="space-y-2.5 text-xs">
                {workflows.map((wf) => (
                  <div key={wf._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3">
                    <div>
                      <p className="font-semibold text-slate-900">{wf.name}</p>
                      <p className="text-slate-500">
                        Trigger: {wf.trigger} · Actions: {(wf.actions || []).length}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={wf.status} />
                      <button
                        type="button"
                        disabled={busyWorkflowId === wf._id}
                        onClick={() => handleWorkflowAction(wf._id, 'test')}
                        className="rounded border border-slate-200 px-2 py-1 font-medium text-slate-700 disabled:opacity-50"
                      >
                        Dry Run
                      </button>
                      {can(PERMISSIONS.AUTOMATION_MANAGE) && (
                        wf.status !== 'ACTIVE' ? (
                          <button
                            type="button"
                            disabled={busyWorkflowId === wf._id}
                            onClick={() => handleWorkflowAction(wf._id, 'activate')}
                            className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 font-semibold text-emerald-700 disabled:opacity-50"
                          >
                            <Play className="h-3 w-3" /> Activate
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyWorkflowId === wf._id}
                            onClick={() => handleWorkflowAction(wf._id, 'pause')}
                            className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-1 font-semibold text-amber-800 disabled:opacity-50"
                          >
                            <Pause className="h-3 w-3" /> Pause
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* LOGISTICS */}
        {tab === 'logistics' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Shipment Container & Carrier Tracking">
              {can(PERMISSIONS.SHIPMENT_TRACKING_MANAGE) && (
              <form onSubmit={handleRegisterTracking} noValidate className="mb-4 space-y-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <select
                    aria-label="Tracking shipment"
                    aria-required="true"
                    aria-invalid={trkError ? 'true' : undefined}
                    aria-describedby={trkError ? 'auto-trk-err' : undefined}
                    value={trkShipmentId}
                    onChange={(e) => {
                      setTrkShipmentId(e.target.value);
                      if (trkError) setTrkError('');
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="">Shipment...</option>
                    {shipments.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.shipmentNumber}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Tracking provider"
                    value={trkProvider}
                    onChange={(e) => setTrkProvider(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    {LOGISTICS_PROVIDER_OPTIONS.map((provider) => (
                      <option key={provider} value={provider}>
                        {provider}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label="Tracking number"
                    aria-required="true"
                    aria-invalid={trkError ? 'true' : undefined}
                    aria-describedby={trkError ? 'auto-trk-err' : undefined}
                    value={trkNumber}
                    onChange={(e) => {
                      setTrkNumber(e.target.value);
                      if (trkError) setTrkError('');
                    }}
                    placeholder="BL / Container #"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={submittingTracking}
                    className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {submittingTracking ? 'Registering...' : 'Register Tracker'}
                  </button>
                </div>
                {trkError && (
                  <p id="auto-trk-err" role="alert" className="text-xs text-rose-600">{trkError}</p>
                )}
              </form>
              )}
              <div className="space-y-2 text-xs">
                {trackings.map((t) => (
                  <div key={t._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5">
                    <div>
                      <p className="font-mono font-semibold text-slate-900">{t.trackingNumber}</p>
                      <p className="text-slate-500">{t.provider}</p>
                    </div>
                    <StatusBadge value={t.trackingStatus || 'REGISTERED'} />
                  </div>
                ))}
              </div>
            </Card>
            <Card title="Active Shipment Routes">
              <TradeRouteMap
                markers={logisticsMapData.markers}
                routes={logisticsMapData.routes}
                heightClass="h-64"
              />
            </Card>
          </div>
        )}

        {/* COMMUNICATIONS */}
        {tab === 'communications' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Send Controlled Trade Communication" subtitle={`Available templates: ${templates.length}`}>
              {can(PERMISSIONS.COMMUNICATION_SEND) ? (
              <form onSubmit={handleSendComm} noValidate className="space-y-3 text-xs">
                <input
                  type="email"
                  aria-label="Recipient email"
                  aria-required="true"
                  aria-invalid={commError ? 'true' : undefined}
                  aria-describedby={commError ? 'auto-comm-err' : undefined}
                  value={commEmail}
                  onChange={(e) => {
                    setCommEmail(e.target.value);
                    if (commError) setCommError('');
                  }}
                  placeholder="recipient@buyer.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  aria-label="Communication subject"
                  aria-required="true"
                  aria-invalid={commError ? 'true' : undefined}
                  aria-describedby={commError ? 'auto-comm-err' : undefined}
                  value={commSubject}
                  onChange={(e) => {
                    setCommSubject(e.target.value);
                    if (commError) setCommError('');
                  }}
                  placeholder="Subject line"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  aria-label="Communication body"
                  aria-required="true"
                  aria-invalid={commError ? 'true' : undefined}
                  aria-describedby={commError ? 'auto-comm-err' : undefined}
                  value={commBody}
                  onChange={(e) => {
                    setCommBody(e.target.value);
                    if (commError) setCommError('');
                  }}
                  placeholder="Message body..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    aria-invalid={commError ? 'true' : undefined}
                    aria-describedby={commError ? 'auto-comm-err' : undefined}
                    checked={commApproved}
                    onChange={(e) => {
                      setCommApproved(e.target.checked);
                      if (commError) setCommError('');
                    }}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>I approve dispatching this message to the external recipient above.</span>
                </label>
                {commError && (
                  <p id="auto-comm-err" role="alert" className="text-xs text-rose-600">{commError}</p>
                )}
                <button
                  type="submit"
                  disabled={submittingComm}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submittingComm ? 'Sending...' : 'Send Communication'}
                </button>
              </form>
              ) : (
                <p className="text-xs text-slate-500">
                  Read-only access: dispatching external trade communications requires send permission.
                </p>
              )}
            </Card>
            <Card title="Communication History">
              <div className="space-y-2 text-xs">
                {communications.map((c) => (
                  <div key={c._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5">
                    <div>
                      <p className="font-semibold text-slate-900">{c.subject}</p>
                      <p className="text-slate-500">To: {c.recipientEmail}</p>
                    </div>
                    <StatusBadge value={c.status} />
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* EMAIL */}
        {tab === 'email' && (
          <Card title="Connected Email Inboxes (OAuth 2.0)">
            {can(PERMISSIONS.EMAIL_CONNECTION_MANAGE) && (
            <form onSubmit={handleConnectEmail} noValidate className="mb-4 space-y-2">
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Email provider"
                  value={emailProvider}
                  onChange={(e) => setEmailProvider(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:w-auto"
                >
                  <option value="GMAIL">GMAIL</option>
                  <option value="MICROSOFT_OUTLOOK">MICROSOFT OUTLOOK</option>
                </select>
                <input
                  type="email"
                  aria-label="Mailbox email address"
                  aria-required="true"
                  aria-invalid={emailError ? 'true' : undefined}
                  aria-describedby={emailError ? 'auto-email-err' : undefined}
                  value={emailAccount}
                  onChange={(e) => {
                    setEmailAccount(e.target.value);
                    if (emailError) setEmailError('');
                  }}
                  placeholder="exports@yourcompany.com"
                  className="min-w-0 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs sm:flex-1"
                />
                <button
                  type="submit"
                  disabled={submittingEmail}
                  className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {submittingEmail ? 'Connecting...' : 'Connect Mailbox'}
                </button>
              </div>
              {emailError && (
                <p id="auto-email-err" role="alert" className="text-xs text-rose-600">{emailError}</p>
              )}
            </form>
            )}
            <div className="space-y-2 text-xs">
              {emailConnections.map((conn) => (
                <div key={conn._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3">
                  <div>
                    <p className="font-semibold text-slate-900">{conn.accountEmail}</p>
                    <p className="text-slate-500">{conn.provider}</p>
                  </div>
                  <StatusBadge value={conn.status} />
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* WEBHOOKS */}
        {tab === 'webhooks' && (
          <Card title="Outbound Signed Webhooks (HMAC + SSRF Guarded)">
            {can(PERMISSIONS.WEBHOOK_MANAGE) && (
            <form onSubmit={handleCreateWebhook} noValidate className="mb-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  aria-label="Webhook name"
                  aria-required="true"
                  aria-invalid={whError ? 'true' : undefined}
                  aria-describedby={whError ? 'auto-wh-err' : undefined}
                  value={whName}
                  onChange={(e) => {
                    setWhName(e.target.value);
                    if (whError) setWhError('');
                  }}
                  placeholder="ERP Order Sync"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs sm:w-48"
                />
                <input
                  type="url"
                  aria-label="Webhook endpoint URL"
                  aria-required="true"
                  aria-invalid={whError ? 'true' : undefined}
                  aria-describedby={whError ? 'auto-wh-err' : undefined}
                  value={whUrl}
                  onChange={(e) => {
                    setWhUrl(e.target.value);
                    if (whError) setWhError('');
                  }}
                  placeholder="https://hooks.your-erp.com/exportmate"
                  className="min-w-0 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs sm:flex-1"
                />
                <button
                  type="submit"
                  disabled={submittingWebhook}
                  className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {submittingWebhook ? 'Adding...' : 'Add Webhook'}
                </button>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Subscribed Events *
                </p>
                <div className="flex flex-wrap gap-2">
                  {WEBHOOK_EVENT_OPTIONS.map((eventKey) => (
                    <label
                      key={eventKey}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={whEvents.includes(eventKey)}
                        onChange={() => toggleWebhookEvent(eventKey)}
                      />
                      <span>{eventKey}</span>
                    </label>
                  ))}
                </div>
              </div>
              {whError && (
                <p id="auto-wh-err" role="alert" className="text-xs text-rose-600">{whError}</p>
              )}
            </form>
            )}
            <div className="space-y-2 text-xs">
              {webhooks.map((w) => (
                <div key={w._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3">
                  <div>
                    <p className="font-semibold text-slate-900">{w.name}</p>
                    <p className="font-mono text-slate-500">{w.url}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={w.status} />
                    {can(PERMISSIONS.WEBHOOK_MANAGE) && (
                      <button
                        type="button"
                        aria-label={`Delete webhook ${w.name}`}
                        disabled={deletingWebhook}
                        onClick={() => setDeleteWebhookTarget(w)}
                        className="rounded p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* INTEGRATIONS OVERVIEW */}
        {tab === 'integrations' && (() => {
          const overview = integrationsOverview?.overview || integrationsOverview || {};
          const connections = overview.connections || [];
          const overviewEmails = overview.emailConnections || emailConnections || [];
          const logisticsConns = overview.logisticsConnections || [];
          const webhookCount =
            overview.webhookEndpointsCount !== undefined
              ? overview.webhookEndpointsCount
              : webhooks.length;
          return (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card title="Configured External Connectors">
                {!integrationsOverview ? (
                  <p className="text-xs text-slate-500">
                    No integration overview data returned yet. Select Sync All to refresh connectors.
                  </p>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <span className="text-slate-500">Connectors</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                          {connections.length}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <span className="text-slate-500">Mailboxes</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                          {overviewEmails.length}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <span className="text-slate-500">Logistics</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                          {logisticsConns.length}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <span className="text-slate-500">Webhooks</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                          {webhookCount}
                        </p>
                      </div>
                    </div>

                    {connections.length === 0 && overviewEmails.length === 0 && logisticsConns.length === 0 ? (
                      <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-500">
                        No external connectors configured for this company yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {connections.map((conn) => (
                          <div
                            key={conn._id || conn.providerKey}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2.5"
                          >
                            <div>
                              <p className="font-semibold text-slate-900">
                                {conn.displayName || conn.providerKey}
                              </p>
                              <p className="text-slate-500">
                                {conn.category}
                                {conn.lastTestedAt ? ` · Tested ${formatDate(conn.lastTestedAt, true)}` : ''}
                              </p>
                            </div>
                            <StatusBadge value={conn.status || 'CONNECTED'} />
                          </div>
                        ))}
                        {overviewEmails.map((em) => (
                          <div
                            key={em._id || em.accountEmail}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2.5"
                          >
                            <div>
                              <p className="font-semibold text-slate-900">{em.accountEmail}</p>
                              <p className="text-slate-500">EMAIL · {em.provider}</p>
                            </div>
                            <StatusBadge value={em.status || 'CONNECTED'} />
                          </div>
                        ))}
                        {logisticsConns.map((lg) => (
                          <div
                            key={lg._id || lg.provider}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2.5"
                          >
                            <div>
                              <p className="font-semibold text-slate-900">{lg.provider || lg.displayName}</p>
                              <p className="text-slate-500">LOGISTICS</p>
                            </div>
                            <StatusBadge value={lg.status || 'CONNECTED'} />
                          </div>
                        ))}
                      </div>
                    )}

                    <details className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                      <summary className="cursor-pointer font-medium text-slate-600">
                        Technical Details
                      </summary>
                      <pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">
                        {JSON.stringify(integrationsOverview, null, 2)}
                      </pre>
                    </details>
                  </div>
                )}
              </Card>
              <Card title="Integration Sync Logs">
                <div className="space-y-2 text-xs">
                  {syncLogs.length === 0 ? (
                    <p className="text-slate-500">No sync logs yet.</p>
                  ) : (
                    syncLogs.map((l) => (
                      <div key={l._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                        <div>
                          <span className="font-medium text-slate-900">{l.providerKey || l.category}</span>
                          {l.startedAt && (
                            <p className="text-[11px] text-slate-500">{formatDate(l.startedAt, true)}</p>
                          )}
                        </div>
                        <StatusBadge value={l.status} />
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>
          );
        })()}
        </div>
          </>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(deleteWebhookTarget)}
        onClose={() => {
          if (!deletingWebhook) setDeleteWebhookTarget(null);
        }}
        onConfirm={confirmDeleteWebhook}
        title="Delete Webhook Endpoint"
        description={`Delete webhook "${deleteWebhookTarget?.name || 'endpoint'}" (${deleteWebhookTarget?.url || ''})? Outbound event deliveries to this endpoint will stop permanently.`}
        confirmLabel="Delete Webhook"
        danger
        loading={deletingWebhook}
      />
    </AppShell>
  );
}

export default function AutomationPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading automation console...</div>}>
      <AutomationWorkspace />
    </Suspense>
  );
}
