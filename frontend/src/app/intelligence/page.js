'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  BarChart3,
  Bot,
  Calculator,
  Compass,
  Globe,
  RefreshCw,
  Send,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { AiResponseRenderer } from '@/components/ai/AiResponseRenderer';
import { ContextualAiButton, ContextualAiModal } from '@/components/ai/ContextualAiPanel';
import { ComplianceCheckerSection } from '@/components/intelligence/ComplianceCheckerSection';
import { ExportInsightsSection } from '@/components/intelligence/ExportInsightsSection';
import { HsCodeAssistantSection } from '@/components/intelligence/HsCodeAssistantSection';
import { AppShell } from '@/components/layout/AppShell';
import { Card, ErrorAlert } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { handleTabListKeyDown, useQueryTab } from '@/hooks/useQueryTab';
import { apiClient } from '@/lib/apiClient';
import { formatCurrency, formatDate } from '@/lib/format';

const TradeRouteMap = dynamic(() => import('@/components/maps/TradeRouteMap'), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-xl bg-slate-100" />,
});

const TABS = [
  { id: 'hs', label: 'HS Code Assistant', icon: Compass, perm: PERMISSIONS.INTELLIGENCE_HS_VIEW },
  { id: 'compliance', label: 'Countries & Compliance', icon: Globe, perm: PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW },
  { id: 'costing', label: 'Export Costing & FX', icon: Calculator, perm: PERMISSIONS.INTELLIGENCE_COST_VIEW },
  { id: 'market', label: 'Market Intelligence', icon: TrendingUp, perm: PERMISSIONS.INTELLIGENCE_MARKET_VIEW },
  { id: 'risk', label: 'Risk Assessments', icon: ShieldAlert, perm: PERMISSIONS.INTELLIGENCE_RISK_VIEW },
  { id: 'insights', label: 'AI Export Insights', icon: BarChart3, perm: PERMISSIONS.INTELLIGENCE_MARKET_VIEW },
  { id: 'assistant', label: 'AI Trade Assistant', icon: Bot, perm: PERMISSIONS.INTELLIGENCE_ASSISTANT_USE },
];

const TAB_RESOURCES = {
  hs: ['products', 'countries', 'hsRecommendations'],
  compliance: ['products', 'shipments', 'documents', 'countries', 'assessments'],
  costing: ['costEstimates', 'fxRates'],
  market: ['marketReports'],
  risk: ['orders', 'shipments', 'riskAssessments'],
  insights: ['products', 'countries'],
  assistant: ['conversations'],
};

const RESOURCE_SPECS = {
  products: {
    perm: PERMISSIONS.PRODUCTS_READ,
    request: () => apiClient.get('/products', { params: { limit: 100 } }),
  },
  orders: {
    perm: PERMISSIONS.ORDERS_READ,
    request: () => apiClient.get('/orders', { params: { limit: 50 } }),
  },
  shipments: {
    perm: PERMISSIONS.SHIPMENTS_READ,
    request: () => apiClient.get('/shipments', { params: { limit: 50 } }),
  },
  documents: {
    perm: PERMISSIONS.DOCUMENTS_VIEW,
    request: () => apiClient.get('/documents', { params: { limit: 50 } }),
  },
  hsRecommendations: {
    perm: PERMISSIONS.INTELLIGENCE_HS_VIEW,
    request: () => apiClient.get('/intelligence/hs-codes/recommendations', { params: { limit: 20 } }),
  },
  countries: {
    perm: PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW,
    request: () => apiClient.get('/intelligence/countries'),
  },
  assessments: {
    perm: PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW,
    request: () => apiClient.get('/intelligence/compliance/assessments', { params: { limit: 20 } }),
  },
  costEstimates: {
    perm: PERMISSIONS.INTELLIGENCE_COST_VIEW,
    request: () => apiClient.get('/intelligence/cost-estimates', { params: { limit: 20 } }),
  },
  fxRates: {
    perm: PERMISSIONS.INTELLIGENCE_COST_VIEW,
    request: () => apiClient.get('/intelligence/exchange-rates', { params: { baseCurrency: 'USD' } }),
  },
  marketReports: {
    perm: PERMISSIONS.INTELLIGENCE_MARKET_VIEW,
    request: () => apiClient.get('/intelligence/market-research', { params: { limit: 15 } }),
  },
  riskAssessments: {
    perm: PERMISSIONS.INTELLIGENCE_RISK_VIEW,
    request: () => apiClient.get('/intelligence/risk-assessments', { params: { limit: 20 } }),
  },
  conversations: {
    perm: PERMISSIONS.INTELLIGENCE_ASSISTANT_USE,
    request: () => apiClient.get('/intelligence/assistant/conversations'),
  },
};

