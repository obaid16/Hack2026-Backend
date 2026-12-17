'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Compass,
  ExternalLink,
  HelpCircle,
  History,
  Info,
  PackageCheck,
  Search,
  Sparkles,
} from 'lucide-react';
import { Card } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

const VERIFICATION_STYLES = {
  VERIFIED_REFERENCE_MATCH: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PRELIMINARY_SUGGESTION: 'bg-amber-50 text-amber-800 border-amber-200',
  INSUFFICIENT_PRODUCT_INFORMATION: 'bg-orange-50 text-orange-800 border-orange-200',
  NO_VERIFIED_SOURCE_AVAILABLE: 'bg-slate-100 text-slate-700 border-slate-300',
};

const UNCERTAINTY_STYLES = {
  LOW: 'bg-emerald-100 text-emerald-800',
  MEDIUM: 'bg-amber-100 text-amber-800',
  HIGH: 'bg-rose-100 text-rose-800',
};

const DEFAULT_COUNTRY_OPTIONS = ['Germany', 'United States', 'United Kingdom', 'Sweden', 'United Arab Emirates'];

export function HsCodeAssistantSection({
  products = [],
  countries = [],
  hsRecommendations = [],
  initialProductId = '',
  onRefresh,
}) {
  const toast = useToast();
  const { can } = useAuth();

  const [inputMode, setInputMode] = useState(initialProductId ? 'PRODUCT' : 'AD_HOC');
  const [selectedProductId, setSelectedProductId] = useState(initialProductId || '');
  const [form, setForm] = useState({
    productName: '',
    description: '',
    material: '',
    composition: '',
    intendedUse: '',
    manufacturingProcess: '',
    countryOfOrigin: 'India',
    destinationCountry: 'Germany',
    customDestinationCountry: '',
    productSpecifications: '',
  });

  const [analyzing, setAnalyzing] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [activeResult, setActiveResult] = useState(null);
  const [saveTargetProductId, setSaveTargetProductId] = useState(initialProductId || '');

  // Reference Lookup state
  const [hsRefQuery, setHsRefQuery] = useState('');
  const [hsRefs, setHsRefs] = useState([]);
  const [searchingRefs, setSearchingRefs] = useState(false);

  const countryNames = countries.length > 0
    ? countries.map((c) => c.countryName).filter(Boolean)
    : DEFAULT_COUNTRY_OPTIONS;

  useEffect(() => {
    if (initialProductId) {
      setInputMode('PRODUCT');
      setSelectedProductId(initialProductId);
      setSaveTargetProductId(initialProductId);
    }
  }, [initialProductId]);

  useEffect(() => {
    if (inputMode === 'PRODUCT' && selectedProductId) {
      const prod = products.find((p) => String(p._id) === String(selectedProductId));
      if (prod) {
        setForm((prev) => ({
          ...prev,
          productName: prod.productName || '',
          description: prod.description || '',
          material: prod.material || '',
          composition: prod.composition || '',
          intendedUse: prod.intendedUse || '',
          manufacturingProcess: prod.manufacturingDetails || '',
          countryOfOrigin: prod.countryOfOrigin || prev.countryOfOrigin || 'India',
          productSpecifications:
            typeof prod.productSpecifications === 'string'
              ? prod.productSpecifications
              : prod.productSpecifications && typeof prod.productSpecifications === 'object'
                ? Object.entries(prod.productSpecifications)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join('; ')
                : '',
        }));
        setSaveTargetProductId(String(prod._id));
      }
    }
  }, [inputMode, selectedProductId, products]);

  const effectiveDestination =
    form.destinationCountry === '__CUSTOM__'
      ? form.customDestinationCountry.trim()
      : form.destinationCountry;

  const handleSuggest = async (e) => {
    e.preventDefault();
    if (inputMode === 'PRODUCT' && !selectedProductId) {
      toast.error('Select a saved product or switch to Ad-Hoc input');
      return;
    }
    if (inputMode === 'AD_HOC' && form.productName.trim().length < 2 && form.description.trim().length < 3) {
      toast.error('Enter at least a product name or description');
      return;
    }

    setAnalyzing(true);
    try {
      const payload = {
        ...(inputMode === 'PRODUCT' && selectedProductId ? { productId: selectedProductId } : {}),
        ...(form.productName.trim() ? { productName: form.productName.trim() } : {}),
        ...(form.description.trim() ? { description: form.description.trim() } : {}),
        ...(form.material.trim() ? { material: form.material.trim() } : {}),
        ...(form.composition.trim() ? { composition: form.composition.trim() } : {}),
        ...(form.intendedUse.trim() ? { intendedUse: form.intendedUse.trim() } : {}),
        ...(form.manufacturingProcess.trim()
          ? { manufacturingProcess: form.manufacturingProcess.trim() }
          : {}),
        ...(form.countryOfOrigin.trim() ? { countryOfOrigin: form.countryOfOrigin.trim() } : {}),
        ...(effectiveDestination ? { destinationCountry: effectiveDestination } : {}),
        ...(form.productSpecifications.trim()
          ? { productSpecifications: form.productSpecifications.trim() }
          : {}),
      };

      const res = await apiClient.post('/intelligence/hs-code/suggest', payload);
      const suggestion = res?.data || null;
      setActiveResult(suggestion);
      if (suggestion?.productId) {
        setSaveTargetProductId(String(suggestion.productId));
      }
      toast.success('HS code classification analysis ready');
      if (onRefresh) await onRefresh();
    } catch (err) {
      toast.error(err.message || 'Failed to generate HS classification');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApproveAndSave = async (hsCode, recommendationId, targetProduct) => {
    const recId = recommendationId || activeResult?.recommendationId || activeResult?._id;
    const prodId = targetProduct || activeResult?.productId || saveTargetProductId;
    if (!recId) return;
    if (!prodId) {
      toast.error('Select an existing product to save this verified HS code');
      return;
    }

    setSavingReview(true);
    try {
      await apiClient.post(`/intelligence/hs-codes/recommendations/${recId}/review`, {
        decision: 'APPROVED',
        selectedHsCode: hsCode,
        applyToProduct: true,
        targetProductId: prodId,
        comment: 'Confirmed & saved via Phase 6 Advanced HS Code Assistant',
      });
      toast.success(`HS code ${hsCode} saved to product record`);
      if (activeResult && String(activeResult.recommendationId || activeResult._id) === String(recId)) {
        setActiveResult((prev) =>
          prev ? { ...prev, status: 'REVIEWED', selectedHsCode: hsCode, productId: prodId } : prev
        );
      }
      if (onRefresh) await onRefresh();
    } catch (err) {
      toast.error(err.message || 'Failed to save HS suggestion');
    } finally {
      setSavingReview(false);
    }
  };

  const handleSearchHsRef = async (e) => {
    e.preventDefault();
    if (!hsRefQuery.trim()) return;
    setSearchingRefs(true);
    try {
      const res = await apiClient.get('/intelligence/hs-codes/reference/search', {
        params: { q: hsRefQuery.trim() },
      });
      setHsRefs(res?.data?.results || res?.data?.references || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSearchingRefs(false);
    }
  };

  const openHistoryItem = (rec) => {
    const mappedCodes =
      Array.isArray(rec.suggestedCodes) && rec.suggestedCodes.length > 0
        ? rec.suggestedCodes
        : (rec.candidates || []).map((c) => ({
            hsCode: c.hsCode,
            description: c.classificationDescription || c.description || '',
            nomenclatureVersion: c.nomenclatureVersion || 'HS 2022',
            nomenclatureLevel: c.isNationalTariffExtension ? 'NATIONAL_TARIFF_EXTENSION' : 'WCO_HS_6_DIGIT',
            jurisdiction: c.jurisdiction || 'WCO_INTERNATIONAL',
            confidence: c.confidenceEstimate ?? 0.5,
            reasoning: c.explanation || '',
            supportingCharacteristics: c.supportingCharacteristics || [],
            distinctionFromAlternatives: c.classificationNotes || '',
            sourceName: c.sourceReference || '',
            sourceUrl: c.sourceUrl || '',
            verificationStatus: 'VERIFIED_REFERENCE_MATCH',
          }));

    setActiveResult({
      recommendationId: String(rec._id),
      recommendationNumber: rec.recommendationNumber,
      productId: rec.productId?._id ? String(rec.productId._id) : rec.productId ? String(rec.productId) : null,
      status: rec.status,
      selectedHsCode: rec.selectedHsCode,
      productSummary: rec.productSummary || {
        productName: rec.productSnapshot?.productName || 'Product',
        description: rec.productSnapshot?.description || '',
        destinationCountry: rec.destinationCountry || null,
      },
      suggestedCodes: mappedCodes,
      codeDescription: rec.codeDescription || mappedCodes[0]?.description || '',
      classificationReasoning: rec.classificationReasoning || null,
      missingInformation: rec.missingInformation || [],
      confidence: rec.confidence ?? mappedCodes[0]?.confidence ?? 0,
      uncertainty: rec.uncertainty || {
        level: rec.insufficientDetails ? 'HIGH' : 'MEDIUM',
        reasons: rec.uncertaintyNotes || [],
        specialistVerificationRequired: true,
      },
      countrySpecificNotes: rec.countrySpecificNotes || null,
      officialSources: rec.officialSources || [],
      verificationStatus: rec.verificationStatus || 'PRELIMINARY_SUGGESTION',
      followUpQuestions: rec.followUpQuestions || [],
      officialClassificationDisclaimer: rec.officialClassificationDisclaimer,
      provider: rec.provider || rec.aiProviderUsed || 'deterministic_reference_matcher',
      model: rec.model || null,
      fallbackUsed: Boolean(rec.fallbackUsed),
      createdAt: rec.createdAt,
    });
  };

  const candidates = activeResult?.suggestedCodes || [];

  return (
    <div className="space-y-6">
      {/* Legal Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
        <div className="space-y-0.5">
          <p className="font-semibold text-[#082B4C]">
            Advisory Classification Assistant — Not a Legally Binding Customs Ruling
          </p>
          <p>
            ExportMate distinguishes 6-digit WCO Harmonized System nomenclature from national 8–10+ digit destination tariff lines and binding customs rulings (BTI/Advance Rulings). Always confirm final tariff codes and duty rates with a licensed customs broker or importing authority.
          </p>
        </div>
      </div>

      {/* Input Panel + Reference Search */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Card
            title="AI HS Code Classifier"
            subtitle="Analyze a saved product or enter ad-hoc specifications before saving to your catalog"
          >
            <div className="mb-4 flex gap-2 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setInputMode('AD_HOC')}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  inputMode === 'AD_HOC'
                    ? 'bg-[#082B4C] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ad-Hoc Product Details
              </button>
              <button
                type="button"
                onClick={() => setInputMode('PRODUCT')}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  inputMode === 'PRODUCT'
                    ? 'bg-[#082B4C] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lookup Saved Product
              </button>
            </div>

            <form onSubmit={handleSuggest} className="space-y-3">
              {inputMode === 'PRODUCT' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-product-select">
                    Saved Product Record *
                  </label>
                  <select
                    id="hs-product-select"
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#08B6A5] focus:outline-none"
                  >
                    <option value="">Select Product...</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.productName} ({p.SKU || 'No SKU'}) {p.selectedHsCode ? `— HS ${p.selectedHsCode}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-product-name">
                    Product Name {inputMode === 'AD_HOC' ? '*' : ''}
                  </label>
                  <input
                    id="hs-product-name"
                    type="text"
                    value={form.productName}
                    onChange={(e) => setForm((f) => ({ ...f, productName: e.target.value }))}
                    placeholder="e.g. Industrial Brass Control Valve"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#08B6A5] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-dest-country">
                    Destination Country
                  </label>
                  <select
                    id="hs-dest-country"
                    value={form.destinationCountry}
                    onChange={(e) => setForm((f) => ({ ...f, destinationCountry: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#08B6A5] focus:outline-none"
                  >
                    <option value="">Global (WCO 6-Digit Only)</option>
                    {countryNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    <option value="__CUSTOM__">Other Country (Manual Entry)...</option>
                  </select>
                </div>
              </div>

              {form.destinationCountry === '__CUSTOM__' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-custom-dest">
                    Custom Destination Country
                  </label>
                  <input
                    id="hs-custom-dest"
                    type="text"
                    value={form.customDestinationCountry}
                    onChange={(e) => setForm((f) => ({ ...f, customDestinationCountry: e.target.value }))}
                    placeholder="e.g. Brazil, Japan, Singapore..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#08B6A5] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-description">
                  Detailed Product Description
                </label>
                <textarea
                  id="hs-description"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Describe function, physical form, construction, and key technical attributes..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#08B6A5] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-material">
                    Material
                  </label>
                  <input
                    id="hs-material"
                    type="text"
                    value={form.material}
                    onChange={(e) => setForm((f) => ({ ...f, material: e.target.value }))}
                    placeholder="e.g. Forged Brass / 316L Stainless Steel / Cotton"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-composition">
                    Composition (% by weight)
                  </label>
                  <input
                    id="hs-composition"
                    type="text"
                    value={form.composition}
                    onChange={(e) => setForm((f) => ({ ...f, composition: e.target.value }))}
                    placeholder="e.g. 60% Cu, 38% Zn or 80% Cotton / 20% Polyester"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-use">
                    Intended Use
                  </label>
                  <input
                    id="hs-use"
                    type="text"
                    value={form.intendedUse}
                    onChange={(e) => setForm((f) => ({ ...f, intendedUse: e.target.value }))}
                    placeholder="e.g. Hydraulic pipe flow control"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-process">
                    Manufacturing Process
                  </label>
                  <input
                    id="hs-process"
                    type="text"
                    value={form.manufacturingProcess}
                    onChange={(e) => setForm((f) => ({ ...f, manufacturingProcess: e.target.value }))}
                    placeholder="e.g. CNC-machined / Knitted"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-origin">
                    Country of Origin
                  </label>
                  <input
                    id="hs-origin"
                    type="text"
                    value={form.countryOfOrigin}
                    onChange={(e) => setForm((f) => ({ ...f, countryOfOrigin: e.target.value }))}
                    placeholder="e.g. India"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700" htmlFor="hs-specs">
                  Technical Specifications
                </label>
                <input
                  id="hs-specs"
                  type="text"
                  value={form.productSpecifications}
                  onChange={(e) => setForm((f) => ({ ...f, productSpecifications: e.target.value }))}
                  placeholder="e.g. Nominal diameter 50mm, PN40 pressure rating, threaded ends"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={analyzing || !can(PERMISSIONS.INTELLIGENCE_HS_RECOMMEND)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#08B6A5] px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#078F85] disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  {analyzing ? 'Analyzing Classification...' : 'Analyze HS Classification'}
                </button>
              </div>
            </form>
          </Card>
        </div>

        {/* Reference Search + History */}
        <div className="space-y-6 lg:col-span-5">
          <Card title="Official HS Reference Lookup" subtitle="Search WCO HS 2022 tariff seed catalog">
            <form onSubmit={handleSearchHsRef} className="flex gap-2">
              <input
                type="text"
                value={hsRefQuery}
                onChange={(e) => setHsRefQuery(e.target.value)}
                placeholder="e.g. cotton, valve, flange, 8481..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={searchingRefs}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#082B4C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#102B50] disabled:opacity-50"
              >
                <Search className="h-3.5 w-3.5" />
                {searchingRefs ? '...' : 'Search'}
              </button>
            </form>
            <div className="mt-3 max-h-48 space-y-2 overflow-y-auto text-xs">
              {hsRefs.length === 0 ? (
                <p className="text-slate-500">Enter a keyword or HS heading to inspect verified reference entries.</p>
              ) : (
                hsRefs.map((ref, idx) => (
                  <div key={ref._id || idx} className="rounded-lg border border-slate-200 p-2.5">
                    <span className="font-mono font-bold text-[#082B4C]">{ref.hsCode || ref.code}</span>{' '}
                    <span className="text-slate-700">— {ref.description}</span>
                    {ref.classificationNotes && (
                      <p className="mt-1 text-[11px] text-slate-500">{ref.classificationNotes}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card
            title="Classification History"
            subtitle="Recent saved product and ad-hoc HS analyses"
          >
            {hsRecommendations.length === 0 ? (
              <p className="text-xs text-slate-500">No HS recommendations generated yet.</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {hsRecommendations.map((rec) => {
                  const topCode = rec.suggestedCodes?.[0]?.hsCode || rec.candidates?.[0]?.hsCode;
                  const label =
                    rec.productId?.productName ||
                    rec.productSnapshot?.productName ||
                    'Ad-hoc Product';
                  return (
                    <div
                      key={rec._id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 text-xs hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-semibold text-slate-900">{label}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {rec.inputMode || (rec.productId ? 'PRODUCT' : 'AD_HOC')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {rec.recommendationNumber} · {topCode ? `Top: ${topCode}` : 'No code matched'} ·{' '}
                          {rec.destinationCountry || 'Global'} · {formatDate(rec.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge value={rec.status} />
                        <button
                          type="button"
                          onClick={() => openHistoryItem(rec)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-[#082B4C] hover:bg-slate-100"
                        >
                          <History className="h-3 w-3" />
                          View
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Detailed AI Analysis Results */}
      {activeResult && (
        <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          {/* Header summary bar */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Compass className="h-5 w-5 text-[#08B6A5]" />
                <h3 className="text-base font-bold text-[#082B4C]">
                  HS Classification Report — {activeResult.productSummary?.productName || 'Product'}
                </h3>
                {activeResult.recommendationNumber && (
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                    {activeResult.recommendationNumber}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                {activeResult.classificationReasoning?.summary || activeResult.codeDescription}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-full border px-2.5 py-1 font-semibold ${
                  VERIFICATION_STYLES[activeResult.verificationStatus] || VERIFICATION_STYLES.PRELIMINARY_SUGGESTION
                }`}
              >
                {activeResult.verificationStatus}
              </span>
              <span
                className={`rounded-full px-2.5 py-1 font-semibold ${
                  UNCERTAINTY_STYLES[activeResult.uncertainty?.level || 'MEDIUM']
                }`}
              >
                Confidence: {Math.round((activeResult.confidence || 0) * 100)}% ({activeResult.uncertainty?.level || 'MEDIUM'} Uncertainty)
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700">
                <Bot className="h-3.5 w-3.5 text-[#08B6A5]" />
                {activeResult.provider}
                {activeResult.model ? ` (${activeResult.model})` : ''}
              </span>
            </div>
          </div>

          {activeResult.fallbackUsed && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Fallback mode active ({activeResult.fallbackReason || 'deterministic reference matching'}). Results come strictly from verified WCO/tariff reference records without fabricated HS codes.
              </span>
            </div>
          )}

          {/* Save to Existing Product (if Ad-hoc) or Product link indicator */}
          {can(PERMISSIONS.INTELLIGENCE_HS_REVIEW) && activeResult.status !== 'REVIEWED' && candidates.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDF7F2] bg-[#F5F8FA] p-3.5 text-xs">
              <div className="flex items-center gap-2 text-[#082B4C]">
                <PackageCheck className="h-4 w-4 text-[#08B6A5]" />
                <span className="font-semibold">
                  {activeResult.productId
                    ? 'Ready to verify & apply an approved HS code to this product record'
                    : 'Ad-Hoc Analysis: Optionally select an existing catalog product to save & approve a classification'}
                </span>
              </div>
              {!activeResult.productId && (
                <select
                  aria-label="Target product for saving HS code"
                  value={saveTargetProductId}
                  onChange={(e) => setSaveTargetProductId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">Choose existing product to save to...</option>
                  {products.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.productName} ({p.SKU || 'No SKU'})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* Candidate Cards */}
          {candidates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
              <p className="font-semibold text-slate-800">No verified HS candidates matched yet</p>
              <p className="mt-1">
                Answer the missing-information questions below and re-run classification, or consult official customs nomenclature portals.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {candidates.map((cand, idx) => (
                <div
                  key={`${cand.hsCode}-${idx}`}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-[#082B4C] px-2.5 py-1 font-mono text-sm font-bold text-white">
                          {cand.hsCode}
                        </span>
                        <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                          {cand.nomenclatureLevel === 'NATIONAL_TARIFF_EXTENSION'
                            ? 'National Tariff'
                            : 'WCO HS 6-Digit'}
                        </span>
                        {cand.isPreliminary && (
                          <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Preliminary AI Estimate
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs font-semibold text-[#078F85]">
                        {Math.round((cand.confidence || 0) * 100)}% match
                      </span>
                    </div>

                    <p className="text-sm font-semibold text-slate-900">{cand.description}</p>
                    <p className="text-xs leading-relaxed text-slate-700">{cand.reasoning}</p>

                    {cand.distinctionFromAlternatives && (
                      <p className="rounded-lg bg-white p-2 text-[11px] text-slate-600 ring-1 ring-slate-200/70">
                        <span className="font-semibold text-slate-800">Key Distinction: </span>
                        {cand.distinctionFromAlternatives}
                      </p>
                    )}

                    {(cand.supportingCharacteristics || []).length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {cand.supportingCharacteristics.map((tag, i) => (
                          <span
                            key={i}
                            className="rounded-full bg-[#DDF7F2] px-2 py-0.5 text-[11px] font-medium text-[#082B4C]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs">
                    <span className="text-[11px] text-slate-500">
                      {cand.sourceName || 'Preliminary AI (Unverified)'}
                    </span>
                    {can(PERMISSIONS.INTELLIGENCE_HS_REVIEW) && activeResult.status !== 'REVIEWED' && (
                      <button
                        type="button"
                        disabled={savingReview || !(activeResult.productId || saveTargetProductId)}
                        onClick={() => handleApproveAndSave(cand.hsCode)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#08B6A5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#078F85] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Save to Product
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Side-by-Side Comparison of Candidates */}
          {candidates.length >= 2 && (
            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#082B4C]">
                Side-by-Side Candidate Comparison
              </h4>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 font-semibold">HS Code</th>
                      <th className="px-3 py-2 font-semibold">Description</th>
                      <th className="px-3 py-2 font-semibold">Confidence</th>
                      <th className="px-3 py-2 font-semibold">Distinguishing Criterion</th>
                      <th className="px-3 py-2 font-semibold">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {candidates.map((c, idx) => (
                      <tr key={`${c.hsCode}-cmp-${idx}`}>
                        <td className="whitespace-nowrap px-3 py-2 font-mono font-bold text-[#082B4C]">
                          {c.hsCode}
                        </td>
                        <td className="px-3 py-2 text-slate-800">{c.description}</td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono">
                          {Math.round((c.confidence || 0) * 100)}%
                        </td>
                        <td className="px-3 py-2 text-slate-600">{c.distinctionFromAlternatives}</td>
                        <td className="px-3 py-2 text-slate-500">
                          {c.sourceName || 'Preliminary AI'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Missing Info & Follow-up Questions + Country Guidance & Official Sources */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-[#082B4C]">
                <HelpCircle className="h-4 w-4 text-[#08B6A5]" />
                Missing Information & Follow-Up Questions
              </div>
              {(activeResult.missingInformation || []).length > 0 && (
                <p className="mt-2 text-slate-700">
                  <span className="font-semibold">Missing fields: </span>
                  {activeResult.missingInformation.join(', ')}
                </p>
              )}
              {(activeResult.followUpQuestions || []).length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-700">
                  {activeResult.followUpQuestions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-slate-500">No missing attribute questions flagged.</p>
              )}
              {(activeResult.uncertainty?.reasons || []).length > 0 && (
                <div className="mt-3 border-t border-slate-200 pt-2">
                  <p className="font-semibold text-slate-800">Uncertainty Notes:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600">
                    {activeResult.uncertainty.reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="font-bold text-[#082B4C]">
                Jurisdiction Levels & Official Tariff Sources
              </div>
              {activeResult.countrySpecificNotes && (
                <div className="mt-2 space-y-1.5 text-slate-700">
                  <p>
                    <span className="font-semibold">International Level: </span>
                    {activeResult.countrySpecificNotes.internationalNomenclatureLevel}
                  </p>
                  <p>
                    <span className="font-semibold">Destination Classification: </span>
                    {activeResult.countrySpecificNotes.destinationTariffClassification}
                  </p>
                  <p className="text-[11px] text-amber-800">
                    {activeResult.countrySpecificNotes.bindingRulingDisclaimer}
                  </p>
                </div>
              )}

              <div className="mt-3 border-t border-slate-200 pt-2">
                <p className="font-semibold text-slate-800">Verified Official References:</p>
                {(activeResult.officialSources || []).length === 0 ? (
                  <p className="mt-1 text-slate-500">
                    No verified official tariff portal or catalog entry matched this query. Verify directly with customs authorities.
                  </p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {activeResult.officialSources.map((src, i) => (
                      <li key={i} className="flex items-center gap-1.5">
                        {src.url ? (
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#078F85] hover:underline"
                          >
                            {src.title}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span>{src.title}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
