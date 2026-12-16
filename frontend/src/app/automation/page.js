'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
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
import { Card, ErrorAlert } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

const TradeRouteMap = dynamic(() => import('@/components/maps/TradeRouteMap'), {
  ssr: false,
  loading: () => <div className="h-56 animate-pulse rounded-xl bg-slate-100" />,
});

const TABS = [
  { id: 'notifications', label: 'Notifications & Reminders', icon: Bell },
  { id: 'workflows', label: 'Workflows', icon: Workflow },
  { id: 'logistics', label: 'Logistics Tracking', icon: Ship },
  { id: 'communications', label: 'Communications', icon: MessageSquare },
  { id: 'email', label: 'Email Accounts', icon: Mail },
  { id: 'webhooks', label: 'Webhooks', icon: Webhook },
  { id: 'integrations', label: 'Integrations Hub', icon: Layers },
];

function AutomationWorkspace() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [tab, setTab] = useState(searchParams.get('tab') || 'notifications');
  const [error, setError] = useState('');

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

  // Forms
  const [remTitle, setRemTitle] = useState('');
  const [remDue, setRemDue] = useState(new Date(Date.now() + 86400 * 1000).toISOString().slice(0, 16));

  const [wfName, setWfName] = useState('');
  const [wfTrigger, setWfTrigger] = useState('ORDER_CONFIRMED');
  const [wfActionType, setWfActionType] = useState('CREATE_NOTIFICATION');

  const [trkShipmentId, setTrkShipmentId] = useState('');
  const [trkProvider, setTrkProvider] = useState('GENERIC_CARRIER_API');
  const [trkNumber, setTrkNumber] = useState('');

  const [commEmail, setCommEmail] = useState('');
  const [commSubject, setCommSubject] = useState('');
  const [commBody, setCommBody] = useState('');

  const [emailProvider, setEmailProvider] = useState('GMAIL');
  const [emailAccount, setEmailAccount] = useState('');

  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');

  const loadAll = useCallback(async () => {
    if (!activeCompanyId) return;
    setError('');
    try {
      const settled = await Promise.allSettled([
        apiClient.get('/notifications', { params: { limit: 25 } }),
        apiClient.get('/reminders', { params: { limit: 25 } }),
        apiClient.get('/automation/workflows', { params: { limit: 25 } }),
        apiClient.get('/automation/workflows/executions', { params: { limit: 20 } }),
        apiClient.get('/integrations/logistics/trackings', { params: { limit: 25 } }),
        apiClient.get('/shipments', { params: { limit: 50 } }),
        apiClient.get('/communications/templates'),
        apiClient.get('/communications', { params: { limit: 20 } }),
        apiClient.get('/integrations/email/connections'),
        apiClient.get('/integrations/webhooks'),
        apiClient.get('/integrations'),
        apiClient.get('/integrations/sync-logs', { params: { limit: 20 } }),
      ]);

      if (settled[0].status === 'fulfilled') setNotifications(settled[0].value?.data?.notifications || []);
      if (settled[1].status === 'fulfilled') setReminders(settled[1].value?.data?.reminders || []);
      if (settled[2].status === 'fulfilled') setWorkflows(settled[2].value?.data?.workflows || []);
      if (settled[3].status === 'fulfilled') setExecutions(settled[3].value?.data?.executions || []);
      if (settled[4].status === 'fulfilled') setTrackings(settled[4].value?.data?.trackings || []);
      if (settled[5].status === 'fulfilled') setShipments(settled[5].value?.data?.shipments || []);
      if (settled[6].status === 'fulfilled') setTemplates(settled[6].value?.data?.templates || []);
      if (settled[7].status === 'fulfilled') setCommunications(settled[7].value?.data?.communications || []);
      if (settled[8].status === 'fulfilled') setEmailConnections(settled[8].value?.data?.connections || []);
      if (settled[9].status === 'fulfilled') setWebhooks(settled[9].value?.data?.webhooks || []);
      if (settled[10].status === 'fulfilled') setIntegrationsOverview(settled[10].value?.data || null);
      if (settled[11].status === 'fulfilled') setSyncLogs(settled[11].value?.data?.logs || []);
    } catch (err) {
      setError(err.message);
    }
  }, [activeCompanyId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Handlers
  const handleMarkAllRead = async () => {
    try {
      await apiClient.post('/notifications/read-all', {});
      toast.success('All notifications marked read');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateReminder = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/reminders', {
        title: remTitle.trim(),
        reminderType: 'GENERAL_FOLLOW_UP',
        dueAt: new Date(remDue).toISOString(),
      });
      toast.success('Reminder scheduled');
      setRemTitle('');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCompleteReminder = async (id) => {
    try {
      await apiClient.patch(`/reminders/${id}/complete`, {});
      toast.success('Reminder completed');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateWorkflow = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/automation/workflows', {
        name: wfName.trim(),
        trigger: wfTrigger,
        actions: [{ actionType: wfActionType, config: { title: wfName.trim(), message: `Triggered by ${wfTrigger}` } }],
      });
      toast.success('Workflow rule created');
      setWfName('');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleWorkflowAction = async (id, action) => {
    try {
      await apiClient.post(`/automation/workflows/${id}/${action}`, {});
      toast.success(`Workflow ${action} completed`);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRegisterTracking = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/integrations/logistics/trackings', {
        shipmentId: trkShipmentId,
        provider: trkProvider,
        trackingNumber: trkNumber.trim(),
      });
      toast.success('Logistics tracking registered');
      setTrkNumber('');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSendComm = async (e) => {
    e.preventDefault();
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
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleConnectEmail = async (e) => {
    e.preventDefault();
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
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateWebhook = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/integrations/webhooks', {
        name: whName.trim(),
        url: whUrl.trim(),
        events: ['order.confirmed', 'shipment.dispatched', 'document.validation.completed'],
      });
      toast.success('Webhook endpoint registered');
      setWhName('');
      setWhUrl('');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteWebhook = async (id) => {
    try {
      await apiClient.delete(`/integrations/webhooks/${id}`);
      toast.success('Webhook deleted');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      title="Automation, Channels & Integrations"
      subtitle="Declarative workflows, logistics tracking, notifications, email intake, communications, and webhooks"
      actions={
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sync All
        </button>
      }
    >
      <div className="space-y-6">
        <ErrorAlert message={error} onRetry={loadAll} />

        <div className="flex flex-wrap gap-2 border-b border-surface-border pb-3">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? 'bg-[#082B4C] text-white shadow-sm'
                    : 'border border-surface-border bg-white text-ink-secondary hover:bg-surface-canvas hover:text-ink-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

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
              <form onSubmit={handleCreateReminder} className="mb-4 flex flex-wrap gap-2">
                <input
                  type="text"
                  required
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="Follow up buyer on LC draft..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="datetime-local"
                  value={remDue}
                  onChange={(e) => setRemDue(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </form>
              <div className="space-y-2 text-xs">
                {reminders.map((r) => (
                  <div key={r._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5">
                    <div>
                      <p className="font-semibold text-slate-900">{r.title}</p>
                      <p className="flex items-center gap-1 text-slate-500">
                        <Clock className="h-3 w-3" /> {formatDate(r.dueAt, true)}
                      </p>
                    </div>
                    {r.status === 'PENDING' ? (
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
                <form onSubmit={handleCreateWorkflow} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <input
                    type="text"
                    required
                    value={wfName}
                    onChange={(e) => setWfName(e.target.value)}
                    placeholder="Notify ops on order confirm"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <select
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
                    className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Save Workflow
                  </button>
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
                        onClick={() => handleWorkflowAction(wf._id, 'test')}
                        className="rounded border border-slate-200 px-2 py-1 font-medium text-slate-700"
                      >
                        Dry Run
                      </button>
                      {wf.status !== 'ACTIVE' ? (
                        <button
                          type="button"
                          onClick={() => handleWorkflowAction(wf._id, 'activate')}
                          className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 font-semibold text-emerald-700"
                        >
                          <Play className="h-3 w-3" /> Activate
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleWorkflowAction(wf._id, 'pause')}
                          className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-1 font-semibold text-amber-800"
                        >
                          <Pause className="h-3 w-3" /> Pause
                        </button>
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
              <form onSubmit={handleRegisterTracking} className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  required
                  value={trkShipmentId}
                  onChange={(e) => setTrkShipmentId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="">Shipment...</option>
                  {shipments.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.shipmentNumber}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={trkNumber}
                  onChange={(e) => setTrkNumber(e.target.value)}
                  placeholder="BL / Container #"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white"
                >
                  Register Tracker
                </button>
              </form>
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
                markers={shipments.flatMap((s) => [
                  ...(s.originCountry ? [{ country: s.originCountry, label: `Origin: ${s.originCountry}` }] : []),
                  ...(s.destinationCountry
                    ? [{ country: s.destinationCountry, label: `Dest: ${s.destinationCountry}` }]
                    : []),
                ])}
                routes={shipments
                  .filter((s) => s.originCountry && s.destinationCountry)
                  .map((s) => ({ from: s.originCountry, to: s.destinationCountry }))}
                heightClass="h-64"
              />
            </Card>
          </div>
        )}

        {/* COMMUNICATIONS */}
        {tab === 'communications' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Send Controlled Trade Communication" subtitle={`Available templates: ${templates.length}`}>
              <form onSubmit={handleSendComm} className="space-y-3 text-xs">
                <input
                  type="email"
                  required
                  value={commEmail}
                  onChange={(e) => setCommEmail(e.target.value)}
                  placeholder="recipient@buyer.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  value={commSubject}
                  onChange={(e) => setCommSubject(e.target.value)}
                  placeholder="Subject line"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  required
                  value={commBody}
                  onChange={(e) => setCommBody(e.target.value)}
                  placeholder="Message body..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send Communication
                </button>
              </form>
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
            <form onSubmit={handleConnectEmail} className="mb-4 flex flex-wrap gap-2">
              <select
                value={emailProvider}
                onChange={(e) => setEmailProvider(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="GMAIL">GMAIL</option>
                <option value="MICROSOFT_OUTLOOK">MICROSOFT OUTLOOK</option>
              </select>
              <input
                type="email"
                required
                value={emailAccount}
                onChange={(e) => setEmailAccount(e.target.value)}
                placeholder="exports@yourcompany.com"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Connect Mailbox
              </button>
            </form>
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
            <form onSubmit={handleCreateWebhook} className="mb-4 flex flex-wrap gap-2">
              <input
                type="text"
                required
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                placeholder="ERP Order Sync"
                className="w-48 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="url"
                required
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://hooks.your-erp.com/exportmate"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Add Webhook
              </button>
            </form>
            <div className="space-y-2 text-xs">
              {webhooks.map((w) => (
                <div key={w._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3">
                  <div>
                    <p className="font-semibold text-slate-900">{w.name}</p>
                    <p className="font-mono text-slate-500">{w.url}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={w.status} />
                    <button
                      type="button"
                      onClick={() => handleDeleteWebhook(w._id)}
                      className="rounded p-1.5 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* INTEGRATIONS OVERVIEW */}
        {tab === 'integrations' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Configured External Connectors">
              <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">
                {JSON.stringify(integrationsOverview || { status: 'Loaded' }, null, 2)}
              </pre>
            </Card>
            <Card title="Integration Sync Logs">
              <div className="space-y-2 text-xs">
                {syncLogs.length === 0 ? (
                  <p className="text-slate-500">No sync logs yet.</p>
                ) : (
                  syncLogs.map((l) => (
                    <div key={l._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                      <span>{l.providerKey || l.category}</span>
                      <StatusBadge value={l.status} />
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        )}
      </div>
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
