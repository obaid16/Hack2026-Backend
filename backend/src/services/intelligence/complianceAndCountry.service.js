import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { DOCUMENT_STATUS } from '../../constants/documentStatuses.js';
import {
  COMPLIANCE_STATUS,
  DATA_QUALITY_STATUS
} from '../../constants/intelligence.js';
import { HS_REVIEW_STATUS } from '../../constants/statuses.js';
import { getAiServiceClient } from '../../integrations/ai/aiService.client.js';
import { countryComplianceProvider } from '../../integrations/intelligence/compliance.provider.js';
import { recordProviderUsage } from '../../integrations/intelligence/sourceRegistry.js';
import { ComplianceAssessment } from '../../models/ComplianceAssessment.js';
import { DocumentAnalysis } from '../../models/DocumentAnalysis.js';
import { HSCodeRecommendation } from '../../models/HSCodeRecommendation.js';
import { IntelligenceSource } from '../../models/IntelligenceSource.js';
import { documentRepository } from '../../repositories/document.repository.js';
import { documentAnalysisRepository } from '../../repositories/documentAnalysis.repository.js';
import { productRepository } from '../../repositories/product.repository.js';
import { shipmentRepository } from '../../repositories/shipment.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';

const COMPLIANCE_LEGAL_DISCLAIMER =
  'INFORMATIONAL COMPLIANCE ASSISTANCE ONLY: Regulatory insights distinguish verified customs references from advisory AI risk notes. Unverified or missing regulations are flagged VERIFICATION_REQUIRED. Confirm all export/import permits, certificates, and customs filings with a licensed broker or official authority.';

const RESTRICTED_DEST_NAMES = new Set(['KP', 'IR', 'SY', 'CU', 'RU', 'BY', 'NORTH KOREA', 'IRAN', 'SYRIA', 'CUBA', 'RUSSIA', 'BELARUS']);

function makeFinding({
  category,
  severity,
  description,
  evidence,
  affectedTarget,
  recommendedAction,
  verificationStatus,
  sourceName = null,
  sourceUrl = null,
  lastVerifiedDate = null,
  applicableCountry = null,
  applicableHsCode = null
}) {
  return {
    category,
    severity,
    description,
    evidence,
    source: sourceName || sourceUrl
      ? {
          sourceName,
          sourceUrl: sourceUrl || '',
          lastVerifiedDate,
          applicableCountry,
          applicableHsCode
        }
      : null,
    affectedTarget,
    recommendedAction,
    verificationStatus
  };
}