function IntelligenceWorkspace() {
  const searchParams = useSearchParams();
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
  const [tab, setTab] = useQueryTab(visibleTabIds, visibleTabIds[0] || 'hs');
  const [error, setError] = useState('');
  const [loadingTab, setLoadingTab] = useState(false);

  // Shared entity lists
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [documents, setDocuments] = useState([]);

  // Tab 1: HS Code
  const [hsProductId] = useState(searchParams.get('productId') || '');
  const [hsRecommendations, setHsRecommendations] = useState([]);

  // Tab 2: Compliance & Countries
  const [countries, setCountries] = useState([]);
  const [assessments, setAssessments] = useState([]);

  // Tab 3: Costing & FX
  const [costEstimates, setCostEstimates] = useState([]);
  const [fxRates, setFxRates] = useState(null);
  const [costForm, setCostForm] = useState({
    quantity: 500,
    incoterm: 'FOB',
    costCurrency: 'INR',
    sellingCurrency: 'USD',
    sellingPriceTotal: 12000,
    productCost: 500000,
    freightCharges: 45000,
    insuranceCharges: 6000,
  });

  // Tab 4: Market Research
  const [marketReports, setMarketReports] = useState([]);
  const [marketHs, setMarketHs] = useState('610910');
  const [marketOrigin, setMarketOrigin] = useState('India');
  const [marketDest, setMarketDest] = useState('Germany, United States, UAE');

  // Tab 5: Risk
  const [riskAssessments, setRiskAssessments] = useState([]);
  const [riskEntityType, setRiskEntityType] = useState('SHIPMENT');
  const [riskEntityId, setRiskEntityId] = useState('');

  // Tab 6: AI Assistant
  const [question, setQuestion] = useState('');
  const [conversations, setConversations] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [askingAi, setAskingAi] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);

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
    setProducts([]);
    setOrders([]);
    setShipments([]);
    setDocuments([]);
    setHsRecommendations([]);
    setCountries([]);
    setAssessments([]);
    setCostEstimates([]);
    setFxRates(null);
    setMarketReports([]);
    setRiskAssessments([]);
    setConversations([]);
    setActiveConv(null);
    setError('');
  }, [activeCompanyId]);

  const applyResourcePayload = useCallback((key, res) => {
    const data = res?.data;
    switch (key) {
      case 'products':
        setProducts(data?.products || []);
        break;
      case 'orders':
        setOrders(data?.orders || []);
        break;
      case 'shipments':
        setShipments(data?.shipments || []);
        break;
      case 'documents':
        setDocuments(data?.documents || []);
        break;
      case 'hsRecommendations':
        setHsRecommendations(data?.recommendations || []);
        break;
      case 'countries':
        setCountries(data?.countries || data?.items || []);
        break;
      case 'assessments':
        setAssessments(data?.assessments || []);
        break;
      case 'costEstimates':
        setCostEstimates(data?.estimates || data?.costEstimates || []);
        break;
      case 'fxRates':
        setFxRates(data || null);
        break;
      case 'marketReports':
        setMarketReports(data?.reports || data?.items || []);
        break;
      case 'riskAssessments':
        setRiskAssessments(data?.assessments || []);
        break;
      case 'conversations':
        setConversations(data?.conversations || []);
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
        const spec = RESOURCE_SPECS[key];
        if (!spec) return false;
        if (spec.perm && !canRef.current(spec.perm)) return false;
        if (!force && cache.loaded.has(key)) return false;
        return true;
      });

      if (eligibleKeys.length === 0) return;

      setLoadingTab(true);
      setError('');

      try {
        const results = await Promise.allSettled(
          eligibleKeys.map((key) => {
            if (!force && cache.inFlight.has(key)) {
              return cache.inFlight.get(key);
            }
            const reqPromise = RESOURCE_SPECS[key]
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

        const failed = results.find((r) => r.status === 'rejected');
        if (failed && cacheRef.current.companyId === targetCompany) {
          setError(failed.reason?.message || 'Unable to load export intelligence data');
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
      const resourceKeys = TAB_RESOURCES[tabId] || [];
      return loadResources(resourceKeys, opts);
    },
    [loadResources]
  );

  useEffect(() => {
    if (!activeCompanyId || visibleTabs.length === 0) return;
    loadTabData(tab);
  }, [activeCompanyId, tab, visibleTabs.length, loadTabData]);

  const handleCalculateCost = async (e) => {
    e.preventDefault();
    if (!can(PERMISSIONS.INTELLIGENCE_COST_CREATE)) {
      toast.error('You do not have permission to create cost estimates');
      return;
    }
    try {
      await apiClient.post('/intelligence/cost-estimates', {
        quantity: Number(costForm.quantity),
        incoterm: costForm.incoterm,
        costCurrency: costForm.costCurrency.toUpperCase(),
        sellingCurrency: costForm.sellingCurrency.toUpperCase(),
        sellingPriceTotal: Number(costForm.sellingPriceTotal),
        exportCosts: {
          productCost: Number(costForm.productCost),
          freightCharges: Number(costForm.freightCharges),
          insuranceCharges: Number(costForm.insuranceCharges),
        },
      });
      toast.success('Export landed cost estimate saved');
      await loadResources(['costEstimates', 'fxRates'], { force: true });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRunMarketResearch = async (e) => {
    e.preventDefault();
    if (!can(PERMISSIONS.INTELLIGENCE_MARKET_RESEARCH)) {
      toast.error('You do not have permission to run market research');
      return;
    }
    const destList = marketDest
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (destList.length === 0) return;
    try {
      await apiClient.post('/intelligence/market-research', {
        ...(marketHs.trim() ? { hsCode: marketHs.trim() } : {}),
        ...(marketOrigin.trim() ? { originCountry: marketOrigin.trim() } : {}),
        destinationCountries: destList,
      });
      toast.success('Market intelligence report generated');
      await loadResources(['marketReports'], { force: true });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRunRiskAssessment = async (e) => {
    e.preventDefault();
    if (!can(PERMISSIONS.INTELLIGENCE_RISK_CREATE)) {
      toast.error('You do not have permission to create risk assessments');
      return;
    }
    if (!riskEntityId) {
      toast.error('Select a source Order or Shipment');
      return;
    }
    try {
      await apiClient.post('/intelligence/risk-assessments', {
        sourceEntityType: riskEntityType,
        sourceEntityId: riskEntityId,
      });
      toast.success('Risk assessment completed');
      await loadResources(['riskAssessments'], { force: true });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleAskAssistant = async (e) => {
    e.preventDefault();
    if (!can(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE)) {
      toast.error('You do not have permission to query the AI assistant');
      return;
    }
    if (question.trim().length < 2) return;
    setAskingAi(true);
    try {
      const res = await apiClient.post('/intelligence/assistant/query', {
        question: question.trim(),
        ...(activeConv?._id ? { conversationId: activeConv._id } : {}),
      });
      const dataPayload = res?.data || {};
      const assistantMessage = {
        ...dataPayload,
        role: 'assistant',
        content: dataPayload.answer || dataPayload.reply || 'Response received.',
      };
      const updated = dataPayload.conversation || {
        messages: [
          ...(activeConv?.messages || []),
          { role: 'user', content: question.trim() },
          assistantMessage,
        ],
      };
      setActiveConv(updated);
      setQuestion('');
      await loadResources(['conversations'], { force: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAskingAi(false);
    }
  };

  const riskEntities = riskEntityType === 'ORDER' ? orders : shipments;

  return (
    <AppShell
      title="Export Intelligence & Compliance Copilot"
      subtitle="HS classification guidance, destination compliance, landed costing, risk scoring, and trade assistant"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingTab}
            onClick={() => loadTabData(tab, { force: true })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingTab ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh Tab
          </button>
          {can(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE) && (
            <ContextualAiButton
              label="Explain HS & Costing"
              onClick={() => setAiModalOpen(true)}
            />
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <ErrorAlert message={error} onRetry={() => loadTabData(tab, { force: true })} />

        {loadingTab && (
          <div role="status" aria-live="polite" className="text-xs font-medium text-ink-secondary">
            Loading intelligence data...
          </div>
        )}

        {visibleTabs.length === 0 ? (
          <Card title="Export Intelligence Restricted">
            <p className="text-xs text-slate-600">
              Your current role does not have permission to view any Export Intelligence modules.
            </p>
          </Card>
        ) : (
          <>
        {/* Sub-navigation */}
        <div
          role="tablist"
          aria-label="Export intelligence sections"
          className="flex gap-1.5 overflow-x-auto border-b border-surface-border pb-3 sm:flex-wrap sm:gap-2"
        >
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                id={`intel-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                aria-controls={`intel-tabpanel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => handleTabListKeyDown(e, visibleTabIds, tab, setTab, 'intel-tab')}
                className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? 'bg-[#082B4C] text-white shadow-sm'
                    : 'border border-surface-border bg-white text-ink-secondary hover:bg-surface-canvas hover:text-ink-primary'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`intel-tabpanel-${tab}`}
          aria-labelledby={`intel-tab-${tab}`}
        >

        {/* 1. HS CODE ASSISTANT */}
        {tab === 'hs' && (
          <HsCodeAssistantSection
            products={products}
            countries={countries}
            hsRecommendations={hsRecommendations}
            initialProductId={hsProductId}
            onRefresh={() => loadResources(['hsRecommendations'], { force: true })}
          />
        )}

        {/* 2. COMPLIANCE & COUNTRIES */}
        {tab === 'compliance' && (
          <ComplianceCheckerSection
            products={products}
            shipments={shipments}
            documents={documents}
            countries={countries}
            assessments={assessments}
            onRefresh={() => loadResources(['assessments'], { force: true })}
            TradeRouteMapComponent={TradeRouteMap}
          />
        )}

        {/* AI EXPORT INSIGHTS (PHASE 8) */}
        {tab === 'insights' && (
          <ExportInsightsSection
            products={products}
            countries={countries}
          />
        )}

        {/* 3. COSTING & FX */}
        {tab === 'costing' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Export Costing & Margin Calculator">
              <form onSubmit={handleCalculateCost} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cost-qty" className="block font-semibold text-slate-700">Quantity *</label>
                    <input
                      id="cost-qty"
                      type="number"
                      min="1"
                      value={costForm.quantity}
                      onChange={(e) => setCostForm({ ...costForm, quantity: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="cost-incoterm" className="block font-semibold text-slate-700">Incoterm *</label>
                    <select
                      id="cost-incoterm"
                      value={costForm.incoterm}
                      onChange={(e) => setCostForm({ ...costForm, incoterm: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'].map(
                        (inc) => (
                          <option key={inc} value={inc}>
                            {inc}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="cost-curr" className="block font-semibold text-slate-700">Cost Currency *</label>
                    <input
                      id="cost-curr"
                      type="text"
                      maxLength={3}
                      value={costForm.costCurrency}
                      onChange={(e) => setCostForm({ ...costForm, costCurrency: e.target.value.toUpperCase() })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label htmlFor="cost-sell-curr" className="block font-semibold text-slate-700">Selling Currency *</label>
                    <input
                      id="cost-sell-curr"
                      type="text"
                      maxLength={3}
                      value={costForm.sellingCurrency}
                      onChange={(e) => setCostForm({ ...costForm, sellingCurrency: e.target.value.toUpperCase() })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label htmlFor="cost-sell-total" className="block font-semibold text-slate-700">Selling Price Total</label>
                    <input
                      id="cost-sell-total"
                      type="number"
                      min="0"
                      value={costForm.sellingPriceTotal}
                      onChange={(e) => setCostForm({ ...costForm, sellingPriceTotal: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="cost-prod-cost" className="block font-semibold text-slate-700">Product Cost</label>
                    <input
                      id="cost-prod-cost"
                      type="number"
                      min="0"
                      value={costForm.productCost}
                      onChange={(e) => setCostForm({ ...costForm, productCost: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="cost-freight" className="block font-semibold text-slate-700">Freight Charges</label>
                    <input
                      id="cost-freight"
                      type="number"
                      min="0"
                      value={costForm.freightCharges}
                      onChange={(e) => setCostForm({ ...costForm, freightCharges: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="cost-insurance" className="block font-semibold text-slate-700">Insurance Charges</label>
                    <input
                      id="cost-insurance"
                      type="number"
                      min="0"
                      value={costForm.insuranceCharges}
                      onChange={(e) => setCostForm({ ...costForm, insuranceCharges: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                {can(PERMISSIONS.INTELLIGENCE_COST_CREATE) && (
                  <button
                    type="submit"
                    className="rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700"
                  >
                    Calculate Landed Cost &amp; Margin
                  </button>
                )}
              </form>
            </Card>

            <Card title="Recent Cost Estimates & FX Reference">
              {fxRates && (
                <div className="mb-3 rounded-lg bg-slate-50 p-3 text-xs">
                  <strong>Base FX ({fxRates.baseCurrency || 'USD'}):</strong>{' '}
                  {Object.entries(fxRates.rates || {})
                    .slice(0, 5)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ') || 'Manual rate supported'}
                </div>
              )}
              <div className="space-y-2 text-xs">
                {costEstimates.map((c) => (
                  <div key={c._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {c.incoterm} · Qty {c.quantity}
                      </p>
                      <p className="text-slate-500">
                        Total Cost: {formatCurrency(c.totalLandedCost ?? c.totalExportCost, c.costCurrency)}
                      </p>
                    </div>
                    <span className="font-semibold text-emerald-700">
                      {c.marginPercentage !== undefined ? `${c.marginPercentage}% margin` : 'Calculated'}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* 4. MARKET RESEARCH */}
        {tab === 'market' && (
          <Card title="International Market Intelligence">
            {can(PERMISSIONS.INTELLIGENCE_MARKET_RESEARCH) && (
              <form onSubmit={handleRunMarketResearch} className="mb-4 flex flex-wrap gap-2">
                <input
                  type="text"
                  aria-label="Market research HS code"
                  value={marketHs}
                  onChange={(e) => setMarketHs(e.target.value)}
                  placeholder="HS Code"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs sm:w-32"
                />
                <input
                  type="text"
                  aria-label="Market research origin country"
                  value={marketOrigin}
                  onChange={(e) => setMarketOrigin(e.target.value)}
                  placeholder="Origin country"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs sm:w-36"
                />
                <input
                  type="text"
                  aria-label="Market research destination countries"
                  value={marketDest}
                  onChange={(e) => setMarketDest(e.target.value)}
                  placeholder="Comma-separated destination countries"
                  className="min-w-0 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs sm:flex-1"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Analyze Markets
                </button>
              </form>
            )}
            <div className="space-y-3 text-xs">
              {marketReports.map((r) => (
                <div key={r._id} className="rounded-xl border border-slate-200 p-4">
                  <p className="font-semibold text-slate-900">
                    HS {r.hsCode || 'General'} — {(r.destinationCountries || []).join(', ')}
                  </p>
                  <p className="mt-1 text-slate-600">{r.summary || r.executiveSummary || 'Market intelligence snapshot generated.'}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* 5. RISK ASSESSMENTS */}
        {tab === 'risk' && (
          <Card title="Export Risk Assessments">
            {can(PERMISSIONS.INTELLIGENCE_RISK_CREATE) && (
              <form onSubmit={handleRunRiskAssessment} className="mb-4 flex flex-wrap gap-2">
                <select
                  aria-label="Risk source entity type"
                  value={riskEntityType}
                  onChange={(e) => {
                    setRiskEntityType(e.target.value);
                    setRiskEntityId('');
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:w-auto"
                >
                  <option value="SHIPMENT">SHIPMENT</option>
                  <option value="ORDER">ORDER</option>
                </select>
                <select
                  aria-label="Select risk source record"
                  required
                  aria-required="true"
                  value={riskEntityId}
                  onChange={(e) => setRiskEntityId(e.target.value)}
                  className="min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:flex-1"
                >
                  <option value="">Select {riskEntityType}...</option>
                  {riskEntities.map((item) => (
                    <option key={item._id} value={item._id}>
                      {item.shipmentNumber || item.orderNumber || item._id}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Run Risk Audit
                </button>
              </form>
            )}
            <div className="space-y-2 text-xs">
              {riskAssessments.map((ra) => (
                <div key={ra._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {ra.sourceEntityType} ({String(ra.sourceEntityId).slice(-6)})
                    </p>
                    <p className="text-slate-500">Score: {ra.overallRiskScore ?? '—'} · {formatDate(ra.createdAt, true)}</p>
                  </div>
                  <StatusBadge value={ra.overallRiskLevel || ra.status} />
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* 6. AI ASSISTANT */}
        {tab === 'assistant' && (
          <Card
            title="AI Export Intelligence Copilot"
            subtitle="Grounded Q&A using company shipments, products, compliance, and trade context"
          >
            <div className="mb-4 max-h-80 space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              {(activeConv?.messages || conversations[0]?.messages || []).length === 0 ? (
                <p className="text-center text-slate-500">
                  Ask a question about Incoterms, export documentation requirements, or shipment compliance.
                </p>
              ) : (
                (activeConv?.messages || conversations[0]?.messages || []).map((msg, i) => (
                  <div
                    key={i}
                    className={`break-words rounded-lg p-3 ${
                      msg.role === 'user'
                        ? 'ml-4 bg-brand-600 text-white sm:ml-12'
                        : 'mr-4 border border-slate-200 bg-white text-slate-800 sm:mr-12'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <AiResponseRenderer
                        response={msg}
                        title="AI Export Intelligence Copilot"
                        compact
                      />
                    )}
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleAskAssistant} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                aria-label="Ask ExportMate Intelligence Assistant"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask ExportMate Intelligence Assistant..."
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                disabled={askingAi}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {askingAi ? 'Thinking...' : 'Ask'}
              </button>
            </form>
          </Card>
        )}
        </div>
          </>
        )}
      </div>

      <ContextualAiModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        title="Export Intelligence AI Explanation"
        contextLabel="HS Codes, Costing & Market Research"
        suggestedQuestions={[
          'Explain HS code candidates and pending product verifications.',
          'Explain our latest export costing calculation and FX assumptions.',
          'Summarize sourced market research and destination compliance rules.',
        ]}
      />
    </AppShell>
  );
}

export default function IntelligencePage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading intelligence workspace...</div>}>
      <IntelligenceWorkspace />
    </Suspense>
  );
}
