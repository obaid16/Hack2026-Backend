'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  BarChart3,
  Bot,
  CheckCircle2,
  Clock,
  FileWarning,
  Info,
  Package,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, ErrorAlert, LoadingSpinner } from '@/components/ui/States';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';

const SHIPMENT_STATUS_OPTIONS = [
  '',
  'DRAFT',
  'DOCUMENTATION_PENDING',
  'READY_FOR_REVIEW',
  'BOOKED',
  'IN_TRANSIT',
  'DELIVERED',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];

export function ExportInsightsSection({ products = [], countries = [] }) {
  const toast = useToast();
  const { can } = useAuth();

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [destinationCountry, setDestinationCountry] = useState('');
  const [shipmentStatus, setShipmentStatus] = useState('');
  const [productId, setProductId] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [insights, setInsights] = useState(null);

  const canViewInsights = can(PERMISSIONS.INTELLIGENCE_MARKET_VIEW);

  const fetchInsights = useCallback(async () => {
    if (!canViewInsights) return;
    setLoading(true);
    setError('');
    try {
      const payload = {
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
        ...(destinationCountry.trim() ? { destinationCountry: destinationCountry.trim() } : {}),
        ...(shipmentStatus ? { shipmentStatus } : {}),
        ...(productId ? { productId } : {}),
      };
      const res = await apiClient.post('/intelligence/insights', payload);
      setInsights(res?.data || null);
    } catch (err) {
      setError(err.message || 'Failed to generate export insights');
      toast.error(err.message || 'Failed to generate export insights');
    } finally {
      setLoading(false);
    }
  }, [canViewInsights, startDate, endDate, destinationCountry, shipmentStatus, productId, toast]);

  useEffect(() => {
    fetchInsights();
  }, [fetchInsights]);

  const handleApplyFilters = async (e) => {
    e.preventDefault();
    await fetchInsights();
  };

  const km = insights?.keyMetrics || {};
  const shipMetrics = insights?.shipmentInsights?.metrics || {};
  const costMetrics = insights?.costInsights?.metrics || {};
  const docMetrics = insights?.documentationInsights?.metrics || {};
  const cmpMetrics = insights?.complianceInsights?.metrics || {};
  const prodMetrics = insights?.productInsights?.metrics || {};
  const opsMetrics = insights?.operationalInsights?.metrics || {};

  const hasAnyRecords =
    (km.totalShipments || 0) +
      (km.totalOrders || 0) +
      (km.totalQuotations || 0) +
      (km.totalCostEstimates || 0) +
      (km.totalDocumentAnalyses || 0) +
      (km.totalValidationRuns || 0) +
      (km.totalComplianceAssessments || 0) >
    0;

  return (
    <div className="space-y-6">
      {/* Filters Bar */}
      <Card
        title="AI Export Insights & Business Intelligence"
        subtitle="Real MongoDB company aggregations, statistical anomaly checks, and grounded AI interpretation"
      >
        <form onSubmit={handleApplyFilters} className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="block font-semibold text-slate-700" htmlFor="ins-start">
              Start Date
            </label>
            <input
              id="ins-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700" htmlFor="ins-end">
              End Date
            </label>
            <input
              id="ins-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700" htmlFor="ins-dest">
              Destination Country
            </label>
            <select
              id="ins-dest"
              value={destinationCountry}
              onChange={(e) => setDestinationCountry(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All Destinations</option>
              {(countries.length > 0
                ? countries.map((c) => c.countryName)
                : ['Germany', 'United States', 'United Kingdom', 'Sweden', 'United Arab Emirates']
              ).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700" htmlFor="ins-status">
              Shipment Status
            </label>
            <select
              id="ins-status"
              value={shipmentStatus}
              onChange={(e) => setShipmentStatus(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
            >
              {SHIPMENT_STATUS_OPTIONS.map((st) => (
                <option key={st || 'ALL'} value={st}>
                  {st || 'All Statuses'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700" htmlFor="ins-product">
              Product
            </label>
            <select
              id="ins-product"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All Products</option>
              {products.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.productName}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading || !canViewInsights}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#08B6A5] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#078F85] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Analyzing...' : 'Refresh Analysis'}
            </button>
          </div>
        </form>
      </Card>

      <ErrorAlert message={error} onRetry={fetchInsights} />

      {loading && !insights ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : insights && !hasAnyRecords ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <BarChart3 className="mx-auto h-10 w-10 text-[#08B6A5]" />
          <h3 className="mt-3 text-base font-bold text-[#082B4C]">
            Insufficient Export Data for Selected Filters
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600">
            No matching shipments, orders, quotations, cost estimates, document analyses, or compliance assessments were found. ExportMate AI never fabricates sample statistics—create real transactions or widen your date/status filters to generate live business intelligence.
          </p>
        </div>
      ) : (
        insights && (
          <>
            {/* AI Executive Summary + Data Limitations */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <Bot className="h-5 w-5 text-[#08B6A5]" />
                  <h3 className="text-sm font-bold text-[#082B4C]">
                    AI Executive Interpretation
                  </h3>
                  <span className="rounded bg-[#DDF7F2] px-2 py-0.5 text-[11px] font-semibold text-[#082B4C]">
                    Based strictly on real DB metrics
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                    Confidence: {Math.round((insights.confidence || 0) * 100)}%
                  </span>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-slate-700">
                    {insights.provider}
                    {insights.model ? ` (${insights.model})` : ''}
                  </span>
                  {insights.fallbackUsed && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
                      Deterministic Fallback
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-800">{insights.executiveSummary}</p>

              {(insights.dataLimitations || []).length > 0 && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                  <div>
                    <p className="font-semibold">Data Scope & Limitations</p>
                    <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                      {insights.dataLimitations.map((lim, i) => (
                        <li key={i}>{lim}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>

            {/* Key KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Total Shipments</span>
                  <Package className="h-4 w-4 text-[#08B6A5]" />
                </div>
                <p className="mt-2 text-2xl font-bold text-[#082B4C]">{km.totalShipments ?? 0}</p>
                <p className="mt-1 text-xs text-slate-600">
                  {km.completedShipments ?? 0} completed · {km.pendingShipments ?? 0} pending
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Delayed Shipments</span>
                  <Clock className="h-4 w-4 text-amber-600" />
                </div>
                <p className="mt-2 text-2xl font-bold text-[#082B4C]">{km.delayedShipments ?? 0}</p>
                <p className="mt-1 text-xs text-slate-600">
                  Avg processing:{' '}
                  {km.avgProcessingDays !== null && km.avgProcessingDays !== undefined
                    ? `${km.avgProcessingDays} days`
                    : 'N/A'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Validation Failures</span>
                  <FileWarning className="h-4 w-4 text-rose-600" />
                </div>
                <p className="mt-2 text-2xl font-bold text-[#082B4C]">
                  {km.failedValidationRuns ?? 0} / {km.totalValidationRuns ?? 0}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {km.totalDocumentAnalyses ?? 0} Phase 5 doc analyses
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Pending Approvals</span>
                  <Activity className="h-4 w-4 text-[#08B6A5]" />
                </div>
                <p className="mt-2 text-2xl font-bold text-[#082B4C]">{km.pendingApprovalsTotal ?? 0}</p>
                <p className="mt-1 text-xs text-slate-600">
                  {km.totalComplianceAssessments ?? 0} compliance checks run
                </p>
              </div>
            </div>

            {/* Charts Row */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card
                title="Shipment Status Performance"
                subtitle={insights.shipmentInsights?.aiInterpretation}
              >
                {(shipMetrics.statusDistribution || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No shipment status data for the selected filters.</p>
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={shipMetrics.statusDistribution}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5EDF2" />
                        <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#082B4C" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              <Card
                title="Cost Analysis by Currency & Incoterm"
                subtitle={insights.costInsights?.aiInterpretation}
              >
                {(costMetrics.costDistribution || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No landed cost estimates available yet.</p>
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={costMetrics.costDistribution.map((c) => ({
                          label: `${c.incoterm} (${c.currency})`,
                          avgLandedCost: c.avgLandedCost,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5EDF2" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="avgLandedCost" fill="#08B6A5" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>

            {/* Destination Distribution & Product Performance */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card
                title="Destination-Country Distribution"
                subtitle="Calculated from actual company shipments"
              >
                {(prodMetrics.destinationDistribution || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No destination route records found.</p>
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={prodMetrics.destinationDistribution}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5EDF2" />
                        <XAxis dataKey="destinationCountry" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="shipmentCount" name="Shipments" fill="#082B4C" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="delayedCount" name="Delayed" fill="#E11D48" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              <Card
                title="Top Exported Products"
                subtitle={insights.productInsights?.aiInterpretation}
              >
                {(prodMetrics.topProducts || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No product shipment volume recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                      <thead className="bg-slate-50 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Product</th>
                          <th className="px-3 py-2 font-semibold">HS Code</th>
                          <th className="px-3 py-2 font-semibold">Qty</th>
                          <th className="px-3 py-2 font-semibold">Lanes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {prodMetrics.topProducts.map((p, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2 font-medium text-slate-900">{p.productName}</td>
                            <td className="px-3 py-2 font-mono text-slate-600">{p.hsCode || 'Unassigned'}</td>
                            <td className="px-3 py-2 font-mono">{p.totalQuantity}</td>
                            <td className="px-3 py-2">{p.destinationCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>

            {/* Documentation Trends, Compliance Risk & Operational Bottlenecks */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Card
                title="Document Error Trends"
                subtitle={insights.documentationInsights?.aiInterpretation}
              >
                <div className="space-y-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#082B4C]">Top Missing Fields</p>
                    {(docMetrics.topMissingFields || []).length === 0 ? (
                      <p className="text-slate-500">None detected in analyzed docs.</p>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {docMetrics.topMissingFields.map((m, i) => (
                          <li key={i} className="flex justify-between">
                            <span>{m.field}</span>
                            <span className="font-mono font-bold text-slate-800">{m.count}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="border-t border-slate-100 pt-2">
                    <p className="font-semibold text-[#082B4C]">Repeated Validation Failures</p>
                    {(docMetrics.topValidationFailures || []).length === 0 ? (
                      <p className="text-slate-500">No repeated validation rule failures.</p>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {docMetrics.topValidationFailures.slice(0, 5).map((v, i) => (
                          <li key={i} className="flex justify-between">
                            <span className="truncate">{v.ruleId || v.category}</span>
                            <span className="font-mono font-bold text-rose-700">{v.count}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </Card>

              <Card
                title="Compliance Risk Summary"
                subtitle={insights.complianceInsights?.aiInterpretation}
              >
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                    <span className="font-semibold">Verification-Required Checks</span>
                    <span className="font-mono text-sm font-bold">
                      {cmpMetrics.verificationRequiredCount ?? 0}
                    </span>
                  </div>
                  <div>
                    <p className="font-semibold text-[#082B4C]">Repeated Missing Compliance Inputs</p>
                    {(cmpMetrics.topMissingComplianceInputs || []).length === 0 ? (
                      <p className="text-slate-500">No missing compliance attributes flagged.</p>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {cmpMetrics.topMissingComplianceInputs.map((m, i) => (
                          <li key={i} className="flex justify-between">
                            <span>{m.field}</span>
                            <span className="font-mono font-bold">{m.count}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </Card>

              <Card
                title="Operational Bottlenecks"
                subtitle={insights.operationalInsights?.aiInterpretation}
              >
                <ul className="space-y-2 text-xs">
                  <li className="flex justify-between">
                    <span>Quotations Under Review</span>
                    <span className="font-mono font-bold">{opsMetrics.pendingQuotations ?? 0}</span>
                  </li>
                  <li className="flex justify-between">
                    <span>Documents Under Review</span>
                    <span className="font-mono font-bold">{opsMetrics.pendingDocuments ?? 0}</span>
                  </li>
                  <li className="flex justify-between">
                    <span>Draft Generated Docs</span>
                    <span className="font-mono font-bold">{opsMetrics.draftGeneratedDocuments ?? 0}</span>
                  </li>
                  <li className="flex justify-between">
                    <span>Pending HS Classifications</span>
                    <span className="font-mono font-bold">{opsMetrics.pendingHsReviews ?? 0}</span>
                  </li>
                  <li className="flex justify-between">
                    <span>AI Extraction Reviews</span>
                    <span className="font-mono font-bold">{opsMetrics.pendingProcessingReviews ?? 0}</span>
                  </li>
                  <li className="flex justify-between border-t border-slate-100 pt-2">
                    <span>Open Validation Findings</span>
                    <span className="font-mono font-bold text-rose-700">{opsMetrics.openValidationFindings ?? 0}</span>
                  </li>
                </ul>
              </Card>
            </div>

            {/* Statistical Anomalies & Recommended Actions */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card
                title="Detected Statistical Anomalies"
                subtitle="Deterministic baseline checks (minimum sample threshold enforced)"
              >
                {(insights.anomalies || []).length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <TrendingUp className="h-4 w-4 text-[#08B6A5]" />
                    <span>No statistical anomalies exceeded threshold baselines.</span>
                  </div>
                ) : (
                  <div className="space-y-3 text-xs">
                    {insights.anomalies.map((anom, i) => (
                      <div key={i} className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-bold text-rose-900">
                            <AlertOctagon className="h-3.5 w-3.5" />
                            {anom.type} ({anom.entityRef})
                          </span>
                          <span className="rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                            {anom.severity}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-800">{anom.reason}</p>
                        <p className="mt-1 text-[11px] text-slate-600">
                          Baseline: <span className="font-mono">{anom.baselineValue}</span> vs Observed:{' '}
                          <span className="font-mono font-semibold">{anom.observedValue}</span> (n={anom.sampleSize})
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card title="Recommended Next Actions" subtitle="Prioritized operational improvements">
                {(insights.recommendedActions || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No urgent actions identified.</p>
                ) : (
                  <ul className="space-y-2 text-xs text-slate-700">
                    {insights.recommendedActions.map((act, i) => (
                      <li key={i} className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#08B6A5]" />
                        <span>{act}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </>
        )
      )}
    </div>
  );
}