function buildDeterministicComplianceFallback(ctx) {
  const {
    transactionId,
    product,
    originCountry,
    destinationCountry,
    exporterInfo,
    importerInfo,
    shipmentDetails,
    incoterm,
    shipmentValue,
    currency,
    quantity,
    documents,
    documentAnalyses,
    countryProfile,
    regulatoryRequirements,
    providerStatus,
    fallbackReason
  } = ctx;

  const docFindings = [];
  const prodFindings = [];
  const destFindings = [];
  const shipFindings = [];
  const riskIndicators = [];
  const missingInformation = [];
  const verificationRequired = [];
  const officialSources = [];
  const seenSources = new Set();
  const latestDates = [];

  const hsCode = String(product?.hsCode || '').trim();
  const hsVerified = Boolean(product?.hsCodeVerified);
  if (!originCountry) missingInformation.push('originCountry');
  if (!destinationCountry) missingInformation.push('destinationCountry');
  if (!hsCode) missingInformation.push('hsCode');
  if (!product?.productName && !product?.description) missingInformation.push('productDetails');

  const presentCats = new Set(
    (documents || [])
      .filter((d) => !['DELETED', 'FAILED', 'QUARANTINED'].includes(String(d.status || '').toUpperCase()))
      .map((d) => String(d.category || '').toUpperCase())
  );

  for (const d of documents || []) {
    const st = String(d.status || '').toUpperCase();
    const title = d.title || d.documentNumber || d.documentId;
    if (st === 'QUARANTINED') {
      docFindings.push(
        makeFinding({
          category: 'DOCUMENT_COMPLIANCE',
          severity: 'CRITICAL',
          description: `Document '${title}' is quarantined and blocked from export clearance.`,
          evidence: `status=${st}`,
          affectedTarget: title,
          recommendedAction: 'Upload a verified clean replacement document.',
          verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
        })
      );
    }
  }

  if ((documents || []).length === 0 && (documentAnalyses || []).length === 0) {
    missingInformation.push('exportDocuments');
    docFindings.push(
      makeFinding({
        category: 'DOCUMENT_COMPLIANCE',
        severity: 'HIGH',
        description: 'No export documents or Phase 5 document analyses are linked to this transaction.',
        evidence: 'documents=0, documentAnalyses=0',
        affectedTarget: transactionId || 'Transaction',
        recommendedAction: 'Upload Commercial Invoice, Packing List, and transport/origin documents.',
        verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
      })
    );
  } else {
    for (const [cat, label] of [
      ['COMMERCIAL_INVOICE', 'Commercial Invoice'],
      ['PACKING_LIST', 'Packing List']
    ]) {
      if (!presentCats.has(cat)) {
        missingInformation.push(`document:${cat}`);
        docFindings.push(
          makeFinding({
            category: 'DOCUMENT_COMPLIANCE',
            severity: 'HIGH',
            description: `Expected core export document missing: ${label} (${cat}).`,
            evidence: `Attached: ${[...presentCats].join(', ') || 'NONE'}`,
            affectedTarget: label,
            recommendedAction: `Upload or generate a verified ${label}.`,
            verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
          })
        );
      }
    }
  }

  for (const anl of documentAnalyses || []) {
    const label = anl.analysisNumber || anl.analysisId || 'DocumentAnalysis';
    for (const issue of anl.inconsistencies || []) {
      if (issue.isLegitimateVariation) continue;
      docFindings.push(
        makeFinding({
          category: 'DOCUMENT_COMPLIANCE',
          severity: String(issue.severity || 'HIGH').toUpperCase(),
          description: `Cross-document mismatch from ${label}: ${issue.reason || issue.field}`,
          evidence: `field=${issue.field}, observed=${issue.observedValue}, comparison=${issue.expectedOrComparisonValue}`,
          affectedTarget: String(issue.affectedDocument || label),
          recommendedAction: String(issue.recommendedAction || 'Reconcile conflicting document values via human review.'),
          verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
        })
      );
    }
    for (const miss of anl.missingFields || []) {
      docFindings.push(
        makeFinding({
          category: 'DOCUMENT_COMPLIANCE',
          severity: String(miss.severity || 'MEDIUM').toUpperCase(),
          description: `Missing field flagged by ${label}: ${miss.fieldLabel || miss.field}`,
          evidence: String(miss.reason || 'Missing mandatory/expected field'),
          affectedTarget: String(miss.documentLabel || label),
          recommendedAction: `Populate ${miss.fieldLabel || miss.field} on the source document.`,
          verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
        })
      );
    }
  }

  if (!hsCode) {
    prodFindings.push(
      makeFinding({
        category: 'PRODUCT_COMPLIANCE',
        severity: 'HIGH',
        description: 'Product HS code is missing; tariff-triggered certifications and permits cannot be verified.',
        evidence: 'hsCode=null',
        affectedTarget: product?.productName || 'Product',
        recommendedAction: 'Classify product in HS Code Assistant and obtain reviewer approval.',
        verificationStatus: 'VERIFICATION_REQUIRED'
      })
    );
    verificationRequired.push({
      area: 'PRODUCT_CLASSIFICATION',
      status: 'VERIFICATION_REQUIRED',
      reason: 'Product HS code is missing.'
    });
  } else if (!hsVerified) {
    prodFindings.push(
      makeFinding({
        category: 'PRODUCT_COMPLIANCE',
        severity: 'MEDIUM',
        description: `HS code ${hsCode} is unverified; tariff checks are provisional.`,
        evidence: `hsCode=${hsCode}, hsCodeVerified=false`,
        affectedTarget: product?.productName || hsCode,
        recommendedAction: 'Verify HS code classification via an authorized reviewer.',
        verificationStatus: 'VERIFICATION_REQUIRED'
      })
    );
    verificationRequired.push({
      area: 'HS_CODE_VERIFICATION',
      status: 'VERIFICATION_REQUIRED',
      reason: `HS code ${hsCode} is pending reviewer verification.`
    });
  }

  const hasVerifiedDest = Boolean(
    destinationCountry &&
      countryProfile &&
      String(providerStatus || '').toUpperCase() === DATA_QUALITY_STATUS.VERIFIED_SOURCE
  );

  if (!destinationCountry) {
    verificationRequired.push({
      area: 'DESTINATION_COUNTRY',
      status: 'VERIFICATION_REQUIRED',
      reason: 'Destination country is missing.'
    });
  } else if (!countryProfile || ['DATA_NOT_AVAILABLE', 'PROVIDER_UNAVAILABLE'].includes(String(providerStatus).toUpperCase())) {
    destFindings.push(
      makeFinding({
        category: 'DESTINATION_COMPLIANCE',
        severity: 'HIGH',
        description: `Verified regulatory source data is unavailable for destination '${destinationCountry}'.`,
        evidence: `providerStatus=${providerStatus}`,
        affectedTarget: destinationCountry,
        recommendedAction: `VERIFICATION_REQUIRED: Confirm requirements directly via ${destinationCountry} customs authority or broker.`,
        verificationStatus: 'VERIFICATION_REQUIRED',
        applicableCountry: destinationCountry
      })
    );
    verificationRequired.push({
      area: 'DESTINATION_REGULATIONS',
      status: 'VERIFICATION_REQUIRED',
      reason: `No verified regulatory source found for '${destinationCountry}' (${providerStatus}).`
    });
  } else {
    if (['STALE', 'EXPIRED'].includes(String(providerStatus).toUpperCase())) {
      verificationRequired.push({
        area: 'SOURCE_FRESHNESS',
        status: 'VERIFICATION_REQUIRED',
        reason: `Cached destination regulatory profile for ${destinationCountry} is ${providerStatus}.`
      });
    }
    const portalUrl = countryProfile.tariffReferenceUrl || countryProfile.customsPortalUrl || countryProfile.sourceUrl || '';
    const srcName = countryProfile.sourceName || countryProfile.customsPortalName || `${destinationCountry} Customs`;
    const srcTs = countryProfile.sourceTimestamp || countryProfile.retrievedAt || null;
    if (srcTs) latestDates.push(new Date(srcTs).getTime());
    if (srcName && !seenSources.has(`${srcName}|${portalUrl}`)) {
      seenSources.add(`${srcName}|${portalUrl}`);
      officialSources.push({
        sourceName: srcName,
        sourceUrl: portalUrl,
        lastVerifiedDate: srcTs,
        applicableCountry: countryProfile.countryName || destinationCountry,
        verified: true
      });
    }

    for (const restriction of countryProfile.knownProductRestrictions || []) {
      prodFindings.push(
        makeFinding({
          category: 'PRODUCT_COMPLIANCE',
          severity: 'MEDIUM',
          description: `Destination screening guidance (${countryProfile.countryName || destinationCountry}): ${restriction}`,
          evidence: `CountryProfile screening guidance`,
          affectedTarget: product?.productName || destinationCountry,
          recommendedAction: 'Confirm whether dual-use or sector restrictions apply to this shipment.',
          verificationStatus: 'VERIFIED_REGULATORY_REQUIREMENT',
          sourceName: srcName,
          sourceUrl: portalUrl,
          lastVerifiedDate: srcTs,
          applicableCountry: countryProfile.countryName || destinationCountry,
          applicableHsCode: hsCode || null
        })
      );
    }

    for (const reqDoc of regulatoryRequirements || []) {
      const prefixes = reqDoc.hsPrefixes || [];
      let triggered = true;
      let verStatus = 'VERIFIED_REGULATORY_REQUIREMENT';
      let sev = 'MEDIUM';
      if (prefixes.length > 0) {
        if (!hsCode) {
          verStatus = 'VERIFICATION_REQUIRED';
          sev = 'HIGH';
        } else if (prefixes.some((p) => hsCode.startsWith(String(p)))) {
          sev = ['PRODUCT_CERTIFICATION', 'LICENSING'].includes(reqDoc.category) ? 'HIGH' : 'MEDIUM';
          if (!hsVerified) verStatus = 'VERIFICATION_REQUIRED';
        } else {
          triggered = false;
        }
      }
      if (!triggered) continue;
      if (['STALE', 'EXPIRED'].includes(String(providerStatus).toUpperCase()) || reqDoc.verificationStatus === DATA_QUALITY_STATUS.STALE) {
        verStatus = 'VERIFICATION_REQUIRED';
      }
      const reqSrc = reqDoc.sourceName || reqDoc.responsibleAuthority || srcName;
      const reqUrl = reqDoc.officialSourceUrl || '';
      const reqDate = reqDoc.lastVerifiedDate || reqDoc.sourcePublicationDate || null;
      if (reqDate) latestDates.push(new Date(reqDate).getTime());
      if (reqSrc && !seenSources.has(`${reqSrc}|${reqUrl}`)) {
        seenSources.add(`${reqSrc}|${reqUrl}`);
        officialSources.push({
          sourceName: reqSrc,
          sourceUrl: reqUrl,
          lastVerifiedDate: reqDate,
          applicableCountry: reqDoc.countryName || destinationCountry,
          verified: reqDoc.verificationStatus === DATA_QUALITY_STATUS.VERIFIED_SOURCE
        });
      }

      const missingReqDocs = (reqDoc.requiredDocuments || [])
        .map((x) => String(x).toUpperCase())
        .filter((x) => !presentCats.has(x));
      if (missingReqDocs.length > 0 && ((documents || []).length > 0 || (documentAnalyses || []).length > 0)) {
        sev = 'HIGH';
        for (const mr of missingReqDocs) {
          if (!missingInformation.includes(`document:${mr}`)) missingInformation.push(`document:${mr}`);
        }
      }

      destFindings.push(
        makeFinding({
          category: 'DESTINATION_COMPLIANCE',
          severity: sev,
          description: `${reqDoc.title}: ${reqDoc.description}`,
          evidence:
            missingReqDocs.length > 0
              ? `Missing required doc(s): ${missingReqDocs.join(', ')}`
              : `Applies to imports into ${reqDoc.countryName || destinationCountry}`,
          affectedTarget: reqDoc.countryName || destinationCountry,
          recommendedAction: `Confirm with ${reqDoc.responsibleAuthority || 'destination customs'}.`,
          verificationStatus: verStatus,
          sourceName: reqSrc,
          sourceUrl: reqUrl,
          lastVerifiedDate: reqDate,
          applicableCountry: reqDoc.countryName || destinationCountry,
          applicableHsCode: hsCode || null
        })
      );
    }
  }

  if (RESTRICTED_DEST_NAMES.has(String(destinationCountry || '').toUpperCase())) {
    riskIndicators.push(
      makeFinding({
        category: 'EXPORT_RISK',
        severity: 'CRITICAL',
        description: `Destination '${destinationCountry}' requires enhanced sanctions and export-control screening.`,
        evidence: `destinationCountry=${destinationCountry}`,
        affectedTarget: destinationCountry,
        recommendedAction: 'VERIFICATION_REQUIRED: Escalate for sanctions/export-control clearance before booking.',
        verificationStatus: 'VERIFICATION_REQUIRED',
        applicableCountry: destinationCountry
      })
    );
    verificationRequired.push({
      area: 'SANCTIONS_SCREENING',
      status: 'VERIFICATION_REQUIRED',
      reason: `Destination '${destinationCountry}' triggers mandatory export-control clearance.`
    });
  }

  if (shipmentDetails) {
    const pkg = shipmentDetails.packageDetails || {};
    const netW = Number(pkg.totalNetWeight || 0);
    const grossW = Number(pkg.totalGrossWeight || 0);
    const totalPkgs = Number(pkg.totalPackages || 0);
    const mode = String(shipmentDetails.transportMode || '').toUpperCase();
    const label = shipmentDetails.shipmentNumber || 'Shipment';

    if (grossW > 0 && netW > grossW) {
      shipFindings.push(
        makeFinding({
          category: 'SHIPMENT_COMPLIANCE',
          severity: 'CRITICAL',
          description: `Shipment net weight (${netW}) exceeds gross weight (${grossW}).`,
          evidence: `totalNetWeight=${netW}, totalGrossWeight=${grossW}`,
          affectedTarget: label,
          recommendedAction: 'Correct net and gross weights on Shipment and Packing List.',
          verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
        })
      );
    }
    if (totalPkgs <= 0 || grossW <= 0) {
      missingInformation.push('shipmentWeightAndPackages');
      shipFindings.push(
        makeFinding({
          category: 'SHIPMENT_COMPLIANCE',
          severity: 'MEDIUM',
          description: 'Shipment package count or gross weight is missing/zero.',
          evidence: `totalPackages=${totalPkgs}, totalGrossWeight=${grossW}`,
          affectedTarget: label,
          recommendedAction: 'Record package count and weights prior to dispatch.',
          verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
        })
      );
    }
    if (['SEA', 'AIR'].includes(mode) && !shipmentDetails.bookingReference && !shipmentDetails.trackingReference) {
      missingInformation.push('shippingReferences');
      shipFindings.push(
        makeFinding({
          category: 'SHIPMENT_COMPLIANCE',
          severity: 'MEDIUM',
          description: `Transport mode ${mode} lacks booking or tracking reference.`,
          evidence: `transportMode=${mode}`,
          affectedTarget: label,
          recommendedAction: 'Add carrier booking/AWB/BL reference once issued.',
          verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
        })
      );
    }
    if (mode === 'AIR' && ['FOB', 'CIF', 'CFR', 'FAS'].includes(String(incoterm || '').toUpperCase())) {
      shipFindings.push(
        makeFinding({
          category: 'SHIPMENT_COMPLIANCE',
          severity: 'HIGH',
          description: `Maritime Incoterm ${incoterm} conflicts with AIR transport mode.`,
          evidence: `incoterm=${incoterm}, transportMode=${mode}`,
          affectedTarget: label,
          recommendedAction: 'Confirm Incoterms 2020 (e.g., FCA/CPT/CIP for air freight).',
          verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
        })
      );
    }
    if (shipmentValue !== null && shipmentValue !== undefined && Array.isArray(shipmentDetails.products)) {
      const pricedItems = shipmentDetails.products.filter((sp) => Number(sp.unitPrice) > 0);
      if (pricedItems.length > 0) {
        const lineSum = pricedItems.reduce((acc, sp) => acc + Number(sp.quantity || 0) * Number(sp.unitPrice || 0), 0);
        if (Math.abs(lineSum - Number(shipmentValue)) > 0.01) {
          shipFindings.push(
            makeFinding({
              category: 'SHIPMENT_COMPLIANCE',
              severity: 'HIGH',
              description: `Declared shipment value (${shipmentValue} ${currency}) differs from shipment line items sum (${lineSum}).`,
              evidence: `declared=${shipmentValue}, lineSum=${lineSum}`,
              affectedTarget: label,
              recommendedAction: 'Reconcile declared invoice value and shipment line item prices.',
              verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
            })
          );
        }
      }
    }
    if (quantity !== null && quantity !== undefined && Array.isArray(shipmentDetails.products) && shipmentDetails.products.length > 0) {
      const shipQtySum = shipmentDetails.products.reduce((acc, sp) => acc + Number(sp.quantity || 0), 0);
      if (Math.abs(shipQtySum - Number(quantity)) > 0.01) {
        shipFindings.push(
          makeFinding({
            category: 'SHIPMENT_COMPLIANCE',
            severity: 'HIGH',
            description: `Specified quantity (${quantity}) mismatches shipment total quantity (${shipQtySum}).`,
            evidence: `inputQuantity=${quantity}, shipmentQuantity=${shipQtySum}`,
            affectedTarget: label,
            recommendedAction: 'Confirm shipment quantity allocation against Commercial Invoice.',
            verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
          })
        );
      }
    }
  } else {
    missingInformation.push('shipmentDetails');
  }

  if (!exporterInfo?.companyName && !exporterInfo?.name) missingInformation.push('exporterInformation');
  if (!importerInfo?.companyName && !importerInfo?.name) missingInformation.push('importerInformation');

  const allFindings = [...docFindings, ...prodFindings, ...destFindings, ...shipFindings];
  for (const f of allFindings) {
    if (['HIGH', 'CRITICAL'].includes(f.severity)) {
      riskIndicators.push(
        makeFinding({
          category: 'EXPORT_RISK',
          severity: f.severity,
          description: `Operational/customs delay risk: ${f.description}`,
          evidence: f.evidence,
          affectedTarget: f.affectedTarget,
          recommendedAction: f.recommendedAction,
          verificationStatus: f.verificationStatus,
          sourceName: f.source?.sourceName || null,
          sourceUrl: f.source?.sourceUrl || null,
          lastVerifiedDate: f.source?.lastVerifiedDate || null,
          applicableCountry: destinationCountry || null,
          applicableHsCode: hsCode || null
        })
      );
    }
  }

  const verifiedFindings = allFindings.filter((f) =>
    ['VERIFIED_REGULATORY_REQUIREMENT', 'DETERMINISTIC_TRANSACTION_CHECK'].includes(f.verificationStatus)
  );
  const recommendedActions = [...new Set([...allFindings, ...riskIndicators].map((i) => i.recommendedAction).filter(Boolean))];
  const uniqueMissing = [...new Set(missingInformation)];

  const hasHighOrCrit = [...allFindings, ...riskIndicators].some((f) => ['HIGH', 'CRITICAL'].includes(f.severity));
  let overallStatus = 'COMPLIANT_PENDING_FINAL_REVIEW';
  if (hasHighOrCrit) overallStatus = 'ACTION_REQUIRED';
  else if (verificationRequired.length > 0 || uniqueMissing.length > 0) overallStatus = 'VERIFICATION_REQUIRED';

  let complianceScore = null;
  let complianceScoreMethodology =
    'Withheld (VERIFICATION_REQUIRED): Compliance percentage is not computed when destination regulatory data, HS verification, or sanctions checks remain unverified.';
  if (hasVerifiedDest && verificationRequired.length === 0) {
    let penalty = 0;
    for (const f of verifiedFindings) {
      penalty += { CRITICAL: 25, HIGH: 15, MEDIUM: 7, LOW: 2 }[f.severity] || 0;
    }
    penalty += Math.min(20, uniqueMissing.length * 5);
    complianceScore = Math.max(0, 100 - penalty);
    complianceScoreMethodology =
      'Transparent deterministic deduction: starts at 100 when verified destination sources exist; deducts 25 per CRITICAL, 15 per HIGH, 7 per MEDIUM, 2 per LOW verified finding, and 5 per missing core input (max 20).';
  }

  return {
    overallStatus,
    executiveSummary: `Completed deterministic compliance fallback (${fallbackReason || 'AI_UNAVAILABLE'}): ${verifiedFindings.length} verified finding(s), ${uniqueMissing.length} missing input(s), ${verificationRequired.length} verification-required item(s).`,
    complianceScore,
    complianceScoreMethodology,
    verifiedFindings,
    documentFindings: docFindings,
    productFindings: prodFindings,
    destinationFindings: destFindings,
    shipmentFindings: shipFindings,
    riskIndicators,
    missingInformation: uniqueMissing,
    recommendedActions,
    verificationRequired,
    officialSources,
    sourceLastVerifiedAt: latestDates.length > 0 ? new Date(Math.max(...latestDates)).toISOString() : null,
    legalDisclaimer: COMPLIANCE_LEGAL_DISCLAIMER,
    provider: 'deterministic_fallback',
    model: null,
    usage: { provider: 'deterministic_fallback', model: null, inputTokens: 0, outputTokens: 0, totalTokens: 0, costKnown: false },
    fallbackUsed: true,
    fallbackReason: fallbackReason || 'AI_SERVICE_UNAVAILABLE'
  };
}

