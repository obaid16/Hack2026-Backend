'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BellRing,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Loader2,
  MapPin,
  MessageSquareMore,
  Package,
  Plus,
  RefreshCw,
  Search,
  Send,
  Ship,
  ShoppingCart,
  Sparkles,
  UploadCloud,
  UserPlus,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MaritimeHeroArtwork } from '@/components/brand/ExportMateLogo';
import { AppShell } from '@/components/layout/AppShell';
import { StaggerGrid, StaggerItem, FadeEntrance } from '@/components/motion/MotionPrimitives';
import { Card, ErrorAlert, PageSkeleton } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { DEMO_ACCOUNT, populateSampleWorkspace } from '@/lib/demoWorkspace';
import { formatCurrency, formatDate } from '@/lib/format';

const TradeRouteMap = dynamic(() => import('@/components/maps/TradeRouteMap'), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-xl bg-surface-canvas" />,
});

const SHIPMENT_DONUT_COLORS = {
  'In Transit': '#08B6A5',
  'At Port': '#082B4C',
  Delivered: '#10B981',
  Pending: '#F59E0B',
};

const QUICK_ACTIONS = [
  { label: 'Create Enquiry', href: '/enquiries', icon: MessageSquareMore, accent: 'text-[#08B6A5]' },
  { label: 'Create Quotation', href: '/quotations', icon: FileSpreadsheet, accent: 'text-[#082B4C]' },
  { label: 'Add Buyer', href: '/buyers', icon: UserPlus, accent: 'text-[#078F85]' },
  { label: 'Create Order', href: '/orders', icon: ShoppingCart, accent: 'text-[#08B6A5]' },
  { label: 'Add Shipment', href: '/shipments', icon: Ship, accent: 'text-[#082B4C]' },
  { label: 'Upload Document', href: '/documents', icon: UploadCloud, accent: 'text-[#078F85]' },
];

const SUGGESTED_PROMPTS = [
  'Explain my pending export tasks.',
  'Summarize my active shipments.',
  'Find discrepancies in my documents.',
];

