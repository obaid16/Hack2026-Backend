import { GENERATED_DOCUMENT_TYPE_META } from '../../../constants/documentGeneration.js';
import {
  EXTRACTION_REVIEW_DECISION,
  FIELD_REVIEW_STATUS
} from '../../../constants/processingStatuses.js';
import { HS_REVIEW_STATUS } from '../../../constants/statuses.js';
import { buyerRepository } from '../../../repositories/buyer.repository.js';
import { companyRepository } from '../../../repositories/company.repository.js';
import { documentProcessingRepository } from '../../../repositories/documentProcessing.repository.js';
import { orderRepository } from '../../../repositories/order.repository.js';
import { productRepository } from '../../../repositories/product.repository.js';
import { quotationRepository } from '../../../repositories/quotation.repository.js';
import { shipmentRepository } from '../../../repositories/shipment.repository.js';
import { ApiError } from '../../../utils/ApiError.js';
import { calculateDocumentFinancials } from '../../../utils/money.js';

const APPROVED_FIELD_STATUSES = new Set([
  FIELD_REVIEW_STATUS.ACCEPTED,
  FIELD_REVIEW_STATUS.EDITED,
  FIELD_REVIEW_STATUS.MANUAL
]);

function formatCompanyAddress(addr) {
  if (!addr) return '';
  return [addr.line1, addr.line2, addr.city, addr.state, addr.postalCode, addr.country]
    .filter(Boolean)
    .join(', ');
}

function formatBuyerAddress(buyer) {
  if (!buyer) return '';
  return [buyer.address, buyer.city, buyer.state, buyer.postalCode, buyer.country]
    .filter(Boolean)
    .join(', ');
}

/**
 * Extracts only human-approved fields from an APPROVED DocumentProcessing record.
 */
function extractApprovedFieldsMap(processing) {
  if (!processing) return { scalar: {}, lineItems: [] };

  if (processing.reviewDecision !== EXTRACTION_REVIEW_DECISION.APPROVED) {
    throw ApiError.unprocessable(
      `Referenced AI processing ${processing.processingNumber} has not been approved (decision: ${processing.reviewDecision}). Only approved extractions may be used.`,
      'EXTRACTION_NOT_APPROVED'
    );
  }

  const scalar = {};
  const lineItemMap = new Map();

  for (const field of processing.extractedFields || []) {
    if (!APPROVED_FIELD_STATUSES.has(field.reviewStatus)) {
      continue;
    }
    if (field.value === null || field.value === undefined || field.value === '') {
      continue;
    }

    if (field.lineItemIndex !== null && field.lineItemIndex !== undefined) {
      const bucket = lineItemMap.get(field.lineItemIndex) || {};
      const keyParts = field.fieldKey.split('.');
      const shortKey = keyParts[keyParts.length - 1];
      bucket[shortKey] = {
        value: field.value,
        fieldId: String(field._id),
        reviewStatus: field.reviewStatus
      };
      lineItemMap.set(field.lineItemIndex, bucket);
    } else {
      scalar[field.fieldKey] = {
        value: field.value,
        fieldId: String(field._id),
        reviewStatus: field.reviewStatus
      };
    }
  }

  const lineItems = [...lineItemMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, item]) => item);

  return { scalar, lineItems };
}

/**
 * Resolves verified business records and approved extractions into a canonical
 * generation payload with field provenance and deterministic financial calculation.
 */