class ComplianceAndCountryService {
  async listCountries() {
    return countryComplianceProvider.listCountries();
  }

  async getCountryDetails(countryCodeOrName) {
    const res = await countryComplianceProvider.getByCountry(countryCodeOrName);
    if (!res.country) {
      throw ApiError.notFound(
        `Country intelligence profile for "${countryCodeOrName}" is unavailable (${res.status})`,
        res.status === DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE
          ? 'COMPLIANCE_PROVIDER_UNAVAILABLE'
          : 'COUNTRY_NOT_FOUND'
      );
    }
    return res;
  }

  async getCountryRequirements(countryCodeOrName) {
    const res = await countryComplianceProvider.getRequirementsByCountry(countryCodeOrName);
    if (!res.country && res.requirements.length === 0) {
      throw ApiError.notFound(
        `No compliance profile or requirements found for "${countryCodeOrName}"`,
        'COUNTRY_REQUIREMENTS_NOT_FOUND'
      );
    }
    return res;
  }

  async compareCountries(countryCodes = []) {
    const comparisons = [];
    for (const code of countryCodes) {
      const res = await countryComplianceProvider.getRequirementsByCountry(code);
      comparisons.push({
        requestedCountry: code,
        found: Boolean(res.country),
        status: res.status,
        countryProfile: res.country,
        requirementsCount: res.requirements.length,
        requirements: res.requirements
      });
    }
    return comparisons;
  }