export default function DashboardPage() {
  const {
    user,
    activeCompanyId,
    activeCompany,
    can,
    login,
    logout,
    switchCompany,
    refreshSession,
  } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState('6M');
  const [shipmentTab, setShipmentTab] = useState('overview'); // 'overview' | 'map'
  const [shipmentSearch, setShipmentSearch] = useState('');
  const [seedingSample, setSeedingSample] = useState(false);
  const [switchingDemo, setSwitchingDemo] = useState(false);

  const [assistantPrompt, setAssistantPrompt] = useState('');
  const [assistantReply, setAssistantReply] = useState('');
  const [assistantMeta, setAssistantMeta] = useState(null);
  const [askingAssistant, setAskingAssistant] = useState(false);
  const [assistantError, setAssistantError] = useState('');

  const [data, setData] = useState({
    enquiries: { items: [], total: 0 },
    shipments: { items: [], total: 0 },
    quotations: { items: [], total: 0 },
    orders: { items: [], total: 0 },
    products: { items: [], total: 0 },
    documents: { items: [], total: 0 },
    validations: { items: [], total: 0 },
    reminders: { items: [], total: 0 },
    risks: { items: [], total: 0 },
  });

  const canRef = useRef(can);
  canRef.current = can;

  const loadDashboard = useCallback(async () => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const hasPerm = canRef.current;
      const results = await Promise.allSettled([
        hasPerm(PERMISSIONS.SHIPMENTS_READ)
          ? apiClient.get('/shipments', { params: { limit: 30 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.QUOTATIONS_READ)
          ? apiClient.get('/quotations', { params: { limit: 30 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.ORDERS_READ)
          ? apiClient.get('/orders', { params: { limit: 50 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.PRODUCTS_READ)
          ? apiClient.get('/products', { params: { limit: 30 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.DOCUMENTS_VIEW)
          ? apiClient.get('/documents', { params: { limit: 30 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.VALIDATIONS_VIEW)
          ? apiClient.get('/validations/runs', { params: { limit: 20 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.NOTIFICATIONS_VIEW)
          ? apiClient.get('/reminders', { params: { status: 'PENDING', limit: 15 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.INTELLIGENCE_RISK_VIEW)
          ? apiClient.get('/intelligence/risk-assessments', { params: { limit: 10 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.ENQUIRIES_READ)
          ? apiClient.get('/enquiries', { params: { limit: 15 } })
          : Promise.resolve(null),
      ]);

      const pick = (settled, listKey) => {
        if (settled.status !== 'fulfilled' || !settled.value) return { items: [], total: 0 };
        const res = settled.value;
        const raw = res?.data;
        const items =
          (listKey && raw?.[listKey]) || raw?.items || (Array.isArray(raw) ? raw : []);
        const total = res?.meta?.total ?? items.length;
        return { items, total };
      };

      setData({
        shipments: pick(results[0], 'shipments'),
        quotations: pick(results[1], 'quotations'),
        orders: pick(results[2], 'orders'),
        products: pick(results[3], 'products'),
        documents: pick(results[4], 'documents'),
        validations: pick(results[5], 'validationRuns'),
        reminders: pick(results[6], 'reminders'),
        risks: pick(results[7], 'assessments'),
        enquiries: pick(results[8], 'enquiries'),
      });
    } catch (err) {
      setError(err.message || 'Unable to load dashboard operations data');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // A. Greeting & Date
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  }, []);

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    []
  );

  // D. My Tasks / Needs Attention (strictly backed by real records)
  const needsAttentionTasks = useMemo(() => {
    const tasks = [];

    for (const q of data.quotations.items) {
      if (['DRAFT', 'UNDER_REVIEW'].includes(q.status)) {
        tasks.push({
          id: `qt-${q._id}`,
          title: `Approve Quotation ${q.quotationNumber}`,
          reason: `${q.buyerId?.buyerName || 'Buyer'} quote (${formatCurrency(
            q.totalAmount,
            q.currency
          )}) cannot be finalized until reviewed.`,
          status: q.status,
          ctaLabel: 'Review Quotation',
          href: '/quotations',
          priorityRank: 1,
        });
      }
    }

    for (const o of data.orders.items) {
      const st = o.orderStatus || o.status;
      if (['DRAFT', 'PO_RECEIVED', 'UNDER_REVIEW', 'NEEDS_CLARIFICATION'].includes(st)) {
        tasks.push({
          id: `ord-${o._id}`,
          title: `Confirm Order ${o.orderNumber}`,
          reason: `Order for ${o.buyerId?.buyerName || 'buyer'} requires confirmation before scheduling shipment.`,
          status: st,
          ctaLabel: 'Confirm Order',
          href: '/orders',
          priorityRank: 1,
        });
      }
    }

    for (const vr of data.validations.items) {
      const hasIssues = (vr.blockingIssueCount || 0) > 0 || vr.overallResult === 'FAILED';
      if (hasIssues || vr.isStale) {
        tasks.push({
          id: `val-${vr._id}`,
          title: vr.isStale
            ? `Re-run Stale Validation ${vr.validationNumber || ''}`
            : `Resolve Discrepancies in ${vr.validationNumber || 'Validation Run'}`,
          reason: vr.isStale
            ? 'Source records changed after this validation ran; re-verify document consistency.'
            : `${vr.blockingIssueCount || 1} blocking inconsistency finding(s) flagged across commercial records.`,
          status: vr.isStale ? 'WARNING' : vr.overallResult || 'FAILED',
          ctaLabel: 'Inspect Issues',
          href: '/validations',
          priorityRank: 0,
        });
      }
    }

    for (const doc of data.documents.items) {
      if (['UPLOAD_PENDING', 'UNDER_REVIEW', 'QUARANTINED'].includes(doc.status)) {
        tasks.push({
          id: `doc-${doc._id}`,
          title: `Review Document ${doc.documentTitle || doc.originalFileName}`,
          reason: `Document ${doc.documentNumber || ''} is in ${String(doc.status).replace(/_/g, ' ')} state.`,
          status: doc.status,
          ctaLabel: 'Review Document',
          href: '/documents',
          priorityRank: 2,
        });
      }
    }

    for (const shp of data.shipments.items) {
      const st = shp.shipmentStatus || shp.status;
      const etaPassed =
        shp.expectedArrivalDate &&
        new Date(shp.expectedArrivalDate) < new Date() &&
        !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(st);

      if (st === 'ON_HOLD' || etaPassed || st === 'DRAFT') {
        tasks.push({
          id: `shp-${shp._id}`,
          title: `Update Shipment ${shp.shipmentNumber || ''}`,
          reason: etaPassed
            ? `Estimated arrival date (${formatDate(shp.expectedArrivalDate)}) passed without delivery confirmation.`
            : st === 'ON_HOLD'
            ? 'Shipment is currently on hold; check customs or carrier notes.'
            : `Draft consignment to ${shp.destinationCountry || 'destination'} is ready for dispatch preparation.`,
          status: etaPassed ? 'HIGH' : st,
          ctaLabel: 'Update Shipment',
          href: '/shipments',
          priorityRank: etaPassed || st === 'ON_HOLD' ? 1 : 3,
        });
      }
    }

    for (const rem of data.reminders.items) {
      tasks.push({
        id: `rem-${rem._id}`,
        title: rem.title,
        reason: rem.notes || `Scheduled operational reminder due ${formatDate(rem.dueAt)}.`,
        status: rem.status || 'PENDING',
        ctaLabel: 'Open Reminders',
        href: '/automation?tab=notifications',
        priorityRank: 2,
      });
    }

    return tasks.sort((a, b) => a.priorityRank - b.priorityRank);
  }, [data]);

  // C. 4 Core Business Overview KPIs
  const overviewKpis = useMemo(() => {
    const activeOrders = data.orders.items.filter(
      (o) => !['CANCELLED', 'COMPLETED'].includes(o.orderStatus || o.status)
    );
    const activeShipments = data.shipments.items.filter(
      (s) => !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(s.shipmentStatus || s.status)
    );
    const pendingDocuments = data.documents.items.filter((d) =>
      ['UPLOAD_PENDING', 'PROCESSING', 'UNDER_REVIEW', 'QUARANTINED'].includes(d.status)
    );

    const primaryCurrency = activeCompany?.settings?.defaultCurrency || 'USD';
    const activeOrderValue = activeOrders.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0);

    return [
      {
        label: 'Active Orders',
        value: activeOrders.length,
        note:
          activeOrders.length > 0
            ? `${formatCurrency(activeOrderValue, primaryCurrency)} in flight · ${data.orders.total} total`
            : `${data.orders.total} total orders recorded`,
        icon: ShoppingCart,
        href: '/orders',
        accent: 'border-t-[#08B6A5]',
        iconBg: 'bg-[#DDF7F2] text-[#078F85]',
      },
      {
        label: 'Active Shipments',
        value: activeShipments.length,
        note: `${data.shipments.total} total consignments tracked`,
        icon: Ship,
        href: '/shipments',
        accent: 'border-t-[#082B4C]',
        iconBg: 'bg-[#082B4C]/10 text-[#082B4C]',
      },
      {
        label: 'Pending Documents',
        value: pendingDocuments.length,
        note: `${data.documents.total} file(s) in private vault`,
        icon: FileText,
        href: '/documents',
        accent: 'border-t-amber-500',
        iconBg: 'bg-amber-50 text-amber-700',
      },
      {
        label: 'Pending Actions',
        value: needsAttentionTasks.length,
        note:
          needsAttentionTasks.length > 0
            ? 'Approvals, validations, or updates due'
            : 'All pending actions up to date',
        icon: ClipboardCheck,
        href: '#needs-attention',
        accent: 'border-t-[#078F85]',
        iconBg: 'bg-[#DDF7F2] text-[#078F85]',
      },
    ];
  }, [data, activeCompany, needsAttentionTasks.length]);

  // E. Export Activity Trend (strictly real orders)
  const exportTrendData = useMemo(() => {
    const now = new Date();
    const daysCutoff = { '7D': 7, '30D': 30, '6M': 180, '1Y': 365 }[period] || 180;
    const cutoff = new Date(now.getTime() - daysCutoff * 86400 * 1000);

    const buckets = new Map();
    const sortedOrders = [...data.orders.items].sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );

    for (const o of sortedOrders) {
      const dt = new Date(o.createdAt);
      if (Number.isNaN(dt.getTime()) || dt < cutoff) continue;
      const key =
        period === '7D' || period === '30D'
          ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      const prev = buckets.get(key) || { label: key, exportValue: 0, orderCount: 0 };
      prev.exportValue += Number(o.totalAmount || 0);
      prev.orderCount += 1;
      buckets.set(key, prev);
    }

    return Array.from(buckets.values());
  }, [data.orders.items, period]);

  // F. Shipment Overview Donut + Table + Route Map
  const shipmentStatusData = useMemo(() => {
    const counts = { 'In Transit': 0, 'At Port': 0, Delivered: 0, Pending: 0 };
    for (const s of data.shipments.items) {
      const st = s.shipmentStatus || s.status || 'PLANNED';
      if (st === 'DELIVERED' || st === 'COMPLETED') counts.Delivered += 1;
      else if (['IN_TRANSIT', 'DISPATCHED'].includes(st)) counts['In Transit'] += 1;
      else if (['ARRIVED', 'CUSTOMS_CLEARED', 'CUSTOMS_PROCESSING'].includes(st)) counts['At Port'] += 1;
      else counts.Pending += 1;
    }
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value, color: SHIPMENT_DONUT_COLORS[name] }))
      .filter((x) => x.value > 0);
  }, [data.shipments.items]);

  const tradeMapData = useMemo(() => {
    const markers = [];
    const routes = [];
    const seen = new Set();

    for (const s of data.shipments.items) {
      if (s.originCountry && !seen.has(`O:${s.originCountry}`)) {
        seen.add(`O:${s.originCountry}`);
        markers.push({ country: s.originCountry, label: `Origin: ${s.originCountry}`, detail: s.originPort || '' });
      }
      if (s.destinationCountry && !seen.has(`D:${s.destinationCountry}`)) {
        seen.add(`D:${s.destinationCountry}`);
        markers.push({
          country: s.destinationCountry,
          label: `Destination: ${s.destinationCountry}`,
          detail: s.destinationPort || '',
        });
      }
      if (s.originCountry && s.destinationCountry) {
        routes.push({ from: s.originCountry, to: s.destinationCountry });
      }
    }

    if (markers.length === 0 && activeCompany?.country) {
      markers.push({
        country: activeCompany.country,
        label: activeCompany.companyName || 'Company HQ',
        detail: activeCompany.country,
      });
    }

    return { markers, routes };
  }, [data.shipments.items, activeCompany]);

  const filteredShipments = useMemo(() => {
    const q = shipmentSearch.trim().toLowerCase();
    return data.shipments.items.filter((s) => {
      if (!q) return true;
      return (
        String(s.shipmentNumber || '').toLowerCase().includes(q) ||
        String(s.destinationCountry || '').toLowerCase().includes(q) ||
        String(s.buyerId?.buyerName || '').toLowerCase().includes(q)
      );
    });
  }, [data.shipments.items, shipmentSearch]);

  // G. Recent Business Activity (strictly synthesized from real records)
  const recentActivity = useMemo(() => {
    const events = [];

    for (const e of data.enquiries.items.slice(0, 4)) {
      events.push({
        id: `act-enq-${e._id}`,
        label: `Enquiry ${e.enquiryNumber || ''} received for ${e.destinationCountry || 'export'}`,
        meta: e.buyerId?.buyerName || 'Buyer Enquiry',
        status: e.status,
        at: e.createdAt,
        href: '/enquiries',
      });
    }
    for (const q of data.quotations.items.slice(0, 4)) {
      events.push({
        id: `act-qt-${q._id}`,
        label: `Quotation ${q.quotationNumber} (${formatCurrency(q.totalAmount, q.currency)})`,
        meta: q.buyerId?.buyerName || 'Commercial Quotation',
        status: q.status,
        at: q.updatedAt || q.createdAt,
        href: '/quotations',
      });
    }
    for (const o of data.orders.items.slice(0, 4)) {
      events.push({
        id: `act-ord-${o._id}`,
        label: `Order ${o.orderNumber} (${formatCurrency(o.totalAmount, o.currency)})`,
        meta: o.buyerId?.buyerName || 'Export Order',
        status: o.orderStatus || o.status,
        at: o.updatedAt || o.createdAt,
        href: '/orders',
      });
    }
    for (const d of data.documents.items.slice(0, 4)) {
      events.push({
        id: `act-doc-${d._id}`,
        label: `Document uploaded: ${d.documentTitle || d.originalFileName}`,
        meta: d.category?.replace(/_/g, ' ') || 'Document Vault',
        status: d.status,
        at: d.createdAt,
        href: '/documents',
      });
    }
    for (const s of data.shipments.items.slice(0, 4)) {
      events.push({
        id: `act-shp-${s._id}`,
        label: `Shipment ${s.shipmentNumber || ''} (${s.destinationCountry || ''})`,
        meta: `${s.transportMode || 'SEA'} Freight`,
        status: s.shipmentStatus || s.status,
        at: s.updatedAt || s.createdAt,
        href: '/shipments',
      });
    }

    return events
      .filter((x) => x.at)
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 7);
  }, [data]);

  // H. Grounded AI Copilot Signals (never invented)
  const aiSignals = useMemo(() => {
    const signals = [];
    const pendingHs = data.products.items.filter(
      (p) => !p.selectedHsCode || !['VERIFIED', 'APPROVED'].includes(p.hsCodeReviewStatus)
    );
    if (pendingHs.length > 0) {
      signals.push({
        text: `${pendingHs.length} catalog product(s) need human-verified HS codes.`,
        href: '/intelligence?tab=hs',
      });
    }
    const flaggedRuns = data.validations.items.filter(
      (r) => (r.blockingIssueCount || 0) > 0 || r.overallResult === 'FAILED'
    );
    if (flaggedRuns.length > 0) {
      signals.push({
        text: `${flaggedRuns.length} cross-document validation run(s) contain discrepancies.`,
        href: '/validations',
      });
    }
    const openRisks = data.risks.items.filter((r) => ['HIGH', 'CRITICAL'].includes(r.overallRiskLevel));
    if (openRisks.length > 0) {
      signals.push({
        text: `${openRisks.length} shipment/trade-route risk assessment(s) require reviewer sign-off.`,
        href: '/intelligence?tab=risk',
      });
    }
    return signals;
  }, [data]);

  // I. Upcoming Tasks & Milestones
  const upcomingTasks = useMemo(() => {
    const items = [];
    for (const rem of data.reminders.items) {
      items.push({
        id: `r-${rem._id}`,
        title: rem.title,
        dueText: `Due ${formatDate(rem.dueAt)}`,
        type: 'Reminder',
        href: '/automation?tab=notifications',
      });
    }
    for (const shp of data.shipments.items) {
      if (
        shp.expectedArrivalDate &&
        !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(shp.shipmentStatus || shp.status)
      ) {
        items.push({
          id: `eta-${shp._id}`,
          title: `${shp.shipmentNumber} expected arrival (${shp.destinationCountry})`,
          dueText: `ETA ${formatDate(shp.expectedArrivalDate)}`,
          type: 'Shipment ETA',
          href: '/shipments',
        });
      }
    }
    for (const q of data.quotations.items.filter((x) => ['DRAFT', 'UNDER_REVIEW'].includes(x.status))) {
      items.push({
        id: `q-${q._id}`,
        title: `Approve Quotation ${q.quotationNumber}`,
        dueText: q.validUntil ? `Valid until ${formatDate(q.validUntil)}` : 'Awaiting sign-off',
        type: 'Approval',
        href: '/quotations',
      });
    }
    return items.slice(0, 6);
  }, [data]);

  const handleAskCopilot = async (promptText) => {
    const q = (promptText ?? assistantPrompt).trim();
    if (q.length < 2) return;
    setAssistantError('');
    setAskingAssistant(true);
    try {
      const res = await apiClient.post('/intelligence/assistant/query', { question: q });
      const msg =
        res?.data?.answer ||
        res?.data?.reply ||
        'Response received from ExportMate AI Assistant.';
      setAssistantReply(msg);
      setAssistantMeta({
        provider: res?.data?.aiProviderUsed,
        citations: res?.data?.citations || [],
      });
      if (!promptText) setAssistantPrompt('');
    } catch (err) {
      setAssistantError(err.message || 'AI assistant request failed');
    } finally {
      setAskingAssistant(false);
    }
  };

  const handlePopulateSampleData = async () => {
    setSeedingSample(true);
    try {
      await populateSampleWorkspace({ activeCompanyId, switchCompany, refreshSession });
      toast?.success?.('Sample export operations loaded cleanly.');
      await loadDashboard();
    } catch (err) {
      toast?.error?.(err.message || 'Unable to load sample workspace data');
    } finally {
      setSeedingSample(false);
    }
  };

  const handleOpenDemoAccount = async () => {
    if (!login || !logout) return;
    setSwitchingDemo(true);
    try {
      await logout();
      await login({
        email: DEMO_ACCOUNT.email,
        password: DEMO_ACCOUNT.password,
        rememberMe: true,
      });
      toast?.success?.(`Opened ${DEMO_ACCOUNT.companyName} live demo`);
      await loadDashboard();
    } catch (err) {
      toast?.error?.(err.message || 'Unable to switch to demo workspace');
    } finally {
      setSwitchingDemo(false);
    }
  };

  return (
    <AppShell
      title="Export Operations Dashboard"
      subtitle={
        activeCompany
          ? `${activeCompany.companyName} · ${activeCompany.country || 'International Trade'}`
          : 'Your Export Operations Command Center'
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/ai-assistant"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#08B6A5]/40 bg-[#DDF7F2]/60 px-3 py-1.5 text-xs font-semibold text-[#078F85] transition-colors hover:bg-[#DDF7F2]"
          >
            <Bot className="h-3.5 w-3.5" />
            Ask AI Copilot
          </Link>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 py-1.5 text-xs font-semibold text-ink-primary transition-colors hover:bg-surface-canvas"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      }
    >
      {loading ? (
        <PageSkeleton />
      ) : !activeCompanyId ? (
        <div className="mx-auto max-w-3xl rounded-2xl border border-surface-border bg-white p-8 shadow-elevated sm:p-10">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DDF7F2] px-3 py-1 text-[11px] font-semibold text-[#078F85]">
                <Sparkles className="h-3.5 w-3.5" />
                Workspace Quick Start
              </span>
              <h2 className="text-2xl font-bold tracking-tight text-[#082B4C]">
                Welcome to ExportMate AI, {user?.name?.split(' ')[0] || 'Exporter'}
              </h2>
              <p className="max-w-xl text-sm leading-relaxed text-ink-secondary">
                Create your company workspace or load sample export data to start managing buyers, orders, shipments, documents, and compliance checks.
              </p>
            </div>
            <MaritimeHeroArtwork className="hidden h-24 w-44 shrink-0 rounded-xl border border-surface-border md:block" />
          </div>

          <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              type="button"
              disabled={seedingSample || switchingDemo}
              onClick={handlePopulateSampleData}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#08B6A5] px-4 py-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85] disabled:opacity-60"
            >
              {seedingSample ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {seedingSample ? 'Setting Up Sample Co...' : 'Create Workspace + Sample Data'}
            </button>

            {login && (
              <button
                type="button"
                disabled={seedingSample || switchingDemo}
                onClick={handleOpenDemoAccount}
                className="flex items-center justify-center gap-2 rounded-xl bg-[#082B4C] px-4 py-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#102B50] disabled:opacity-60"
              >
                {switchingDemo ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4 text-[#08B6A5]" />}
                {switchingDemo ? 'Opening Demo...' : 'Open Live Demo Account'}
              </button>
            )}

            <Link
              href="/company"
              className="flex items-center justify-center gap-2 rounded-xl border border-surface-border bg-surface-canvas px-4 py-3 text-xs font-semibold text-ink-primary transition-colors hover:border-[#08B6A5] hover:bg-white"
            >
              Set Up Company Manually
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <ErrorAlert message={error} onRetry={loadDashboard} />

          {data.orders.total === 0 && data.shipments.total === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#8CE2D6] bg-[#DDF7F2]/45 px-5 py-4">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-[#082B4C]">
                  Your workspace is ready for your first export workflow
                </p>
                <p className="text-xs text-[#172B43]/80">
                  Start by creating a Buyer Enquiry above, or load starter sample data into{' '}
                  <strong>{activeCompany?.companyName}</strong>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={seedingSample || switchingDemo}
                  onClick={handlePopulateSampleData}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#08B6A5] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#078F85] disabled:opacity-60"
                >
                  {seedingSample && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Load Sample Export Data
                </button>
              </div>
            </div>
          )}

          {/* A. Welcome Area */}
          <FadeEntrance className="relative flex flex-col justify-between gap-5 overflow-hidden rounded-2xl border border-surface-border bg-white p-5 shadow-card sm:flex-row sm:items-center sm:px-7 sm:py-6">
            <div className="pointer-events-none absolute inset-y-0 right-0 w-1/3 bg-gradient-to-l from-[#DDF7F2]/40 to-transparent" aria-hidden="true" />
            <div className="relative z-10 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="rounded-full bg-[#DDF7F2] px-2.5 py-0.5 uppercase tracking-wider text-[#078F85]">
                  {todayFormatted}
                </span>
                <span className="rounded-full bg-[#082B4C]/8 px-2.5 py-0.5 text-[#082B4C]">
                  {activeCompany?.companyName}
                </span>
              </div>
              <h2 className="text-xl font-bold tracking-tight text-[#082B4C] sm:text-2xl">
                {greeting}, {user?.name?.split(' ')[0] || 'Exporter'}! Here&apos;s what&apos;s happening with your export operations.
              </h2>
              <p className="max-w-2xl text-xs leading-relaxed text-ink-secondary">
                See what needs your attention today, launch common workflows cleanly, or review active shipments and compliance checks.
              </p>
              <div className="pt-1">
                <Link
                  href="/enquiries"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#08B6A5] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85]"
                >
                  <Plus className="h-4 w-4" />
                  Create New Enquiry
                </Link>
              </div>
            </div>
            <div className="relative z-10 hidden shrink-0 md:block">
              <MaritimeHeroArtwork className="h-28 w-52 rounded-xl border border-surface-border shadow-sm" />
            </div>
          </FadeEntrance>

          {/* B. Quick Actions */}
          <section aria-labelledby="quick-actions-heading">
            <div className="mb-3 flex items-center justify-between">
              <h3 id="quick-actions-heading" className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
                Quick Actions
              </h3>
              <span className="text-[11px] text-ink-secondary">Jump directly into a core workflow</span>
            </div>
            <StaggerGrid className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {QUICK_ACTIONS.map((act) => {
                const Icon = act.icon;
                return (
                  <StaggerItem key={act.label}>
                    <Link
                      href={act.href}
                      className="flex h-full items-center gap-2.5 rounded-xl border border-surface-border bg-white px-3.5 py-3 text-xs font-semibold text-ink-primary shadow-card transition-all duration-150 hover:-translate-y-0.5 hover:border-[#08B6A5] hover:bg-[#DDF7F2]/25 hover:shadow-elevated"
                    >
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F5F8FA] ${act.accent}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="leading-tight">{act.label}</span>
                    </Link>
                  </StaggerItem>
                );
              })}
            </StaggerGrid>
          </section>

          {/* C. 4 Core Business Overview KPIs */}
          <StaggerGrid className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {overviewKpis.map((card) => {
              const Icon = card.icon;
              const isAnchor = card.href.startsWith('#');
              const inner = (
                <div className="flex w-full items-start justify-between">
                  <div className="min-w-0 pr-2">
                    <p className="text-xs font-semibold text-ink-secondary">{card.label}</p>
                    <p className="mt-1.5 text-[28px] font-bold leading-tight tabular-nums text-ink-primary">
                      {card.value}
                    </p>
                    <p className="mt-1.5 truncate text-[11px] text-ink-secondary">{card.note}</p>
                  </div>
                  <div className={`shrink-0 rounded-xl p-2.5 ${card.iconBg}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
              );
              const classes = `flex items-start rounded-xl border border-surface-border border-t-2 ${card.accent} bg-white p-5 shadow-card transition-all duration-150 hover:-translate-y-0.5 hover:border-[#08B6A5] hover:shadow-elevated`;

              return (
                <StaggerItem key={card.label}>
                  {isAnchor ? (
                    <a href={card.href} className={classes}>
                      {inner}
                    </a>
                  ) : (
                    <Link href={card.href} className={classes}>
                      {inner}
                    </Link>
                  )}
                </StaggerItem>
              );
            })}
          </StaggerGrid>

          {/* D. My Tasks / Needs Attention */}
          <section id="needs-attention">
            <Card
              title="Needs Attention"
              subtitle="Prioritized approvals, document checks, discrepancies, and shipment actions"
              action={
                <span className="rounded-full bg-[#DDF7F2] px-2.5 py-1 text-[11px] font-bold text-[#078F85]">
                  {needsAttentionTasks.length} item(s)
                </span>
              }
            >
              {needsAttentionTasks.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <CheckCircle2 className="mb-2 h-8 w-8 text-[#08B6A5]" />
                  <p className="text-sm font-semibold text-ink-primary">Everything is up to date</p>
                  <p className="mt-1 max-w-md text-xs text-ink-secondary">
                    No unapproved quotations, blocked validations, or pending document reviews require your action right now.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-surface-border">
                  {needsAttentionTasks.slice(0, 6).map((task) => (
                    <div
                      key={task.id}
                      className="flex flex-col justify-between gap-3 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-ink-primary">{task.title}</p>
                          <StatusBadge value={task.status} />
                        </div>
                        <p className="text-xs text-ink-secondary">{task.reason}</p>
                      </div>
                      <Link
                        href={task.href}
                        className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-[#08B6A5]/40 bg-[#DDF7F2]/40 px-3 py-1.5 text-xs font-semibold text-[#078F85] transition-colors hover:bg-[#08B6A5] hover:text-white sm:self-center"
                      >
                        {task.ctaLabel}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </section>

          {/* E & F: Export Activity Chart + Shipment Overview (Summary + Route Map progressive disclosure) */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <Card
              title="Export Activity"
              subtitle="Monthly export value based on recorded orders"
              className="xl:col-span-6"
              action={
                <div className="inline-flex rounded-lg border border-surface-border bg-surface-canvas p-0.5 text-xs">
                  {['7D', '30D', '6M', '1Y'].map((rng) => (
                    <button
                      key={rng}
                      type="button"
                      onClick={() => setPeriod(rng)}
                      className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                        period === rng
                          ? 'bg-[#08B6A5] text-white shadow-xs'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {rng}
                    </button>
                  ))}
                </div>
              }
            >
              {exportTrendData.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center text-center text-xs text-ink-secondary">
                  <Package className="mb-2 h-7 w-7 text-slate-300" />
                  No order transactions recorded in the selected window ({period}).
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={exportTrendData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="exportTealGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#08B6A5" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#08B6A5" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5EDF2" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#718096' }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#718096' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(val) =>
                          val >= 1000 ? `$${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k` : `$${val}`
                        }
                      />
                      <Tooltip
                        formatter={(val) => [formatCurrency(val, 'USD'), 'Order Value']}
                        contentStyle={{
                          borderRadius: '12px',
                          borderColor: '#E5EDF2',
                          boxShadow: '0 8px 24px -6px rgba(8, 43, 76, 0.14)',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="exportValue"
                        name="Order Value"
                        stroke="#08B6A5"
                        strokeWidth={2.5}
                        fillOpacity={1}
                        fill="url(#exportTealGrad)"
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card
              title="Shipment Overview"
              subtitle="Live status distribution & active consignments"
              className="xl:col-span-6"
              action={
                <div className="inline-flex rounded-lg border border-surface-border bg-surface-canvas p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setShipmentTab('overview')}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                      shipmentTab === 'overview'
                        ? 'bg-[#082B4C] text-white'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    Summary &amp; List
                  </button>
                  <button
                    type="button"
                    onClick={() => setShipmentTab('map')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                      shipmentTab === 'map'
                        ? 'bg-[#082B4C] text-white'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    <MapPin className="h-3 w-3" />
                    Route Map
                  </button>
                </div>
              }
            >
              {shipmentTab === 'map' ? (
                <TradeRouteMap
                  markers={tradeMapData.markers}
                  routes={tradeMapData.routes}
                  heightClass="h-64"
                />
              ) : data.shipments.items.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center text-center text-xs text-ink-secondary">
                  <Ship className="mb-2 h-7 w-7 text-slate-300" />
                  No shipments recorded yet.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
                    <div className="relative h-36 sm:col-span-5">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={shipmentStatusData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={38}
                            outerRadius={56}
                            paddingAngle={3}
                            isAnimationActive={false}
                          >
                            {shipmentStatusData.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-lg font-bold tabular-nums text-[#082B4C]">
                          {data.shipments.total}
                        </span>
                        <span className="text-[10px] font-semibold uppercase text-ink-secondary">
                          Shipments
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs sm:col-span-7">
                      {shipmentStatusData.map((s) => (
                        <div
                          key={s.name}
                          className="flex items-center justify-between rounded-lg border border-surface-border bg-surface-canvas px-3 py-2"
                        >
                          <span className="flex items-center gap-1.5 text-ink-secondary">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                            {s.name}
                          </span>
                          <strong className="tabular-nums text-ink-primary">{s.value}</strong>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Compact Shipment Quick Table */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-secondary" />
                        <input
                          type="search"
                          value={shipmentSearch}
                          onChange={(e) => setShipmentSearch(e.target.value)}
                          placeholder="Filter consignments..."
                          className="w-full rounded-lg border border-surface-border bg-surface-canvas py-1.5 pl-8 pr-2.5 text-xs"
                        />
                      </div>
                      <Link href="/shipments" className="text-xs font-semibold text-[#08B6A5] hover:text-[#078F85]">
                        View all →
                      </Link>
                    </div>
                    <div className="divide-y divide-surface-border rounded-xl border border-surface-border bg-white">
                      {filteredShipments.slice(0, 3).map((s) => (
                        <Link
                          key={s._id}
                          href="/shipments"
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-surface-canvas"
                        >
                          <div className="min-w-0">
                            <p className="font-mono font-semibold text-ink-primary">
                              {s.shipmentNumber || s._id.slice(-8)} · {s.destinationCountry || '—'}
                            </p>
                            <p className="truncate text-[11px] text-ink-secondary">
                              {s.buyerId?.buyerName || 'Importer'} · ETA {formatDate(s.expectedArrivalDate || s.createdAt)}
                            </p>
                          </div>
                          <StatusBadge value={s.shipmentStatus || s.status || 'PLANNED'} />
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* G, H & I: Recent Activity + AI Export Copilot + Upcoming Tasks */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* G. Recent Activity */}
            <Card title="Recent Activity" subtitle="Latest updates across orders, quotes, docs & shipments">
              {recentActivity.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center text-center text-xs text-ink-secondary">
                  <Activity className="mb-2 h-6 w-6 text-slate-300" />
                  No recent activity recorded yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {recentActivity.map((ev) => (
                    <Link
                      key={ev.id}
                      href={ev.href}
                      className="flex items-start justify-between gap-2 rounded-lg border border-surface-border bg-surface-canvas/50 px-3 py-2 text-xs transition-colors hover:border-[#08B6A5] hover:bg-white"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink-primary">{ev.label}</p>
                        <p className="text-[11px] text-ink-secondary">
                          {ev.meta} · {formatDate(ev.at)}
                        </p>
                      </div>
                      <StatusBadge value={ev.status} />
                    </Link>
                  ))}
                </div>
              )}
            </Card>

            {/* H. AI Export Copilot Dashboard Card */}
            <Card
              title="AI Export Copilot"
              subtitle="Need help with your export operations?"
              className="border-[#8CE2D6]"
              action={
                <Link
                  href="/ai-assistant"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#08B6A5] hover:text-[#078F85]"
                >
                  Open Copilot
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              <div className="space-y-3">
                {aiSignals.length > 0 && (
                  <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                    {aiSignals.slice(0, 2).map((sig) => (
                      <Link
                        key={sig.text}
                        href={sig.href}
                        className="flex items-start gap-2 text-xs font-medium text-amber-900 hover:underline"
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>{sig.text}</span>
                      </Link>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  <Link
                    href="/ai-assistant"
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#082B4C] px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-[#102B50]"
                  >
                    <Bot className="h-3.5 w-3.5 text-[#5CE8D5]" />
                    Ask Copilot
                  </Link>
                  <Link
                    href="/documents"
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-surface-border bg-white px-2.5 py-2 text-[11px] font-semibold text-ink-primary hover:border-[#08B6A5]"
                  >
                    <FileCheck2 className="h-3.5 w-3.5 text-[#08B6A5]" />
                    Review Docs
                  </Link>
                  <Link
                    href="/intelligence?tab=hs"
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-surface-border bg-white px-2.5 py-2 text-[11px] font-semibold text-ink-primary hover:border-[#08B6A5]"
                  >
                    <Compass className="h-3.5 w-3.5 text-[#08B6A5]" />
                    Explore HS
                  </Link>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={askingAssistant}
                      onClick={() => handleAskCopilot(prompt)}
                      className="rounded-full border border-surface-border bg-surface-canvas px-2.5 py-1 text-left text-[11px] font-medium text-ink-primary transition-colors hover:border-[#08B6A5] hover:bg-[#DDF7F2]/40"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAskCopilot();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={assistantPrompt}
                    onChange={(e) => setAssistantPrompt(e.target.value)}
                    placeholder="Ask about orders, docs, HS codes..."
                    className="flex-1 rounded-lg border border-surface-border px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={askingAssistant || !can(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#08B6A5] px-3 py-2 text-xs font-semibold text-white hover:bg-[#078F85] disabled:opacity-60"
                  >
                    {askingAssistant ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Ask
                  </button>
                </form>

                {assistantError && <p className="text-xs text-rose-600">{assistantError}</p>}

                {assistantReply && (
                  <div className="max-h-36 overflow-y-auto rounded-lg border border-surface-border bg-surface-canvas p-3 text-xs text-ink-primary">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#082B4C]">
                        <Bot className="h-3.5 w-3.5 text-[#08B6A5]" />
                        Advisory Response
                      </span>
                      {assistantMeta?.provider && (
                        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                          {assistantMeta.provider}
                        </span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-ink-secondary">{assistantReply}</p>
                  </div>
                )}
              </div>
            </Card>

            {/* I. Upcoming Tasks */}
            <Card
              title="Upcoming Tasks"
              subtitle="Reminders, scheduled arrivals & pending approvals"
              action={
                <Link href="/automation?tab=notifications" className="text-xs font-semibold text-[#08B6A5] hover:text-[#078F85]">
                  Manage
                </Link>
              }
            >
              {upcomingTasks.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center text-center text-xs text-ink-secondary">
                  <Clock className="mb-2 h-6 w-6 text-slate-300" />
                  No upcoming reminders or scheduled tasks.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {upcomingTasks.map((t) => (
                    <Link
                      key={t.id}
                      href={t.href}
                      className="flex items-start justify-between gap-2 rounded-lg border border-surface-border bg-surface-canvas/50 px-3 py-2 text-xs transition-colors hover:border-[#08B6A5] hover:bg-white"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink-primary">{t.title}</p>
                        <p className="text-[11px] text-ink-secondary">{t.dueText}</p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#082B4C] ring-1 ring-inset ring-surface-border">
                        <BellRing className="h-2.5 w-2.5 text-[#08B6A5]" />
                        {t.type}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