export async function resolveDocumentSourceData({
  companyId,
  documentType,
  sourceEntityType,
  sourceEntityId,
  approvedProcessingId = null,
  manualOverrides = {},
  brandingOverrides = {},
  template = null
}) {
  const typeMeta = GENERATED_DOCUMENT_TYPE_META[documentType];
  if (!typeMeta) {
    throw ApiError.unprocessable(`Unsupported documentType "${documentType}"`, 'INVALID_DOCUMENT_TYPE');
  }

  if (!typeMeta.supportedSourceEntities.includes(sourceEntityType)) {
    throw ApiError.unprocessable(
      `${documentType} cannot be generated from ${sourceEntityType}. Allowed sources: ${typeMeta.supportedSourceEntities.join(', ')}`,
      'UNSUPPORTED_SOURCE_ENTITY'
    );
  }

  const company = await companyRepository.findById(companyId);
  if (!company) {
    throw ApiError.notFound('Company not found', 'COMPANY_NOT_FOUND');
  }

  let quotation = null;
  let order = null;
  let shipment = null;
  let buyer = null;
  let processing = null;

  if (sourceEntityType === 'QUOTATION') {
    quotation = await quotationRepository.findByIdForCompany(sourceEntityId, companyId);
    if (!quotation) throw ApiError.notFound('Source quotation not found', 'SOURCE_ENTITY_NOT_FOUND');
    buyer = await buyerRepository.findByIdForCompany(quotation.buyerId, companyId);
  } else if (sourceEntityType === 'ORDER') {
    order = await orderRepository.findByIdForCompany(sourceEntityId, companyId);
    if (!order) throw ApiError.notFound('Source order not found', 'SOURCE_ENTITY_NOT_FOUND');
    buyer = await buyerRepository.findByIdForCompany(order.buyerId, companyId);
    if (order.quotationId) {
      quotation = await quotationRepository.findByIdForCompany(order.quotationId, companyId);
    }
  } else if (sourceEntityType === 'SHIPMENT') {
    shipment = await shipmentRepository.findByIdForCompany(sourceEntityId, companyId);
    if (!shipment) throw ApiError.notFound('Source shipment not found', 'SOURCE_ENTITY_NOT_FOUND');
    buyer = await buyerRepository.findByIdForCompany(shipment.buyerId, companyId);
    if (shipment.orderId) {
      order = await orderRepository.findByIdForCompany(shipment.orderId, companyId);
      if (order?.quotationId) {
        quotation = await quotationRepository.findByIdForCompany(order.quotationId, companyId);
      }
    }
  } else if (sourceEntityType === 'DOCUMENT_PROCESSING') {
    processing = await documentProcessingRepository.findByIdForCompany(sourceEntityId, companyId);
    if (!processing) {
      throw ApiError.notFound('Source document processing record not found', 'SOURCE_ENTITY_NOT_FOUND');
    }
  }

  if (approvedProcessingId && sourceEntityType !== 'DOCUMENT_PROCESSING') {
    processing = await documentProcessingRepository.findByIdForCompany(
      approvedProcessingId,
      companyId
    );
    if (!processing) {
      throw ApiError.notFound('Referenced AI processing record not found', 'PROCESSING_NOT_FOUND');
    }
  }

  const approvedExt = extractApprovedFieldsMap(processing);
  const extScalar = approvedExt.scalar;
  const fieldMappings = [];
  const conflicts = [];

  const track = (fieldKey, value, sourceType, sourceModel, sourceId, sourceField) => {
    if (value !== undefined && value !== null && value !== '') {
      fieldMappings.push({
        fieldKey,
        value,
        sourceType,
        sourceModel,
        sourceId: sourceId ? String(sourceId) : null,
        sourceField
      });
    }
    return value;
  };

  // Detect currency conflict between order & shipment if both exist
  if (order?.currency && shipment?.currency && order.currency !== shipment.currency) {
    conflicts.push({
      field: 'currency',
      orderValue: order.currency,
      shipmentValue: shipment.currency,
      message: `Shipment currency (${shipment.currency}) conflicts with Order currency (${order.currency})`
    });
  }

  // Build exporter snapshot
  const exporter = {
    name: track('exporter.name', company.companyName, 'COMPANY_SETTINGS', 'Company', company._id, 'companyName'),
    address: track(
      'exporter.address',
      shipment?.exporterDetails?.address || formatCompanyAddress(company.companyAddress),
      shipment?.exporterDetails?.address ? 'BUSINESS_RECORD' : 'COMPANY_SETTINGS',
      shipment?.exporterDetails?.address ? 'Shipment' : 'Company',
      shipment?._id || company._id,
      'address'
    ),
    country: track('exporter.country', company.country, 'COMPANY_SETTINGS', 'Company', company._id, 'country'),
    taxId: company.businessIdentifiers?.taxId || '',
    iecCode: company.businessIdentifiers?.iecCode || '',
    registrationNumber: company.businessIdentifiers?.registrationNumber || '',
    eoriNumber: company.businessIdentifiers?.eoriNumber || ''
  };

  // Build buyer / importer snapshot
  const buyerSourceModel = buyer ? 'Buyer' : processing ? 'DocumentProcessing' : null;
  const buyerName =
    buyer?.companyName ||
    buyer?.buyerName ||
    shipment?.importerDetails?.companyName ||
    shipment?.importerDetails?.name ||
    extScalar.buyerName?.value ||
    '';
  const buyerAddress =
    formatBuyerAddress(buyer) ||
    shipment?.importerDetails?.address ||
    extScalar.buyerAddress?.value ||
    '';
  const buyerCountry =
    buyer?.country || shipment?.importerDetails?.country || extScalar.destinationCountry?.value || '';

  const importer = {
    name: track(
      'buyer.name',
      buyerName,
      buyer ? 'BUSINESS_RECORD' : extScalar.buyerName ? 'APPROVED_EXTRACTION' : 'BUSINESS_RECORD',
      buyerSourceModel,
      buyer?._id || processing?._id,
      'buyerName'
    ),
    contactName: buyer?.contactPerson?.name || buyer?.buyerName || '',
    address: track(
      'buyer.address',
      buyerAddress,
      buyer ? 'BUSINESS_RECORD' : 'APPROVED_EXTRACTION',
      buyerSourceModel,
      buyer?._id || processing?._id,
      'address'
    ),
    country: track(
      'buyer.country',
      buyerCountry,
      buyer ? 'BUSINESS_RECORD' : 'APPROVED_EXTRACTION',
      buyerSourceModel,
      buyer?._id || processing?._id,
      'country'
    ),
    email: buyer?.email || shipment?.importerDetails?.email || '',
    phone: buyer?.phone || shipment?.importerDetails?.phone || '',
    taxId: buyer?.taxIdentificationNumber || shipment?.importerDetails?.taxId || ''
  };

  // Collect line items & enrich ONLY verified product HS codes / origin / weights
  const rawItems =
    shipment?.products?.length
      ? shipment.products.map((p) => (p.toObject ? p.toObject() : p))
      : order?.lineItems?.length
        ? order.lineItems.map((li) => (li.toObject ? li.toObject() : li))
        : quotation?.lineItems?.length
          ? quotation.lineItems.map((li) => (li.toObject ? li.toObject() : li))
          : approvedExt.lineItems.map((extItem) => ({
              productName: extItem.productName?.value || extItem.productDescription?.value || '',
              sku: extItem.sku?.value || '',
              description: extItem.description?.value || '',
              hsCode: extItem.hsCode?.value || '',
              quantity: Number(extItem.quantity?.value || 0),
              unitOfMeasurement: extItem.unitOfMeasurement?.value || 'UNIT',
              unitPrice: extItem.unitPrice?.value !== undefined ? Number(extItem.unitPrice.value) : 0,
              netWeight: extItem.netWeight?.value !== undefined ? Number(extItem.netWeight.value) : null,
              grossWeight: extItem.grossWeight?.value !== undefined ? Number(extItem.grossWeight.value) : null
            }));

  const productIds = [...new Set(rawItems.map((i) => i.productId).filter(Boolean).map(String))];
  const productDocs = productIds.length
    ? await productRepository.findManyByIdsForCompany(companyId, productIds)
    : [];
  const productMap = new Map(productDocs.map((p) => [String(p._id), p]));

  const unverifiedHsWarnings = [];
  const normalizedItems = rawItems.map((item, idx) => {
    const prod = item.productId ? productMap.get(String(item.productId)) : null;

    // NEVER use Product.hsCodeCandidates; only use selectedHsCode when VERIFIED
    let verifiedHsCode = '';
    if (prod) {
      if (prod.hsCodeReviewStatus === HS_REVIEW_STATUS.VERIFIED && prod.selectedHsCode) {
        verifiedHsCode = prod.selectedHsCode;
        track(
          `lineItems[${idx}].hsCode`,
          verifiedHsCode,
          'BUSINESS_RECORD',
          'Product',
          prod._id,
          'selectedHsCode'
        );
      } else if (prod.hsCodeCandidates?.length > 0 || prod.selectedHsCode) {
        unverifiedHsWarnings.push(
          `Product "${prod.productName}" has an unverified HS code (${prod.hsCodeReviewStatus}); omitted from generated output.`
        );
      }
    } else if (item.hsCode && (order || quotation || shipment || processing)) {
      // Only carry explicit HS code from verified order/quotation/shipment or approved extraction
      verifiedHsCode = item.hsCode;
    }

    const orderMatch = order?.lineItems?.[idx];
    const unitPrice =
      item.unitPrice !== undefined && item.unitPrice !== null
        ? item.unitPrice
        : orderMatch?.unitPrice ?? 0;

    return {
      productId: item.productId || null,
      productName: item.productName || prod?.productName || '',
      sku: item.sku || prod?.SKU || '',
      description: item.description || prod?.description || '',
      hsCode: verifiedHsCode,
      countryOfOrigin: item.countryOfOrigin || prod?.countryOfOrigin || '',
      unitOfMeasurement: item.unitOfMeasurement || prod?.unitOfMeasurement || 'UNIT',
      quantity: item.quantity,
      unitPrice,
      discountType: item.discountType || 'NONE',
      discountValue: item.discountValue || 0,
      packageCount: item.packageCount ?? null,
      packageType: item.packageType || prod?.packagingDetails?.packagingType || '',
      netWeight: item.netWeight ?? prod?.weight?.netWeight ?? null,
      grossWeight: item.grossWeight ?? prod?.weight?.grossWeight ?? null,
      dimensions: item.dimensions || (prod?.dimensions?.length ? `${prod.dimensions.length}x${prod.dimensions.width}x${prod.dimensions.height} ${prod.dimensions.unit}` : '')
    };
  });

  const primaryCurrency =
    order?.currency ||
    quotation?.currency ||
    shipment?.currency ||
    extScalar.currency?.value ||
    '';

  const sourceSnapshot = {
    documentType,
    documentDate: new Date().toISOString().slice(0, 10),
    validityDate: quotation?.validUntil
      ? new Date(quotation.validUntil).toISOString().slice(0, 10)
      : extScalar.validityDate?.value || null,
    exporter,
    buyer: importer,
    consignee: {
      name: importer.name,
      address: importer.address,
      country: importer.country
    },
    notifyParty: '',
    references: {
      quotationNumber: quotation?.quotationNumber || null,
      orderNumber: order?.orderNumber || null,
      purchaseOrderNumber: order?.purchaseOrderNumber || extScalar.poNumber?.value || null,
      shipmentNumber: shipment?.shipmentNumber || null,
      invoiceReference: extScalar.invoiceNumber?.value || null,
      approvedProcessingNumber: processing?.processingNumber || null
    },
    tradeTerms: {
      currency: track(
        'currency',
        primaryCurrency,
        order || quotation || shipment ? 'BUSINESS_RECORD' : 'APPROVED_EXTRACTION',
        order ? 'Order' : quotation ? 'Quotation' : shipment ? 'Shipment' : 'DocumentProcessing',
        order?._id || quotation?._id || shipment?._id || processing?._id,
        'currency'
      ),
      incoterm:
        shipment?.incoterm ||
        order?.incoterm ||
        quotation?.incoterm ||
        extScalar.incoterm?.value ||
        '',
      paymentTerms:
        order?.paymentTerms || quotation?.paymentTerms || extScalar.paymentTerms?.value || '',
      deliveryTerms: order?.deliveryTerms || quotation?.deliveryTerms || ''
    },
    logistics: {
      originCountry:
        shipment?.originCountry ||
        normalizedItems.find((i) => i.countryOfOrigin)?.countryOfOrigin ||
        company.country ||
        '',
      destinationCountry:
        shipment?.destinationCountry || buyer?.country || extScalar.destinationCountry?.value || '',
      originPort: shipment?.originPort || '',
      destinationPort: shipment?.destinationPort || '',
      transportMode: shipment?.transportMode || '',
      carrierName: shipment?.carrierName || '',
      bookingReference: shipment?.bookingReference || '',
      containerNumber: shipment?.containerNumber || '',
      packageDetails: {
        totalPackages: shipment?.packageDetails?.totalPackages ?? null,
        packageType: shipment?.packageDetails?.packageType || '',
        totalNetWeight: shipment?.packageDetails?.totalNetWeight ?? null,
        totalGrossWeight: shipment?.packageDetails?.totalGrossWeight ?? null,
        weightUnit: shipment?.packageDetails?.weightUnit || 'KG',
        totalVolume: shipment?.packageDetails?.totalVolume ?? null,
        volumeUnit: shipment?.packageDetails?.volumeUnit || 'CBM',
        marksAndNumbers: shipment?.packageDetails?.marksAndNumbers || ''
      }
    },
    lineItems: normalizedItems,
    discount: order?.discount?.toObject
      ? order.discount.toObject()
      : quotation?.discount?.toObject
        ? quotation.discount.toObject()
        : { type: 'NONE', value: 0 },
    chargesBreakdown: {
      freightCharge: 0,
      insuranceCharge: 0,
      otherCharges: (order?.additionalCharges || quotation?.additionalCharges || []).map((c) =>
        c.toObject ? c.toObject() : c
      )
    },
    tax: order?.tax?.toObject
      ? order.tax.toObject()
      : quotation?.tax?.toObject
        ? quotation.tax.toObject()
        : { rate: 0, amount: 0 },
    declarationText:
      'We declare that this document shows the actual price and particulars of the goods described and that all particulars are true and correct.',
    issuingAuthorityPlaceholder:
      'For Official Chamber of Commerce / Issuing Authority Use Only (Unverified Draft)',
    notes: order?.notes || quotation?.notes || ''
  };

  // Merge manual overrides separately (without mutating sourceSnapshot)
  const effectiveData = applyManualOverrides(sourceSnapshot, manualOverrides, fieldMappings);

  // Deterministic financial calculation using decimal.js
  let financialSnapshot = null;
  if (effectiveData.lineItems.length > 0 && (typeMeta.requiresFinancials || effectiveData.lineItems.some((li) => li.unitPrice > 0))) {
    const additionalCharges = buildChargesList(effectiveData.chargesBreakdown);
    const calc = calculateDocumentFinancials({
      lineItems: effectiveData.lineItems,
      discount: effectiveData.discount,
      additionalCharges,
      tax: effectiveData.tax
    });

    effectiveData.lineItems = effectiveData.lineItems.map((orig, idx) => ({
      ...orig,
      ...calc.lineItems[idx]
    }));

    financialSnapshot = {
      currency: effectiveData.tradeTerms.currency || 'USD',
      subtotal: calc.subtotal,
      discount: calc.discount,
      freightCharge: Number(effectiveData.chargesBreakdown?.freightCharge || 0),
      insuranceCharge: Number(effectiveData.chargesBreakdown?.insuranceCharge || 0),
      otherCharges: effectiveData.chargesBreakdown?.otherCharges || [],
      additionalCharges: calc.additionalCharges,
      additionalChargesTotal: calc.additionalChargesTotal,
      tax: calc.tax,
      grandTotal: calc.totalAmount
    };
  }

  const brandingSnapshot = {
    companyName: company.companyName,
    logo: company.logo || null,
    address: formatCompanyAddress(company.companyAddress),
    country: company.country,
    primaryColor: brandingOverrides.primaryColor || template?.brandingDefaults?.primaryColor || '#0F2A4A',
    accentColor: brandingOverrides.accentColor || template?.brandingDefaults?.accentColor || '#1E6091',
    contactEmail: brandingOverrides.contactEmail || template?.brandingDefaults?.contactEmail || '',
    contactPhone: brandingOverrides.contactPhone || template?.brandingDefaults?.contactPhone || '',
    website: brandingOverrides.website || template?.brandingDefaults?.website || '',
    footerText:
      brandingOverrides.footerText ||
      template?.brandingDefaults?.footerText ||
      `${company.companyName} — Export Operations Document`
  };

  const relatedEntities = [];
  if (buyer) relatedEntities.push({ entityType: 'BUYER', entityId: buyer._id });
  if (quotation) relatedEntities.push({ entityType: 'QUOTATION', entityId: quotation._id });
  if (order) relatedEntities.push({ entityType: 'ORDER', entityId: order._id });
  if (shipment) relatedEntities.push({ entityType: 'SHIPMENT', entityId: shipment._id });
  if (processing) relatedEntities.push({ entityType: 'DOCUMENT_PROCESSING', entityId: processing._id });

  return {
    company,
    brandingSnapshot,
    sourceSnapshot,
    effectiveData,
    financialSnapshot,
    fieldMappings,
    conflicts,
    unverifiedHsWarnings,
    relatedEntities
  };
}