  async assessCompliance({ companyId, userId, payload, requestMeta = {} }) {
    let product = null;
    let shipment = null;
    let hsCode = payload.hsCode || '';
    let hsCodeVerified = false;
    const missingInformation = [];
    const warnings = [];

    if (payload.productId) {
      product = await productRepository.findByIdForCompany(payload.productId, companyId);
      if (!product) throw ApiError.notFound('Product not found in this company', 'PRODUCT_NOT_FOUND');
      if (product.hsCodeReviewStatus === HS_REVIEW_STATUS.VERIFIED && product.selectedHsCode) {
        hsCode = hsCode || product.selectedHsCode;
        hsCodeVerified = true;
      } else {
        warnings.push(
          `Product "${product.productName}" HS code is not VERIFIED (${product.hsCodeReviewStatus}); HS-specific compliance rules are marked POTENTIALLY_APPLICABLE or REQUIRES_REVIEW.`
        );
      }
    }

    if (payload.shipmentId) {
      shipment = await shipmentRepository.findByIdForCompany(payload.shipmentId, companyId);
      if (!shipment) throw ApiError.notFound('Shipment not found in this company', 'SHIPMENT_NOT_FOUND');
    }

    const destCountry = payload.destinationCountry || shipment?.destinationCountry || '';
    if (!destCountry) {
      throw ApiError.unprocessable('Destination country is required', 'DESTINATION_COUNTRY_REQUIRED');
    }

    const start = Date.now();
    const lookup = await countryComplianceProvider.getRequirementsByCountry(destCountry);
    await recordProviderUsage({
      companyId,
      userId,
      module: 'COMPLIANCE_ASSESS',
      providerKey: 'COUNTRY_COMPLIANCE_PROVIDER',
      status: lookup.status,
      latencyMs: Date.now() - start
    });

    if (!hsCode) {
      missingInformation.push('Verified HS code is missing; product-specific tariff/certification checks are incomplete.');
    }

    const isOutdatedSource = [DATA_QUALITY_STATUS.STALE, DATA_QUALITY_STATUS.EXPIRED].includes(
      lookup.status
    );
    if (isOutdatedSource) {
      warnings.push(
        `Country compliance source data for ${destCountry} is ${lookup.status} and requires fresh confirmation.`
      );
    }

    const evaluated = [];
    if (!lookup.country && lookup.requirements.length === 0) {
      warnings.push(`No verified destination compliance records available for "${destCountry}".`);
      evaluated.push({
        requirementCode: 'COUNTRY_SOURCE_UNAVAILABLE',
        title: `Official compliance dataset unavailable for ${destCountry}`,
        category: 'CUSTOMS_AND_DECLARATION',
        description: 'No external regulatory feed or cached official profile is available for this destination country.',
        applicableCountry: destCountry,
        applicableHsCode: hsCode,
        verificationStatus: lookup.status,
        applicabilityStatus:
          lookup.status === DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE
            ? COMPLIANCE_STATUS.SOURCE_UNAVAILABLE
            : COMPLIANCE_STATUS.REQUIRES_REVIEW,
        recommendedAction: `Verify requirements directly via ${destCountry} national customs portal or a licensed customs broker.`
      });
    } else {
      for (const reqDoc of lookup.requirements) {
        let appStatus = COMPLIANCE_STATUS.APPLICABLE;
        const prefixes = reqDoc.hsPrefixes || [];

        if (reqDoc.expiryDate && new Date(reqDoc.expiryDate).getTime() < Date.now()) {
          appStatus = COMPLIANCE_STATUS.OUTDATED_INFORMATION;
        } else if (isOutdatedSource || reqDoc.verificationStatus === DATA_QUALITY_STATUS.STALE) {
          appStatus = COMPLIANCE_STATUS.OUTDATED_INFORMATION;
        } else if (prefixes.length > 0) {
          if (!hsCode) {
            appStatus = COMPLIANCE_STATUS.REQUIRES_REVIEW;
          } else if (prefixes.some((p) => String(hsCode).startsWith(p))) {
            appStatus = hsCodeVerified
              ? COMPLIANCE_STATUS.APPLICABLE
              : COMPLIANCE_STATUS.POTENTIALLY_APPLICABLE;
          } else {
            appStatus = COMPLIANCE_STATUS.NOT_APPLICABLE;
          }
        }

        evaluated.push({
          requirementCode: reqDoc.requirementCode,
          title: reqDoc.title,
          category: reqDoc.category,
          description: reqDoc.description,
          applicableCountry: reqDoc.countryName || destCountry,
          applicableHsCode: hsCode || '',
          applicabilityConditions: reqDoc.applicabilityConditions || [],
          requiredDocuments: reqDoc.requiredDocuments || [],
          responsibleAuthority: reqDoc.responsibleAuthority,
          officialSourceUrl: reqDoc.officialSourceUrl,
          sourcePublicationDate: reqDoc.sourcePublicationDate,
          lastVerifiedDate: reqDoc.lastVerifiedDate,
          effectiveDate: reqDoc.effectiveDate,
          expiryDate: reqDoc.expiryDate,
          verificationStatus: reqDoc.verificationStatus,
          applicabilityStatus: appStatus,
          recommendedAction:
            appStatus === COMPLIANCE_STATUS.NOT_APPLICABLE
              ? 'Not triggered by current HS prefix.'
              : `Confirm required documentation (${(reqDoc.requiredDocuments || []).join(', ') || 'see official guidance'}) with ${reqDoc.responsibleAuthority}.`
        });
      }
    }

    const assessmentNumber = await generateBusinessNumber({ companyId, prefix: 'CMP' });
    const hasReview =
      evaluated.some((r) =>
        [
          COMPLIANCE_STATUS.REQUIRES_REVIEW,
          COMPLIANCE_STATUS.SOURCE_UNAVAILABLE,
          COMPLIANCE_STATUS.OUTDATED_INFORMATION
        ].includes(r.applicabilityStatus)
      ) || missingInformation.length > 0;

    const assessment = await ComplianceAssessment.create({
      companyId,
      assessmentNumber,
      productId: product?._id || null,
      shipmentId: shipment?._id || null,
      originCountry: payload.originCountry || product?.countryOfOrigin || shipment?.originCountry || '',
      destinationCountry: lookup.country?.countryName || destCountry,
      destinationCountryCode: lookup.country?.countryCode || '',
      hsCodeUsed: hsCode,
      hsCodeVerified,
      requirements: evaluated,
      missingInformation,
      warnings,
      providerStatus: lookup.status,
      status: hasReview ? 'REQUIRES_REVIEW' : 'COMPLETED',
      requestedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.COMPLIANCE_ASSESSMENT_CREATED,
      resourceType: 'ComplianceAssessment',
      resourceId: assessment._id,
      metadata: {
        ...requestMeta,
        assessmentNumber,
        destinationCountry: assessment.destinationCountry,
        providerStatus: lookup.status
      }
    });

    return assessment;
  }

