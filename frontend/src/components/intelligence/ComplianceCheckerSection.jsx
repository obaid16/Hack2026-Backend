'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileWarning,
  Globe,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Card, LoadingSpinner } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

const SEVERITY_BADGE = {
  CRITICAL: 'bg-rose-100 text-rose-800 border-rose-200',
  HIGH: 'bg-amber-100 text-amber-800 border-amber-200',
  MEDIUM: 'bg-sky-100 text-sky-800 border-sky-200',
  LOW: 'bg-slate-100 text-slate-700 border-slate-200',
};

const CATEGORY_FILTERS = [
  { id: 'ALL', label: 'All Findings' },
  { id: 'VERIFIED', label: 'Verified Only' },
  { id: 'DOCUMENT_COMPLIANCE', label: 'Documents' },
  { id: 'PRODUCT_COMPLIANCE', label: 'Product' },
  { id: 'DESTINATION_COMPLIANCE', label: 'Destination' },
  { id: 'SHIPMENT_COMPLIANCE', label: 'Shipment' },
  { id: 'EXPORT_RISK', label: 'Risk Indicators' },
];

const DEFAULT_COUNTRIES = ['Germany', 'United States', 'United Kingdom', 'Sweden', 'United Arab Emirates'];

export function ComplianceCheckerSection({
  products = [],
  shipments = [],
  documents = [],
  countries = [],
  assessments = [],
  onRefresh,
  TradeRouteMapComponent = null,
}) {
  const toast = useToast();
  const { can } = useAuth();

  const [originCountry, setOriginCountry] = useState('India');
  const [destinationCountry, setDestinationCountry] = useState('Germany');
  const [customDestination, setCustomDestination] = useState('');
  const [productId, setProductId] = useState('');
  const [hsCode, setHsCode] = useState('');
  const [shipmentId, setShipmentId] = useState('');
  const [incoterm, setIncoterm] = useState('FOB');
  const [shipmentValue, setShipmentValue] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [quantity, setQuantity] = useState('');
  const [selectedDocIds, setSelectedDocIds] = useState([]);

  const [runningCheck, setRunningCheck] = useState(false);
  const [loadingRules, setLoadingRules] = useState(false);
  const [countryReqs, setCountryReqs] = useState([]);
  const [activeAssessment, setActiveAssessment] = useState(null);
  const [findingFilter, setFindingFilter] = useState('ALL');
  const [lastPayload, setLastPayload] = useState(null);

  const countryList =
    countries.length > 0 ? countries.map((c) => c.countryName).filter(Boolean) : DEFAULT_COUNTRIES;
  const effectiveDestination =
    destinationCountry === '__CUSTOM__' ? customDestination.trim() : destinationCountry;

  const handleShipmentChange = (id) => {
    setShipmentId(id);
    const ship = shipments.find((s) => String(s._id) === String(id));
    if (ship) {
      if (ship.originCountry) setOriginCountry(ship.originCountry);
      if (ship.destinationCountry) {
        if (countryList.includes(ship.destinationCountry)) {
          setDestinationCountry(ship.destinationCountry);
        } else {
          setDestinationCountry('__CUSTOM__');
          setCustomDestination(ship.destinationCountry);
        }
      }
      if (ship.incoterm) setIncoterm(ship.incoterm);
      if (ship.currency) setCurrency(ship.currency);
    }
  };

  const toggleDocSelection = (docId) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleLookupCountryRules = async () => {
    if (!effectiveDestination) {
      toast.error('Select a destination country');
      return;
    }
    setLoadingRules(true);
    try {
      const res = await apiClient.get('/intelligence/compliance/requirements', {
        params: { country: effectiveDestination },
      });
      setCountryReqs(res?.data?.requirements || res?.data?.items || []);
    } catch (err) {
      setCountryReqs([]);
      toast.error(err.message || 'No country rules found in registry');
    } finally {
      setLoadingRules(false);
    }
  };

  const executeComplianceCheck = async (overridePayload = null) => {
    setRunningCheck(true);
    try {
      const body = overridePayload || {
        ...(productId ? { productId } : {}),
        ...(shipmentId ? { shipmentId } : {}),
        ...(hsCode.trim() ? { hsCode: hsCode.trim() } : {}),
        ...(originCountry.trim() ? { originCountry: originCountry.trim() } : {}),
        ...(effectiveDestination ? { destinationCountry: effectiveDestination } : {}),
        ...(incoterm ? { incoterm } : {}),
        ...(shipmentValue !== '' ? { shipmentValue: Number(shipmentValue) } : {}),
        ...(currency.trim() ? { currency: currency.trim().toUpperCase() } : {}),
        ...(quantity !== '' ? { quantity: Number(quantity) } : {}),
        ...(selectedDocIds.length > 0 ? { documentIds: selectedDocIds } : {}),
      };
      setLastPayload(body);

      const res = await apiClient.post('/intelligence/compliance/check', body);
      setActiveAssessment(res?.data || null);
      setFindingFilter('ALL');
      toast.success('Export compliance check completed');
      if (onRefresh) await onRefresh();
    } catch (err) {
      toast.error(err.message || 'Compliance check failed');
    } finally {
      setRunningCheck(false);
    }
  };

  const handleSubmitCheck = async (e) => {
    e.preventDefault();
    await executeComplianceCheck(null);
  };

  const handleRerun = async () => {
    if (!lastPayload && !activeAssessment) return;
    await executeComplianceCheck(lastPayload);
  };

  const viewHistoryAssessment = (a) => {
    setActiveAssessment({
      assessmentId: String(a._id),
      assessmentNumber: a.assessmentNumber,
      overallStatus: a.overallStatus || (a.status === 'REQUIRES_REVIEW' ? 'VERIFICATION_REQUIRED' : a.status),
      executiveSummary:
        a.executiveSummary ||
        `Compliance assessment ${a.assessmentNumber} for ${a.originCountry || 'Origin'} -> ${a.destinationCountry || 'Destination'}.`,
      complianceScore: a.complianceScore ?? null,
      complianceScoreMethodology: a.complianceScoreMethodology || '',
      verifiedFindings: a.verifiedFindings || [],
      documentFindings: a.documentFindings || [],
      productFindings: a.productFindings || [],
      destinationFindings: a.destinationFindings || (a.requirements || []).map((r) => ({
        category: 'DESTINATION_COMPLIANCE',
        severity: r.applicabilityStatus === 'REQUIRES_REVIEW' ? 'HIGH' : 'MEDIUM',
        description: `${r.title}: ${r.description}`,
        evidence: r.applicabilityStatus,
        source: r.officialSourceUrl
          ? { sourceName: r.responsibleAuthority, sourceUrl: r.officialSourceUrl, lastVerifiedDate: r.lastVerifiedDate }
          : null,
        affectedTarget: r.applicableCountry || a.destinationCountry,
        recommendedAction: r.recommendedAction,
        verificationStatus: r.verificationStatus || 'VERIFIED_REGULATORY_REQUIREMENT',
      })),
      shipmentFindings: a.shipmentFindings || [],
      riskIndicators: a.riskIndicators || [],
      missingInformation: a.missingInformation || [],
      recommendedActions: a.recommendedActions || [],
      verificationRequired:
        a.verificationRequired?.length > 0
          ? a.verificationRequired
          : (a.warnings || []).map((w) => ({ area: 'COMPLIANCE', status: 'VERIFICATION_REQUIRED', reason: w })),
      officialSources: a.officialSources || [],
      sourceLastVerifiedAt: a.sourceLastVerifiedAt || null,
      legalDisclaimer: a.legalDisclaimer,
      provider: a.provider || 'country_compliance_provider',
      model: a.model || null,
      fallbackUsed: Boolean(a.fallbackUsed),
      createdAt: a.createdAt,
    });
    setFindingFilter('ALL');
  };

  const getFilteredFindings = () => {
    if (!activeAssessment) return [];
    const all = [
      ...(activeAssessment.documentFindings || []),
      ...(activeAssessment.productFindings || []),
      ...(activeAssessment.destinationFindings || []),
      ...(activeAssessment.shipmentFindings || []),
      ...(activeAssessment.riskIndicators || []),
    ];
    if (findingFilter === 'ALL') return all;
    if (findingFilter === 'VERIFIED') return activeAssessment.verifiedFindings || [];
    return all.filter((f) => f.category === findingFilter);
  };

  const filteredFindings = getFilteredFindings();

  return (
    <div className="space-y-6">
      {/* Legal & Source Integrity Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
        <div>
          <p className="font-semibold text-[#082B4C]">
            Regulatory Source Integrity & Human Confirmation Gate
          </p>
          <p>
            Verified customs portal obligations are strictly separated from AI advisory risks. Whenever official regulatory records are unavailable or stale, checks return <span className="font-mono font-bold">VERIFICATION_REQUIRED</span> and never fabricate rules, rates, or URLs.
          </p>
        </div>
      </div>

      {/* Assessment Form + Country Map / Quick Rules Lookup */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Card
            title="AI Export Compliance Checker"
            subtitle="Evaluate product, destination rules, shipment consistency, and Phase 5 document analyses"
          >
            <form onSubmit={handleSubmitCheck} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold text-slate-700" htmlFor="cmp-product">
                    Product Record
                  </label>
                  <select
                    id="cmp-product"
                    value={productId}
                    onChange={(e) => setProductId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Optional / Ad-hoc...</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.productName} {p.selectedHsCode ? `(HS ${p.selectedHsCode})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700" htmlFor="cmp-shipment">
                    Shipment Record
                  </label>
                  <select
                    id="cmp-shipment"
                    value={shipmentId}
                    onChange={(e) => handleShipmentChange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Optional Shipment...</option>
                    {shipments.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.shipmentNumber} — {s.destinationCountry}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-semibold text-slate-700" htmlFor="cmp-origin">
                    Origin Country
                  </label>
                  <input
                    id="cmp-origin"
                    type="text"
                    value={originCountry}
                    onChange={(e) => setOriginCountry(e.target.value)}
                    placeholder="e.g. India"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700" htmlFor="cmp-dest">
                    Destination Country
                  </label>
                  <select
                    id="cmp-dest"
                    value={destinationCountry}
                    onChange={(e) => setDestinationCountry(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Unspecified (Flag Missing)</option>
                    {countryList.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value="__CUSTOM__">Other Country...</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700" htmlFor="cmp-hscode">
                    HS Code Override
                  </label>
                  <input
                    id="cmp-hscode"
                    type="text"
                    value={hsCode}
                    onChange={(e) => setHsCode(e.target.value)}
                    placeholder="e.g. 848180"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {destinationCountry === '__CUSTOM__' && (
                <div>
                  <label className="block font-semibold text-slate-700" htmlFor="cmp-custom-dest">
                    Custom Destination Country
                  </label>
                  <input
                    id="cmp-custom-dest"
                    type="text"
                    value={customDestination}
                    onChange={(e) => setCustomDestination(e.target.value)}
                    placeholder="e.g. Brazil, Singapore, Japan..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block font-semibold text-slate-700" htmlFor="cmp-incoterm">
                    Incoterm
                  </label>
                  <select
                    id="cmp-incoterm"
                    value={incoterm}
                    onChange={(e) => setIncoterm(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'].map((inc) => (
                      <option key={inc} value={inc}>
                        {inc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700" htmlFor="cmp-val">
                    Value
                  </label>
                  <input
                    id="cmp-val"
                    type="number"
                    min="0"
                    step="0.01"
                    value={shipmentValue}
                    onChange={(e) => setShipmentValue(e.target.value)}
                    placeholder="25000"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700" htmlFor="cmp-curr">
                    Currency
                  </label>
                  <input
                    id="cmp-curr"
                    type="text"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    placeholder="USD"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700" htmlFor="cmp-qty">
                    Quantity
                  </label>
                  <input
                    id="cmp-qty"
                    type="number"
                    min="0"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="100"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {documents.length > 0 && (
                <div>
                  <span className="block font-semibold text-slate-700">
                    Link Export Documents ({selectedDocIds.length} selected)
                  </span>
                  <div className="mt-1 max-h-28 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                    {documents.map((doc) => (
                      <label
                        key={doc._id}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-slate-50"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <input
                            type="checkbox"
                            checked={selectedDocIds.includes(doc._id)}
                            onChange={() => toggleDocSelection(doc._id)}
                            className="rounded border-slate-300 text-[#08B6A5]"
                          />
                          <span className="truncate font-medium text-slate-800">
                            {doc.documentTitle || doc.originalFileName}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-slate-500">
                          {doc.category}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={runningCheck || !can(PERMISSIONS.INTELLIGENCE_COMPLIANCE_ASSESS)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#08B6A5] px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#078F85] disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {runningCheck ? 'Running Compliance Check...' : 'Run Compliance Check'}
                </button>
                <button
                  type="button"
                  onClick={handleLookupCountryRules}
                  disabled={!effectiveDestination || loadingRules}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#082B4C] hover:bg-slate-50 disabled:opacity-50"
                >
                  <Globe className="h-3.5 w-3.5" />
                  Lookup Country Rules
                </button>
                {activeAssessment && (
                  <button
                    type="button"
                    onClick={handleRerun}
                    disabled={runningCheck || !can(PERMISSIONS.INTELLIGENCE_COMPLIANCE_ASSESS)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Re-run Assessment
                  </button>
                )}
              </div>
            </form>
          </Card>
        </div>

        {/* Route Map & Country Rules Preview */}
        <div className="space-y-4 lg:col-span-5">
          {TradeRouteMapComponent && (
            <Card title="Trade Lane Overview" subtitle={`${originCountry || 'Origin'} -> ${effectiveDestination || 'Destination'}`}>
              <TradeRouteMapComponent
                markers={[
                  { country: originCountry || 'India', label: `Origin: ${originCountry || 'India'}`, detail: 'Exporter Hub' },
                  ...(effectiveDestination
                    ? [{ country: effectiveDestination, label: `Destination: ${effectiveDestination}`, detail: 'Import Market' }]
                    : []),
                ]}
                routes={
                  effectiveDestination
                    ? [{ from: originCountry || 'India', to: effectiveDestination }]
                    : []
                }
              />
            </Card>
          )}

          {(loadingRules || countryReqs.length > 0) && (
            <Card title={`Destination Rules (${effectiveDestination})`}>
              {loadingRules ? (
                <LoadingSpinner />
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto text-xs">
                  {countryReqs.map((req, idx) => (
                    <div key={req._id || idx} className="rounded-lg border border-slate-200 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{req.title || req.requirementTitle}</span>
                        <StatusBadge value={req.verificationStatus || 'VERIFIED_SOURCE'} />
                      </div>
                      <p className="mt-1 text-slate-600">{req.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>

      {/* Detailed Compliance Report */}
      {activeAssessment && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-[#082B4C]">
                  Compliance Assessment Report
                </h3>
                {activeAssessment.assessmentNumber && (
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                    {activeAssessment.assessmentNumber}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-600">{activeAssessment.executiveSummary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <StatusBadge value={activeAssessment.overallStatus} />
              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-semibold text-[#082B4C]">
                {activeAssessment.complianceScore !== null && activeAssessment.complianceScore !== undefined
                  ? `Score: ${activeAssessment.complianceScore}/100`
                  : 'Score: VERIFICATION_REQUIRED'}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                {activeAssessment.provider}
                {activeAssessment.model ? ` (${activeAssessment.model})` : ''}
              </span>
            </div>
          </div>

          {activeAssessment.complianceScoreMethodology && (
            <p className="text-[11px] text-slate-500">{activeAssessment.complianceScoreMethodology}</p>
          )}

          {/* Verification Required Warnings */}
          {(activeAssessment.verificationRequired || []).length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                VERIFICATION_REQUIRED — Manual Regulatory Confirmation Needed
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-5">
                {activeAssessment.verificationRequired.map((item, idx) => (
                  <li key={idx}>
                    <span className="font-semibold">{item.area}: </span>
                    {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Missing Information & Recommended Actions */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-[#082B4C]">
                <FileWarning className="h-4 w-4 text-[#08B6A5]" />
                Missing Documents & Inputs Checklist
              </div>
              {(activeAssessment.missingInformation || []).length === 0 ? (
                <p className="mt-2 text-emerald-700">All core transaction inputs were supplied.</p>
              ) : (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-700">
                  {activeAssessment.missingInformation.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-[#082B4C]">
                <CheckCircle2 className="h-4 w-4 text-[#08B6A5]" />
                Recommended Next Actions
              </div>
              {(activeAssessment.recommendedActions || []).length === 0 ? (
                <p className="mt-2 text-slate-500">No corrective actions flagged.</p>
              ) : (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-700">
                  {activeAssessment.recommendedActions.map((act, i) => (
                    <li key={i}>{act}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Category Filter Pills & Findings */}
          <div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {CATEGORY_FILTERS.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFindingFilter(cat.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    findingFilter === cat.id
                      ? 'bg-[#082B4C] text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {filteredFindings.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                No findings in this category.
              </p>
            ) : (
              <div className="space-y-2.5">
                {filteredFindings.map((f, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                            SEVERITY_BADGE[f.severity] || SEVERITY_BADGE.MEDIUM
                          }`}
                        >
                          {f.severity}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-slate-600">
                          {f.category}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-semibold text-[#082B4C]">{f.affectedTarget}</span>
                      </div>
                      <StatusBadge value={f.verificationStatus} />
                    </div>
                    <p className="mt-1.5 font-medium text-slate-900">{f.description}</p>
                    {f.evidence && (
                      <p className="mt-1 text-[11px] text-slate-500">Evidence: {f.evidence}</p>
                    )}
                    <p className="mt-1 text-[#078F85]">
                      <span className="font-semibold">Action: </span>
                      {f.recommendedAction}
                    </p>
                    {f.source?.sourceName && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-1.5 text-[11px] text-slate-600">
                        <span>Source: {f.source.sourceName}</span>
                        {f.source.lastVerifiedDate && (
                          <span>(Verified: {formatDate(f.source.lastVerifiedDate)})</span>
                        )}
                        {f.source.sourceUrl && (
                          <a
                            href={f.source.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#078F85] hover:underline"
                          >
                            Official Portal
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Verified Official Sources */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <p className="font-bold text-[#082B4C]">Verified Regulatory References Used</p>
            {(activeAssessment.officialSources || []).length === 0 ? (
              <p className="mt-1 text-slate-500">
                No verified regulatory references were matched for this destination; confirm directly with official customs portals.
              </p>
            ) : (
              <ul className="mt-2 space-y-1">
                {activeAssessment.officialSources.map((src, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    {src.sourceUrl ? (
                      <a
                        href={src.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[#078F85] hover:underline"
                      >
                        {src.sourceName}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span>{src.sourceName}</span>
                    )}
                    {src.lastVerifiedDate && (
                      <span className="text-[11px] text-slate-500">
                        · Verified {formatDate(src.lastVerifiedDate)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Assessment History */}
      <Card title="Compliance Assessment History">
        {assessments.length === 0 ? (
          <p className="text-xs text-slate-500">No compliance assessments recorded yet.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {assessments.map((a) => (
              <div
                key={a._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-4 py-2.5"
              >
                <div>
                  <span className="font-mono font-semibold text-[#082B4C]">{a.assessmentNumber}</span>{' '}
                  · <strong>{a.originCountry || 'Origin'}</strong> →{' '}
                  <strong>{a.destinationCountry || 'Unspecified'}</strong>{' '}
                  <span className="text-slate-500">· {formatDate(a.createdAt)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge value={a.overallStatus || a.status || 'COMPLETED'} />
                  <button
                    type="button"
                    onClick={() => viewHistoryAssessment(a)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#082B4C] hover:bg-slate-100"
                  >
                    View Report
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
