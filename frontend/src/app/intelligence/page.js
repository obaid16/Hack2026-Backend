'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Bot,
  Calculator,
  CheckCircle2,
  Compass,
  Globe,
  Search,
  Send,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { ContextualAiButton, ContextualAiModal } from '@/components/ai/ContextualAiPanel';
import { AppShell } from '@/components/layout/AppShell';
import { Card, ErrorAlert, LoadingSpinner } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatCurrency, formatDate } from '@/lib/format';

const TradeRouteMap = dynamic(() => import('@/components/maps/TradeRouteMap'), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-xl bg-slate-100" />,
});

const TABS = [
  { id: 'hs', label: 'HS Code Assistant', icon: Compass },
  { id: 'compliance', label: 'Countries & Compliance', icon: Globe },
  { id: 'costing', label: 'Export Costing & FX', icon: Calculator },
  { id: 'market', label: 'Market Intelligence', icon: TrendingUp },
  { id: 'risk', label: 'Risk Assessments', icon: ShieldAlert },
  { id: 'assistant', label: 'AI Trade Assistant', icon: Bot },
];

function IntelligenceWorkspace() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const { activeCompanyId, can } = useAuth();

  const [tab, setTab] = useState(searchParams.get('tab') || 'hs');
  const [error, setError] = useState('');

  // Shared entity lists
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [shipments, setShipments] = useState([]);

  // Tab 1: HS Code
  const [hsProductId, setHsProductId] = useState(searchParams.get('productId') || '');
  const [hsDestCountry, setHsDestCountry] = useState('Germany');
  const [hsRecommendations, setHsRecommendations] = useState([]);
  const [hsRefQuery, setHsRefQuery] = useState('');
  const [hsRefs, setHsRefs] = useState([]);
  const [hsLoading, setHsLoading] = useState(false);

  // Tab 2: Compliance & Countries
  const [countries, setCountries] = useState([]);
  const [selectedCountry, setSelectedCountry] = useState('Germany');
  const [complianceReqs, setComplianceReqs] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [compLoading, setCompLoading] = useState(false);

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

  const loadWorkspace = useCallback(async () => {
    if (!activeCompanyId) return;
    setError('');
    try {
      const results = await Promise.allSettled([
        apiClient.get('/products', { params: { limit: 100 } }),
        apiClient.get('/orders', { params: { limit: 50 } }),
        apiClient.get('/shipments', { params: { limit: 50 } }),
        apiClient.get('/intelligence/hs-codes/recommendations', { params: { limit: 20 } }),
        apiClient.get('/intelligence/countries'),
        apiClient.get('/intelligence/compliance/assessments', { params: { limit: 20 } }),
        apiClient.get('/intelligence/cost-estimates', { params: { limit: 20 } }),
        apiClient.get('/intelligence/exchange-rates', { params: { baseCurrency: 'USD' } }),
        apiClient.get('/intelligence/market-research', { params: { limit: 15 } }),
        apiClient.get('/intelligence/risk-assessments', { params: { limit: 20 } }),
        apiClient.get('/intelligence/assistant/conversations'),
      ]);

      if (results[0].status === 'fulfilled') setProducts(results[0].value?.data?.products || []);
      if (results[1].status === 'fulfilled') setOrders(results[1].value?.data?.orders || []);
      if (results[2].status === 'fulfilled') setShipments(results[2].value?.data?.shipments || []);
      if (results[3].status === 'fulfilled')
        setHsRecommendations(results[3].value?.data?.recommendations || []);
      if (results[4].status === 'fulfilled')
        setCountries(results[4].value?.data?.countries || results[4].value?.data?.items || []);
      if (results[5].status === 'fulfilled')
        setAssessments(results[5].value?.data?.assessments || []);
      if (results[6].status === 'fulfilled')
        setCostEstimates(results[6].value?.data?.estimates || results[6].value?.data?.costEstimates || []);
      if (results[7].status === 'fulfilled') setFxRates(results[7].value?.data || null);
      if (results[8].status === 'fulfilled')
        setMarketReports(results[8].value?.data?.reports || results[8].value?.data?.items || []);
      if (results[9].status === 'fulfilled')
        setRiskAssessments(results[9].value?.data?.assessments || []);
      if (results[10].status === 'fulfilled')
        setConversations(results[10].value?.data?.conversations || []);
    } catch (err) {
      setError(err.message);
    }
  }, [activeCompanyId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleRecommendHs = async (e) => {
    e.preventDefault();
    if (!hsProductId) {
      toast.error('Select a product first');
      return;
    }
    setHsLoading(true);
    try {
      await apiClient.post('/intelligence/hs-codes/recommend', {
        productId: hsProductId,
        ...(hsDestCountry.trim() ? { destinationCountry: hsDestCountry.trim() } : {}),
      });
      toast.success('HS code recommendation generated for human review');
      await loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setHsLoading(false);
    }
  };

  const handleReviewHs = async (recId, code, decision) => {
    try {
      await apiClient.post(`/intelligence/hs-codes/recommendations/${recId}/review`, {
        decision,
        ...(code ? { selectedHsCode: code, applyToProduct: decision === 'APPROVED' } : {}),
        comment: `Reviewed in UI (${decision})`,
      });
      toast.success(`HS recommendation ${decision.toLowerCase()}`);
      await loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSearchHsRef = async (e) => {
    e.preventDefault();
    if (!hsRefQuery.trim()) return;
    try {
      const res = await apiClient.get('/intelligence/hs-codes/reference/search', {
        params: { q: hsRefQuery.trim() },
      });
      setHsRefs(res?.data?.results || res?.data?.references || []);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleFetchCompliance = async () => {
    setCompLoading(true);
    try {
      const res = await apiClient.get('/intelligence/compliance/requirements', {
        params: { country: selectedCountry },
      });
      setComplianceReqs(res?.data?.requirements || res?.data?.items || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCompLoading(false);
    }
  };

  const handleAssessCompliance = async () => {
    setCompLoading(true);
    try {
      await apiClient.post('/intelligence/compliance/assess', {
        originCountry: 'India',
        destinationCountry: selectedCountry,
        ...(hsProductId ? { productId: hsProductId } : {}),
      });
      toast.success(`Compliance assessment completed for ${selectedCountry}`);
      await loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCompLoading(false);
    }
  };

  const handleCalculateCost = async (e) => {
    e.preventDefault();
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
      await loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRunMarketResearch = async (e) => {
    e.preventDefault();
    const destList = marketDest
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (destList.length === 0) return;
    try {
      await apiClient.post('/intelligence/market-research', {
        hsCode: marketHs.trim(),
        originCountry: 'India',
        destinationCountries: destList,
      });
      toast.success('Market intelligence report generated');
      await loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRunRiskAssessment = async (e) => {
    e.preventDefault();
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
      await loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleAskAssistant = async (e) => {
    e.preventDefault();
    if (question.trim().length < 2) return;
    setAskingAi(true);
    try {
      const res = await apiClient.post('/intelligence/assistant/query', {
        question: question.trim(),
        ...(activeConv?._id ? { conversationId: activeConv._id } : {}),
      });
      const updated = res?.data?.conversation || {
        messages: [
          ...(activeConv?.messages || []),
          { role: 'user', content: question.trim() },
          { role: 'assistant', content: res?.data?.answer || res?.data?.reply || 'Response received.' },
        ],
      };
      setActiveConv(updated);
      setQuestion('');
      await loadWorkspace();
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
        <ContextualAiButton
          label="Explain HS & Costing"
          onClick={() => setAiModalOpen(true)}
        />
      }
    >
      <div className="space-y-6">
        <ErrorAlert message={error} onRetry={loadWorkspace} />

        {/* Sub-navigation */}
        <div className="flex flex-wrap gap-2 border-b border-surface-border pb-3">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? 'bg-[#082B4C] text-white shadow-sm'
                    : 'border border-surface-border bg-white text-ink-secondary hover:bg-surface-canvas hover:text-ink-primary'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* 1. HS CODE ASSISTANT */}
        {tab === 'hs' && (
          <div className="space-y-6">
            <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
              <p>
                HS code suggestions are classification assistance only and never represent an official customs ruling. Human review is required before applying a code to a product record.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card title="Generate HS Recommendation" subtitle="Analyze catalog product details">
                <form onSubmit={handleRecommendHs} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Product *</label>
                    <select
                      required
                      value={hsProductId}
                      onChange={(e) => setHsProductId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Select Product...</option>
                      {products.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.productName} ({p.SKU || 'No SKU'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Destination Country</label>
                    <input
                      type="text"
                      value={hsDestCountry}
                      onChange={(e) => setHsDestCountry(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={hsLoading || !can(PERMISSIONS.INTELLIGENCE_HS_RECOMMEND)}
                    className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                  >
                    {hsLoading ? 'Analyzing...' : 'Recommend HS Codes'}
                  </button>
                </form>
              </Card>

              <Card title="Official HS Reference Lookup" subtitle="Search tariff reference seed table">
                <form onSubmit={handleSearchHsRef} className="flex gap-2">
                  <input
                    type="text"
                    value={hsRefQuery}
                    onChange={(e) => setHsRefQuery(e.target.value)}
                    placeholder="e.g. cotton, steel, 6109..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#082B4C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#102B50]"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Search
                  </button>
                </form>
                <div className="mt-4 max-h-48 space-y-2 overflow-y-auto text-xs">
                  {hsRefs.map((ref, idx) => (
                    <div key={ref._id || idx} className="rounded-lg border border-slate-200 p-2.5">
                      <span className="font-mono font-bold text-brand-700">{ref.hsCode || ref.code}</span>{' '}
                      <span className="text-slate-700">— {ref.description}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <Card title="HS Classification Review Queue">
              {hsRecommendations.length === 0 ? (
                <p className="text-xs text-slate-500">No HS recommendations generated yet.</p>
              ) : (
                <div className="space-y-3">
                  {hsRecommendations.map((rec) => {
                    const topCandidate = rec.candidates?.[0]?.hsCode || rec.recommendedHsCode;
                    return (
                      <div key={rec._id} className="rounded-xl border border-slate-200 p-4 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">
                              Product: {rec.productId?.productName || rec.productSnapshot?.productName || rec.productId}
                            </p>
                            <p className="text-slate-500">
                              Destination: {rec.destinationCountry || 'Global'} · {formatDate(rec.createdAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge value={rec.status} />
                            {can(PERMISSIONS.INTELLIGENCE_HS_REVIEW) &&
                              rec.status === 'PENDING_REVIEW' &&
                              topCandidate && (
                                <button
                                  type="button"
                                  onClick={() => handleReviewHs(rec._id, topCandidate, 'APPROVED')}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Approve ({topCandidate})
                                </button>
                              )}
                          </div>
                        </div>
                        {(rec.candidates || []).length > 0 && (
                          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {rec.candidates.slice(0, 4).map((c, i) => (
                              <div key={i} className="rounded-lg bg-slate-50 p-2.5">
                                <span className="font-mono font-bold text-slate-900">{c.hsCode}</span> ·{' '}
                                <span>{c.description}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* 2. COMPLIANCE & COUNTRIES */}
        {tab === 'compliance' && (
          <div className="space-y-6">
            <Card title="Destination Country Trade & Compliance Map">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={selectedCountry}
                      onChange={(e) => setSelectedCountry(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {countries.length > 0 ? (
                        countries.map((c) => (
                          <option key={c.countryCode || c.countryName} value={c.countryName || c.countryCode}>
                            {c.countryName} ({c.countryCode})
                          </option>
                        ))
                      ) : (
                        ['Germany', 'United States', 'United Arab Emirates', 'United Kingdom'].map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={handleFetchCompliance}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
                    >
                      Lookup Rules
                    </button>
                    <button
                      type="button"
                      onClick={handleAssessCompliance}
                      disabled={!can(PERMISSIONS.INTELLIGENCE_COMPLIANCE_ASSESS)}
                      className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-700"
                    >
                      Run Assessment
                    </button>
                  </div>

                  {compLoading ? (
                    <LoadingSpinner />
                  ) : (
                    <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                      {complianceReqs.length === 0 ? (
                        <p className="text-slate-500">Click &ldquo;Lookup Rules&rdquo; or &ldquo;Run Assessment&rdquo; for destination checks.</p>
                      ) : (
                        complianceReqs.map((req, idx) => (
                          <div key={req._id || idx} className="rounded-lg border border-slate-200 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">{req.title || req.requirementTitle}</span>
                              <StatusBadge value={req.status || req.verificationStatus || 'POTENTIALLY_APPLICABLE'} />
                            </div>
                            <p className="mt-1 text-slate-600">{req.description}</p>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <TradeRouteMap
                  markers={[
                    { country: 'India', label: 'Origin: India', detail: 'Export Hub' },
                    { country: selectedCountry, label: `Destination: ${selectedCountry}`, detail: 'Target Market' },
                  ]}
                  routes={[{ from: 'India', to: selectedCountry }]}
                />
              </div>
            </Card>

            <Card title="Compliance Assessment History">
              {assessments.length === 0 ? (
                <p className="text-xs text-slate-500">No compliance assessments recorded.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {assessments.map((a) => (
                    <div key={a._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-2.5">
                      <span>
                        <strong>{a.originCountry || 'Origin'}</strong> →{' '}
                        <strong>{a.destinationCountry}</strong> ({a.requirements?.length || 0} checks)
                      </span>
                      <StatusBadge value={a.status || 'COMPLETED'} />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* 3. COSTING & FX */}
        {tab === 'costing' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Export Costing & Margin Calculator">
              <form onSubmit={handleCalculateCost} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700">Quantity *</label>
                    <input
                      type="number"
                      min="1"
                      value={costForm.quantity}
                      onChange={(e) => setCostForm({ ...costForm, quantity: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Incoterm *</label>
                    <select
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
                    <label className="block font-semibold text-slate-700">Cost Currency</label>
                    <input
                      type="text"
                      maxLength={3}
                      value={costForm.costCurrency}
                      onChange={(e) => setCostForm({ ...costForm, costCurrency: e.target.value.toUpperCase() })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Selling Price Total</label>
                    <input
                      type="number"
                      min="0"
                      value={costForm.sellingPriceTotal}
                      onChange={(e) => setCostForm({ ...costForm, sellingPriceTotal: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Product Cost</label>
                    <input
                      type="number"
                      min="0"
                      value={costForm.productCost}
                      onChange={(e) => setCostForm({ ...costForm, productCost: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Freight Charges</label>
                    <input
                      type="number"
                      min="0"
                      value={costForm.freightCharges}
                      onChange={(e) => setCostForm({ ...costForm, freightCharges: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700"
                >
                  Calculate Landed Cost & Margin
                </button>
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
            <form onSubmit={handleRunMarketResearch} className="mb-4 flex flex-wrap gap-2">
              <input
                type="text"
                value={marketHs}
                onChange={(e) => setMarketHs(e.target.value)}
                placeholder="HS Code"
                className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={marketDest}
                onChange={(e) => setMarketDest(e.target.value)}
                placeholder="Comma-separated destination countries"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Analyze Markets
              </button>
            </form>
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
            <form onSubmit={handleRunRiskAssessment} className="mb-4 flex flex-wrap gap-2">
              <select
                value={riskEntityType}
                onChange={(e) => {
                  setRiskEntityType(e.target.value);
                  setRiskEntityId('');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="SHIPMENT">SHIPMENT</option>
                <option value="ORDER">ORDER</option>
              </select>
              <select
                required
                value={riskEntityId}
                onChange={(e) => setRiskEntityId(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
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
                    className={`rounded-lg p-3 ${
                      msg.role === 'user'
                        ? 'ml-12 bg-brand-600 text-white'
                        : 'mr-12 border border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleAskAssistant} className="flex gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask ExportMate Intelligence Assistant..."
                className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                disabled={askingAi}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {askingAi ? 'Thinking...' : 'Ask'}
              </button>
            </form>
          </Card>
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