  async checkExportCompliance({ companyId, userId, payload, requestMeta = {} }) {
    let product = null;
    let shipment = null;
    let hsRecommendation = null;

    if (payload.productId) {
      product = await productRepository.findByIdForCompany(payload.productId, companyId);
      if (!product) throw ApiError.notFound('Product not found in this company', 'PRODUCT_NOT_FOUND');
    }

    if (payload.shipmentId) {
      shipment = await shipmentRepository.findByIdForCompany(payload.shipmentId, companyId);
      if (!shipment) throw ApiError.notFound('Shipment not found in this company', 'SHIPMENT_NOT_FOUND');
    }

    if (payload.hsRecommendationId) {
      hsRecommendation = await HSCodeRecommendation.findOne({
        _id: payload.hsRecommendationId,
        companyId
      })
        .lean()
        .exec();
      if (!hsRecommendation) {
        throw ApiError.notFound('HS code recommendation not found in this company', 'HS_RECOMMENDATION_NOT_FOUND');
      }
    }

    const explicitDocIds = [...new Set((payload.documentIds || []).map(String))];
    const docs = [];
    const seenDocIds = new Set();

    for (const docId of explicitDocIds) {
      const doc = await documentRepository.findByIdForCompany(docId, companyId);
      if (!doc || doc.status === DOCUMENT_STATUS.DELETED) {
        throw ApiError.notFound(`Document ${docId} not found in active company`, 'DOCUMENT_NOT_FOUND');
      }
      if (!seenDocIds.has(String(doc._id))) {
        seenDocIds.add(String(doc._id));
        docs.push(doc);
      }
    }

    if (shipment && explicitDocIds.length === 0) {
      const linkedDocs = await documentRepository.model
        .find({
          companyId,
          deletedAt: null,
          $or: [
            { entityType: 'SHIPMENT', entityId: shipment._id },
            { 'relatedEntities.entityType': 'SHIPMENT', 'relatedEntities.entityId': shipment._id }
          ]
        })
        .limit(15)
        .lean()
        .exec();
      for (const doc of linkedDocs) {
        if (!seenDocIds.has(String(doc._id))) {
          seenDocIds.add(String(doc._id));
          docs.push(doc);
        }
      }
    }

    const analyses = [];
    const seenAnalysisIds = new Set();
    for (const anlId of [...new Set((payload.documentAnalysisIds || []).map(String))]) {
      const anl = await documentAnalysisRepository.findByIdForCompany(anlId, companyId);
      if (!anl) {
        throw ApiError.notFound(`Document analysis ${anlId} not found in active company`, 'DOCUMENT_ANALYSIS_NOT_FOUND');
      }
      if (!seenAnalysisIds.has(String(anl._id))) {
        seenAnalysisIds.add(String(anl._id));
        analyses.push(anl);
      }
    }

    if (seenDocIds.size > 0 && analyses.length === 0) {
      const autoAnalyses = await DocumentAnalysis.find({
        companyId,
        deletedAt: null,
        status: 'COMPLETED',
        documentIds: { $in: [...seenDocIds] }
      })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean()
        .exec();
      for (const anl of autoAnalyses) {
        if (!seenAnalysisIds.has(String(anl._id))) {
          seenAnalysisIds.add(String(anl._id));
          analyses.push(anl);
        }
      }
    }

    const recHsCode = hsRecommendation?.selectedHsCode || hsRecommendation?.suggestedCodes?.[0]?.hsCode || hsRecommendation?.candidates?.[0]?.hsCode || '';
    const prodHsCode =
      payload.hsCode ||
      (product?.hsCodeReviewStatus === HS_REVIEW_STATUS.VERIFIED ? product.selectedHsCode : '') ||
      recHsCode ||
      product?.selectedHsCode ||
      shipment?.products?.[0]?.hsCode ||
      '';
    const hsCodeVerified = Boolean(
      product?.hsCodeReviewStatus === HS_REVIEW_STATUS.VERIFIED &&
        product?.selectedHsCode &&
        (!payload.hsCode || payload.hsCode === product.selectedHsCode)
    );

    const originCountry =
      payload.originCountry ||
      product?.countryOfOrigin ||
      shipment?.originCountry ||
      '';
    const destinationCountry =
      payload.destinationCountry ||
      shipment?.destinationCountry ||
      '';
    const incoterm = payload.incoterm || shipment?.incoterm || '';
    const currency = payload.currency || shipment?.currency || '';

    let lookup = { country: null, status: DATA_QUALITY_STATUS.DATA_NOT_AVAILABLE, requirements: [] };
    if (destinationCountry) {
      const start = Date.now();
      lookup = await countryComplianceProvider.getRequirementsByCountry(destinationCountry);
      await recordProviderUsage({
        companyId,
        userId,
        module: 'COMPLIANCE_CHECK_AI',
        providerKey: 'COUNTRY_COMPLIANCE_PROVIDER',
        status: lookup.status,
        latencyMs: Date.now() - start
      });
    }

    const mergedProduct = {
      productId: product ? String(product._id) : null,
      productName: payload.productDetails?.productName || product?.productName || shipment?.products?.[0]?.productName || '',
      description: payload.productDetails?.description || product?.description || '',
      hsCode: prodHsCode,
      hsCodeVerified,
      material: payload.productDetails?.material || product?.material || '',
      composition: payload.productDetails?.composition || product?.composition || '',
      intendedUse: payload.productDetails?.intendedUse || product?.intendedUse || '',
      specifications: payload.productDetails?.specifications || product?.productSpecifications || null,
      countryOfOrigin: originCountry
    };

    const exporterInfo = payload.exporterInfo || shipment?.exporterDetails || {};
    const importerInfo = payload.importerInfo || shipment?.importerDetails || {};
    const shipmentSummary = shipment
      ? {
          shipmentId: String(shipment._id),
          shipmentNumber: shipment.shipmentNumber,
          originCountry: shipment.originCountry,
          destinationCountry: shipment.destinationCountry,
          transportMode: shipment.transportMode,
          incoterm: shipment.incoterm,
          currency: shipment.currency,
          originPort: shipment.originPort,
          destinationPort: shipment.destinationPort,
          carrierName: shipment.carrierName,
          bookingReference: shipment.bookingReference,
          trackingReference: shipment.trackingReference,
          packageDetails: shipment.packageDetails,
          products: shipment.products
        }
      : null;

    const mappedDocs = docs.map((d) => ({
      documentId: String(d._id),
      documentNumber: d.documentNumber,
      category: d.category,
      title: d.documentTitle || d.originalFileName,
      status: d.status,
      malwareScanStatus: d.malwareScan?.status || 'UNKNOWN'
    }));

    const mappedAnalyses = analyses.map((a) => ({
      analysisId: String(a._id),
      analysisNumber: a.analysisNumber,
      severity: a.severity,
      documentTypes: a.documentTypes,
      missingFields: a.missingFields || [],
      inconsistencies: a.inconsistencies || []
    }));

    const aiPayload = {
      companyId: String(companyId),
      transactionId: payload.transactionId || (shipment ? shipment.shipmentNumber : ''),
      product: mergedProduct,
      hsRecommendation: hsRecommendation
        ? {
            recommendationNumber: hsRecommendation.recommendationNumber,
            verificationStatus: hsRecommendation.verificationStatus,
            suggestedCodes: hsRecommendation.suggestedCodes || []
          }
        : null,
      originCountry,
      destinationCountry,
      exporterInfo,
      importerInfo,
      shipmentDetails: shipmentSummary,
      incoterm,
      shipmentValue: payload.shipmentValue ?? null,
      currency,
      quantity: payload.quantity ?? null,
      documents: mappedDocs,
      documentAnalyses: mappedAnalyses,
      countryProfile: lookup.country || null,
      regulatoryRequirements: lookup.requirements || [],
      providerStatus: lookup.status
    };

    const aiRes = await getAiServiceClient().checkCompliance(aiPayload);
    const structured =
      aiRes.available && aiRes.data && aiRes.data.overallStatus
        ? aiRes.data
        : buildDeterministicComplianceFallback({
            ...aiPayload,
            fallbackReason: aiRes.status || 'AI_SERVICE_UNAVAILABLE'
          });

    const assessmentNumber = await generateBusinessNumber({ companyId, prefix: 'CMP' });
    const hasVerificationGap = (structured.verificationRequired || []).length > 0;

    const created = await ComplianceAssessment.create({
      companyId,
      assessmentNumber,
      assessmentType: 'INTELLIGENT_COMPLIANCE_CHECK',
      transactionId: aiPayload.transactionId,
      productId: product?._id || null,
      shipmentId: shipment?._id || null,
      hsRecommendationId: hsRecommendation?._id || null,
      documentIds: [...seenDocIds],
      documentAnalysisIds: [...seenAnalysisIds],
      originCountry,
      destinationCountry: lookup.country?.countryName || destinationCountry || '',
      destinationCountryCode: lookup.country?.countryCode || '',
      hsCodeUsed: prodHsCode,
      hsCodeVerified,
      overallStatus: structured.overallStatus,
      executiveSummary: structured.executiveSummary || '',
      complianceScore: structured.complianceScore ?? null,
      complianceScoreMethodology: structured.complianceScoreMethodology || '',
      verifiedFindings: structured.verifiedFindings || [],
      documentFindings: structured.documentFindings || [],
      productFindings: structured.productFindings || [],
      destinationFindings: structured.destinationFindings || [],
      shipmentFindings: structured.shipmentFindings || [],
      riskIndicators: structured.riskIndicators || [],
      missingInformation: structured.missingInformation || [],
      recommendedActions: structured.recommendedActions || [],
      verificationRequired: structured.verificationRequired || [],
      officialSources: structured.officialSources || [],
      sourceLastVerifiedAt: structured.sourceLastVerifiedAt ? new Date(structured.sourceLastVerifiedAt) : null,
      warnings: (structured.verificationRequired || []).map((v) => v.reason).filter(Boolean),
      providerStatus: lookup.status,
      provider: structured.provider || 'deterministic_compliance_engine',
      model: structured.model || null,
      usage: structured.usage || null,
      fallbackUsed: Boolean(structured.fallbackUsed),
      fallbackReason: structured.fallbackReason || null,
      status: hasVerificationGap || structured.overallStatus === 'ACTION_REQUIRED' ? 'REQUIRES_REVIEW' : 'COMPLETED',
      requestedBy: userId
    });

    // Record safe metadata only (no private document extracts or sensitive prompts)
    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.COMPLIANCE_ASSESSMENT_CREATED,
      resourceType: 'ComplianceAssessment',
      resourceId: created._id,
      metadata: {
        ...requestMeta,
        assessmentNumber,
        assessmentType: 'INTELLIGENT_COMPLIANCE_CHECK',
        destinationCountry: created.destinationCountry || null,
        overallStatus: created.overallStatus,
        verificationRequiredCount: (created.verificationRequired || []).length,
        provider: created.provider,
        fallbackUsed: created.fallbackUsed
      }
    });

    return {
      assessmentId: String(created._id),
      assessmentNumber: created.assessmentNumber,
      companyId: String(created.companyId),
      transactionId: created.transactionId || null,
      overallStatus: created.overallStatus,
      executiveSummary: created.executiveSummary,
      complianceScore: created.complianceScore,
      complianceScoreMethodology: created.complianceScoreMethodology,
      verifiedFindings: created.verifiedFindings,
      documentFindings: created.documentFindings,
      productFindings: created.productFindings,
      destinationFindings: created.destinationFindings,
      shipmentFindings: created.shipmentFindings,
      riskIndicators: created.riskIndicators,
      missingInformation: created.missingInformation,
      recommendedActions: created.recommendedActions,
      verificationRequired: created.verificationRequired,
      officialSources: created.officialSources,
      sourceLastVerifiedAt: created.sourceLastVerifiedAt,
      legalDisclaimer: created.legalDisclaimer,
      provider: created.provider,
      model: created.model,
      usage: created.usage,
      fallbackUsed: created.fallbackUsed,
      ...(created.fallbackReason ? { fallbackReason: created.fallbackReason } : {}),
      createdAt: created.createdAt
    };
  }

  async listAssessments({ companyId, query }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId };
    if (query.destinationCountry) filter.destinationCountry = new RegExp(query.destinationCountry, 'i');
    if (query.status) filter.status = query.status;

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      ComplianceAssessment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      ComplianceAssessment.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async getAssessmentById({ companyId, assessmentId }) {
    const doc = await ComplianceAssessment.findOne({ _id: assessmentId, companyId }).exec();
    if (!doc) throw ApiError.notFound('Compliance assessment not found', 'COMPLIANCE_ASSESSMENT_NOT_FOUND');
    return doc;
  }

  async listSources() {
    return IntelligenceSource.find().sort({ module: 1, sourceName: 1 }).lean().exec();
  }
}

export const complianceAndCountryService = new ComplianceAndCountryService();