function buildChargesList(chargesBreakdown = {}) {
  const charges = [];
  if (Number(chargesBreakdown.freightCharge || 0) > 0) {
    charges.push({ label: 'Freight Charges', amount: Number(chargesBreakdown.freightCharge) });
  }
  if (Number(chargesBreakdown.insuranceCharge || 0) > 0) {
    charges.push({ label: 'Insurance Charges', amount: Number(chargesBreakdown.insuranceCharge) });
  }
  for (const extra of chargesBreakdown.otherCharges || []) {
    charges.push({ label: extra.label, amount: Number(extra.amount) });
  }
  return charges;
}

export function applyManualOverrides(sourceSnapshot, manualOverrides = {}, fieldMappings = []) {
  const cloned = structuredClone(sourceSnapshot);
  if (!manualOverrides || typeof manualOverrides !== 'object') {
    return cloned;
  }

  const mergeSection = (sectionName) => {
    if (manualOverrides[sectionName] && typeof manualOverrides[sectionName] === 'object') {
      cloned[sectionName] = { ...cloned[sectionName], ...manualOverrides[sectionName] };
      for (const [k, v] of Object.entries(manualOverrides[sectionName])) {
        fieldMappings.push({
          fieldKey: `${sectionName}.${k}`,
          value: v,
          sourceType: 'MANUAL_INPUT',
          sourceModel: null,
          sourceId: null,
          sourceField: k
        });
      }
    }
  };

  mergeSection('exporter');
  mergeSection('buyer');
  mergeSection('consignee');
  mergeSection('references');
  mergeSection('tradeTerms');

  if (manualOverrides.logistics) {
    const { packageDetails, ...restLog } = manualOverrides.logistics;
    cloned.logistics = {
      ...cloned.logistics,
      ...restLog,
      packageDetails: {
        ...cloned.logistics.packageDetails,
        ...(packageDetails || {})
      }
    };
  }

  if (manualOverrides.chargesBreakdown) {
    cloned.chargesBreakdown = {
      ...cloned.chargesBreakdown,
      ...manualOverrides.chargesBreakdown
    };
  }

  for (const scalar of [
    'documentDate',
    'validityDate',
    'notifyParty',
    'declarationText',
    'issuingAuthorityPlaceholder',
    'notes',
    'discount',
    'tax'
  ]) {
    if (manualOverrides[scalar] !== undefined) {
      cloned[scalar] = manualOverrides[scalar];
      fieldMappings.push({
        fieldKey: scalar,
        value: manualOverrides[scalar],
        sourceType: 'MANUAL_INPUT',
        sourceModel: null,
        sourceId: null,
        sourceField: scalar
      });
    }
  }

  if (Array.isArray(manualOverrides.lineItems)) {
    cloned.lineItems = manualOverrides.lineItems;
    fieldMappings.push({
      fieldKey: 'lineItems',
      value: `${manualOverrides.lineItems.length} item(s)`,
      sourceType: 'MANUAL_INPUT',
      sourceModel: null,
      sourceId: null,
      sourceField: 'lineItems'
    });
  }

  return cloned;
}
