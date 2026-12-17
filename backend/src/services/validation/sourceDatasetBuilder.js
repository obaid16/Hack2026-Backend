import mongoose from 'mongoose';
import { GENERATED_DOCUMENT_TYPES, GENERATION_STATUS } from '../../constants/documentGeneration.js';
import {
  EXTRACTION_REVIEW_DECISION,
  FIELD_REVIEW_STATUS
} from '../../constants/processingStatuses.js';
import { HS_REVIEW_STATUS } from '../../constants/statuses.js';
import { companyRepository } from '../../repositories/company.repository.js';
import { buyerRepository } from '../../repositories/buyer.repository.js';
import { documentRepository } from '../../repositories/document.repository.js';
import { documentProcessingRepository } from '../../repositories/documentProcessing.repository.js';
import { generatedDocumentRepository } from '../../repositories/generatedDocument.repository.js';
import { orderRepository } from '../../repositories/order.repository.js';
import { productRepository } from '../../repositories/product.repository.js';
import { quotationRepository } from '../../repositories/quotation.repository.js';
import { shipmentRepository } from '../../repositories/shipment.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { calculateDocumentFinancials } from '../../utils/money.js';

const APPROVED_FIELD_STATUSES = new Set([
  FIELD_REVIEW_STATUS.ACCEPTED,
  FIELD_REVIEW_STATUS.EDITED,
  FIELD_REVIEW_STATUS.MANUAL
]);

function formatAddress(addr) {
  if (!addr) return '';
  if (typeof addr === 'string') return addr;
  return [addr.line1, addr.line2, addr.city, addr.state, addr.postalCode, addr.country]
    .filter(Boolean)
    .join(', ');
}

function extractIdStr(val) {
  if (!val) return null;
  if (typeof val === 'string') return mongoose.Types.ObjectId.isValid(val) ? val : null;
  if (val instanceof mongoose.Types.ObjectId) return String(val);
  if (typeof val === 'object' && val._id) return extractIdStr(val._id);
  const str = String(val);
  return mongoose.Types.ObjectId.isValid(str) ? str : null;
}

function buildGeneratedSourceRole(genDoc, exporterFallback) {
  const eff = genDoc.effectiveData || {};
  const fin = genDoc.financialSnapshot || {};
  const isApproved = genDoc.status === GENERATION_STATUS.APPROVED;
  return {
    role: genDoc.documentType,
    meta: {
      sourceType: 'GENERATED_DOCUMENT',
      label: `${genDoc.documentType} (${genDoc.generatedDocumentNumber} v${genDoc.generationVersion})`,
      entityType: 'GENERATED_DOCUMENT',
      entityId: String(genDoc._id),
      documentId: genDoc.renderedFileDocumentId ? String(genDoc.renderedFileDocumentId) : null,
      documentVersionId: null,
      documentNumber: genDoc.generatedDocumentNumber,
      versionNumber: genDoc.generationVersion,
      approvalStatus: isApproved ? 'APPROVED' : genDoc.status,
      updatedAt: genDoc.updatedAt || genDoc.createdAt
    },
    data: {
      buyer: {
        name: eff.buyer?.name || '',
        address: eff.buyer?.address || '',
        country: eff.buyer?.country || ''
      },
      seller: {
        name: eff.exporter?.name || exporterFallback?.name || '',
        address: eff.exporter?.address || exporterFallback?.address || '',
        country: eff.exporter?.country || exporterFallback?.country || ''
      },
      consignee: {
        name: eff.consignee?.name || eff.buyer?.name || '',
        address: eff.consignee?.address || eff.buyer?.address || '',
        country: eff.consignee?.country || eff.buyer?.country || ''
      },
      references: {
        quotationNumber: eff.references?.quotationNumber || '',
        orderNumber: eff.references?.orderNumber || '',
        purchaseOrderNumber: eff.references?.purchaseOrderNumber || '',
        shipmentNumber: eff.references?.shipmentNumber || '',
        invoiceNumber:
          genDoc.documentType === GENERATED_DOCUMENT_TYPES.COMMERCIAL_INVOICE ||
          genDoc.documentType === GENERATED_DOCUMENT_TYPES.PROFORMA_INVOICE
            ? genDoc.generatedDocumentNumber
            : eff.references?.invoiceReference || '',
        invoiceReference: eff.references?.invoiceReference || ''
      },
      tradeTerms: {
        currency: fin.currency || eff.tradeTerms?.currency || '',
        incoterm: eff.tradeTerms?.incoterm || '',
        paymentTerms: eff.tradeTerms?.paymentTerms || '',
        deliveryTerms: eff.tradeTerms?.deliveryTerms || ''
      },
      dates: {
        documentDate: eff.documentDate || null,
        deliveryDate: eff.tradeTerms?.deliveryDate || null,
        validityDate: eff.validityDate || null
      },
      logistics: {
        originCountry: eff.logistics?.originCountry || '',
        destinationCountry: eff.logistics?.destinationCountry || '',
        originPort: eff.logistics?.originPort || '',
        destinationPort: eff.logistics?.destinationPort || '',
        packageDetails: {
          totalPackages: eff.logistics?.packageDetails?.totalPackages ?? null,
          packageType: eff.logistics?.packageDetails?.packageType || '',
          totalNetWeight: eff.logistics?.packageDetails?.totalNetWeight ?? null,
          totalGrossWeight: eff.logistics?.packageDetails?.totalGrossWeight ?? null,
          weightUnit: eff.logistics?.packageDetails?.weightUnit || '',
          marksAndNumbers: eff.logistics?.packageDetails?.marksAndNumbers || ''
        }
      },
      financials: {
        subtotal: fin.subtotal ?? null,
        discountAmount: fin.discount?.amount ?? 0,
        additionalChargesTotal: fin.additionalChargesTotal ?? 0,
        taxAmount: fin.tax?.amount ?? 0,
        grandTotal: fin.grandTotal ?? null
      },
      lineItems: (eff.lineItems || []).map((li) => ({
        productId: extractIdStr(li.productId),
        productName: li.productName || '',
        sku: li.sku || '',
        description: li.description || '',
        hsCode: li.hsCode || '',
        countryOfOrigin: li.countryOfOrigin || '',
        quantity: li.quantity ?? 0,
        unitOfMeasurement: li.unitOfMeasurement || '',
        unitPrice: li.unitPrice ?? null,
        lineTotal: li.lineTotal ?? null,
        packageCount: li.packageCount ?? null,
        netWeight: li.netWeight ?? null,
        grossWeight: li.grossWeight ?? null
      }))
    },
    fieldEvidence: {}
  };
}

function buildApprovedExtractionRole(proc, targetRole, exporterFallback) {
  const scalar = {};
  const fieldEvidence = {};
  const lineItemMap = new Map();

  for (const field of proc.extractedFields || []) {
    const isApprovedField = APPROVED_FIELD_STATUSES.has(field.reviewStatus);
    if (!isApprovedField) continue;
    if (field.value === null || field.value === undefined || field.value === '') continue;

    if (field.lineItemIndex !== null && field.lineItemIndex !== undefined) {
      const bucket = lineItemMap.get(field.lineItemIndex) || {};
      const parts = String(field.fieldKey).split('.');
      const shortKey = parts[parts.length - 1];
      bucket[shortKey] = field.value;
      lineItemMap.set(field.lineItemIndex, bucket);
      fieldEvidence[`lineItems[${field.lineItemIndex}].${shortKey}`] = {
        page: field.source?.page || null,
        evidenceText: field.source?.evidenceText || ''
      };
    } else {
      scalar[field.fieldKey] = field.value;
      fieldEvidence[field.fieldKey] = {
        page: field.source?.page || null,
        evidenceText: field.source?.evidenceText || ''
      };
    }
  }

  const lineItems = [...lineItemMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, item]) => {
      const qty = item.quantity !== undefined ? Number(item.quantity) : 0;
      const unitPrice = item.unitPrice !== undefined ? Number(item.unitPrice) : null;
      const lineTotal =
        item.lineTotal !== undefined
          ? Number(item.lineTotal)
          : unitPrice !== null
            ? qty * unitPrice
            : null;
      return {
        productId: null,
        productName: item.productName || item.productDescription || item.description || '',
        sku: item.sku || '',
        description: item.description || item.productDescription || '',
        hsCode: item.hsCode || '',
        countryOfOrigin: item.countryOfOrigin || '',
        quantity: qty,
        unitOfMeasurement: item.unitOfMeasurement || item.unit || '',
        unitPrice,
        lineTotal,
        packageCount: item.packageCount !== undefined ? Number(item.packageCount) : null,
        netWeight: item.netWeight !== undefined ? Number(item.netWeight) : null,
        grossWeight: item.grossWeight !== undefined ? Number(item.grossWeight) : null
      };
    });

  const subtotalVal =
    scalar.subtotal !== undefined
      ? Number(scalar.subtotal)
      : lineItems.length > 0 && lineItems.every((l) => l.unitPrice !== null)
        ? calculateDocumentFinancials({ lineItems }).subtotal
        : null;
  const grandTotalVal =
    scalar.totalAmount !== undefined
      ? Number(scalar.totalAmount)
      : scalar.grandTotal !== undefined
        ? Number(scalar.grandTotal)
        : subtotalVal;

  return {
    role: targetRole,
    meta: {
      sourceType: 'APPROVED_EXTRACTION',
      label: `${targetRole} Extraction (${proc.processingNumber})`,
      entityType: 'DOCUMENT_PROCESSING',
      entityId: String(proc._id),
      documentId: String(proc.documentId),
      documentVersionId: String(proc.documentVersionId),
      documentNumber: proc.processingNumber,
      versionNumber: 1,
      approvalStatus: 'APPROVED',
      updatedAt: proc.reviewedAt || proc.updatedAt
    },
    data: {
      buyer: {
        name: scalar.buyerName || '',
        address: scalar.buyerAddress || '',
        country: scalar.destinationCountry || ''
      },
      seller: {
        name: scalar.sellerName || scalar.exporterName || exporterFallback?.name || '',
        address: scalar.sellerAddress || scalar.exporterAddress || '',
        country: scalar.originCountry || ''
      },
      consignee: {
        name: scalar.consigneeName || scalar.buyerName || '',
        address: scalar.consigneeAddress || scalar.buyerAddress || '',
        country: scalar.destinationCountry || ''
      },
      references: {
        purchaseOrderNumber: scalar.poNumber || '',
        invoiceNumber: scalar.invoiceNumber || '',
        invoiceReference: scalar.invoiceReference || ''
      },
      tradeTerms: {
        currency: scalar.currency || '',
        incoterm: scalar.incoterm || '',
        paymentTerms: scalar.paymentTerms || '',
        deliveryTerms: scalar.deliveryTerms || ''
      },
      dates: {
        documentDate: scalar.poDate || scalar.invoiceDate || scalar.date || null,
        deliveryDate: scalar.deliveryDate || null,
        validityDate: scalar.validityDate || null
      },
      logistics: {
        originCountry: scalar.originCountry || '',
        destinationCountry: scalar.destinationCountry || '',
        packageDetails: {
          totalPackages: scalar.totalPackages !== undefined ? Number(scalar.totalPackages) : null,
          packageType: scalar.packageType || '',
          totalNetWeight: scalar.totalNetWeight !== undefined ? Number(scalar.totalNetWeight) : null,
          totalGrossWeight: scalar.totalGrossWeight !== undefined ? Number(scalar.totalGrossWeight) : null,
          weightUnit: scalar.weightUnit || '',
          marksAndNumbers: scalar.shippingMarks || ''
        }
      },
      financials: {
        subtotal: subtotalVal,
        discountAmount: scalar.discountAmount !== undefined ? Number(scalar.discountAmount) : 0,
        additionalChargesTotal: scalar.chargesTotal !== undefined ? Number(scalar.chargesTotal) : 0,
        taxAmount: scalar.taxAmount !== undefined ? Number(scalar.taxAmount) : 0,
        grandTotal: grandTotalVal
      },
      lineItems
    },
    fieldEvidence
  };
}

function buildOrderRole(order, buyer, exporter, roleName = 'ORDER', labelPrefix = 'Order') {
  const fin = calculateDocumentFinancials({
    lineItems: order.lineItems || [],
    discount: order.discount,
    additionalCharges: order.additionalCharges || [],
    tax: order.tax
  });

  return {
    role: roleName,
    meta: {
      sourceType: 'BUSINESS_RECORD',
      label: `${labelPrefix} (${order.orderNumber}${order.purchaseOrderNumber ? ` / PO ${order.purchaseOrderNumber}` : ''})`,
      entityType: 'ORDER',
      entityId: String(order._id),
      documentId: order.purchaseOrderFileId ? String(order.purchaseOrderFileId) : null,
      documentVersionId: null,
      documentNumber: order.purchaseOrderNumber || order.orderNumber,
      versionNumber: 1,
      approvalStatus: ['DRAFT', 'CANCELLED'].includes(order.orderStatus) ? order.orderStatus : 'CONFIRMED',
      updatedAt: order.updatedAt || order.createdAt
    },
    data: {
      buyer: {
        name: buyer?.companyName || buyer?.buyerName || '',
        address: formatAddress(buyer),
        country: buyer?.country || ''
      },
      seller: exporter,
      consignee: {
        name: buyer?.companyName || buyer?.buyerName || '',
        address: formatAddress(buyer),
        country: buyer?.country || ''
      },
      references: {
        orderNumber: order.orderNumber || '',
        purchaseOrderNumber: order.purchaseOrderNumber || ''
      },
      tradeTerms: {
        currency: order.currency || '',
        incoterm: order.incoterm || '',
        paymentTerms: order.paymentTerms || '',
        deliveryTerms: order.deliveryTerms || ''
      },
      dates: {
        documentDate: order.purchaseOrderDate || order.createdAt,
        deliveryDate: order.requestedDeliveryDate || null
      },
      logistics: {
        originCountry: exporter.country || '',
        destinationCountry: buyer?.country || '',
        packageDetails: {}
      },
      financials: {
        subtotal: fin.subtotal,
        discountAmount: fin.discount.amount,
        additionalChargesTotal: fin.additionalChargesTotal,
        taxAmount: fin.tax.amount,
        grandTotal: fin.totalAmount
      },
      lineItems: (order.lineItems || []).map((li, idx) => ({
        productId: extractIdStr(li.productId),
        productName: li.productName || '',
        sku: li.sku || '',
        description: li.description || '',
        hsCode: li.hsCode || '',
        countryOfOrigin: li.countryOfOrigin || '',
        quantity: li.quantity ?? 0,
        unitOfMeasurement: li.unitOfMeasurement || '',
        unitPrice: li.unitPrice ?? 0,
        lineTotal: fin.lineItems[idx]?.lineTotal ?? 0
      }))
    },
    fieldEvidence: {}
  };
}

function buildShipmentRole(shipment, buyer, exporter) {
  return {
    role: 'SHIPMENT',
    meta: {
      sourceType: 'BUSINESS_RECORD',
      label: `Shipment (${shipment.shipmentNumber})`,
      entityType: 'SHIPMENT',
      entityId: String(shipment._id),
      documentId: null,
      documentVersionId: null,
      documentNumber: shipment.shipmentNumber,
      versionNumber: 1,
      approvalStatus: shipment.shipmentStatus,
      updatedAt: shipment.updatedAt || shipment.createdAt
    },
    data: {
      buyer: {
        name: shipment.importerDetails?.companyName || shipment.importerDetails?.name || buyer?.companyName || buyer?.buyerName || '',
        address: shipment.importerDetails?.address || formatAddress(buyer),
        country: shipment.importerDetails?.country || shipment.destinationCountry || buyer?.country || ''
      },
      seller: {
        name: shipment.exporterDetails?.companyName || shipment.exporterDetails?.name || exporter.name,
        address: shipment.exporterDetails?.address || exporter.address,
        country: shipment.originCountry || exporter.country
      },
      consignee: {
        name: shipment.importerDetails?.companyName || shipment.importerDetails?.name || buyer?.companyName || buyer?.buyerName || '',
        address: shipment.importerDetails?.address || formatAddress(buyer),
        country: shipment.destinationCountry || buyer?.country || ''
      },
      references: {
        shipmentNumber: shipment.shipmentNumber,
        bookingReference: shipment.bookingReference || ''
      },
      tradeTerms: {
        currency: shipment.currency || '',
        incoterm: shipment.incoterm || ''
      },
      dates: {
        documentDate: shipment.shipmentDate || shipment.createdAt,
        deliveryDate: shipment.expectedArrivalDate || shipment.expectedDepartureDate || null
      },
      logistics: {
        originCountry: shipment.originCountry || '',
        destinationCountry: shipment.destinationCountry || '',
        originPort: shipment.originPort || '',
        destinationPort: shipment.destinationPort || '',
        packageDetails: {
          totalPackages: shipment.packageDetails?.totalPackages ?? null,
          packageType: shipment.packageDetails?.packageType || '',
          totalNetWeight: shipment.packageDetails?.totalNetWeight ?? null,
          totalGrossWeight: shipment.packageDetails?.totalGrossWeight ?? null,
          weightUnit: shipment.packageDetails?.weightUnit || '',
          marksAndNumbers: shipment.packageDetails?.marksAndNumbers || ''
        }
      },
      financials: {},
      lineItems: (shipment.products || []).map((p) => ({
        productId: extractIdStr(p.productId),
        productName: p.productName || '',
        sku: p.sku || '',
        description: p.description || '',
        hsCode: p.hsCode || '',
        countryOfOrigin: p.countryOfOrigin || shipment.originCountry || '',
        quantity: p.quantity ?? 0,
        unitOfMeasurement: p.unitOfMeasurement || '',
        unitPrice: p.unitPrice ?? null,
        lineTotal: null,
        packageCount: p.packageCount ?? null,
        netWeight: p.netWeight ?? null,
        grossWeight: p.grossWeight ?? null
      }))
    },
    fieldEvidence: {}
  };
}

/**
 * Resolves all participating company-scoped records, generated documents, and
 * approved AI extractions strictly inside companyId for deterministic validation.
 */
export async function buildValidationDataset({
  companyId,
  sourceEntityType,
  sourceEntityId,
  explicitSourceIds = {}
}) {
  const company = await companyRepository.findById(companyId);
  if (!company) {
    throw ApiError.notFound('Company not found', 'COMPANY_NOT_FOUND');
  }

  const exporter = {
    name: company.companyName || '',
    address: formatAddress(company.companyAddress),
    country: company.country || ''
  };

  let order = null;
  let shipment = null;
  let quotation = null;
  let buyer = null;
  let anchorDoc = null;
  let anchorGenDoc = null;

  if (sourceEntityType === 'ORDER') {
    order = await orderRepository.findByIdForCompany(sourceEntityId, companyId);
    if (!order) throw ApiError.notFound('Order not found in this company', 'ORDER_NOT_FOUND');
  } else if (sourceEntityType === 'SHIPMENT') {
    shipment = await shipmentRepository.findByIdForCompany(sourceEntityId, companyId);
    if (!shipment) throw ApiError.notFound('Shipment not found in this company', 'SHIPMENT_NOT_FOUND');
    if (shipment.orderId) {
      order = await orderRepository.findByIdForCompany(shipment.orderId, companyId);
    }
  } else if (sourceEntityType === 'QUOTATION') {
    quotation = await quotationRepository.findByIdForCompany(sourceEntityId, companyId);
    if (!quotation) throw ApiError.notFound('Quotation not found in this company', 'QUOTATION_NOT_FOUND');
  } else if (sourceEntityType === 'DOCUMENT') {
    anchorDoc = await documentRepository.findByIdForCompany(sourceEntityId, companyId);
    if (!anchorDoc) throw ApiError.notFound('Document not found in this company', 'DOCUMENT_NOT_FOUND');
    if (anchorDoc.entityType === 'ORDER') {
      order = await orderRepository.findByIdForCompany(anchorDoc.entityId, companyId);
    } else if (anchorDoc.entityType === 'SHIPMENT') {
      shipment = await shipmentRepository.findByIdForCompany(anchorDoc.entityId, companyId);
      if (shipment?.orderId) {
        order = await orderRepository.findByIdForCompany(shipment.orderId, companyId);
      }
    } else if (anchorDoc.entityType === 'QUOTATION') {
      quotation = await quotationRepository.findByIdForCompany(anchorDoc.entityId, companyId);
    }
  } else if (sourceEntityType === 'GENERATED_DOCUMENT') {
    anchorGenDoc = await generatedDocumentRepository.findByIdForCompany(sourceEntityId, companyId);
    if (!anchorGenDoc) {
      throw ApiError.notFound('Generated document not found in this company', 'GENERATED_DOCUMENT_NOT_FOUND');
    }
    if (anchorGenDoc.sourceEntityType === 'ORDER') {
      order = await orderRepository.findByIdForCompany(anchorGenDoc.sourceEntityId, companyId);
    } else if (anchorGenDoc.sourceEntityType === 'SHIPMENT') {
      shipment = await shipmentRepository.findByIdForCompany(anchorGenDoc.sourceEntityId, companyId);
      if (shipment?.orderId) {
        order = await orderRepository.findByIdForCompany(shipment.orderId, companyId);
      }
    } else if (anchorGenDoc.sourceEntityType === 'QUOTATION') {
      quotation = await quotationRepository.findByIdForCompany(anchorGenDoc.sourceEntityId, companyId);
    }
  }

  // Cross-discover linked shipment / quotation / buyer
  if (order && !shipment) {
    shipment = await shipmentRepository.findOneForCompany(companyId, { orderId: order._id });
  }
  if (order?.quotationId && !quotation) {
    quotation = await quotationRepository.findByIdForCompany(order.quotationId, companyId);
  }
  const buyerId = shipment?.buyerId || order?.buyerId || quotation?.buyerId;
  if (buyerId) {
    buyer = await buyerRepository.findByIdForCompany(buyerId, companyId);
  }

  // Validate any explicit cross-document references belong to this company
  const explicitGenDocs = [];
  for (const gid of explicitSourceIds.generatedDocumentIds || []) {
    const gdoc = await generatedDocumentRepository.findByIdForCompany(gid, companyId);
    if (!gdoc) {
      throw ApiError.notFound(
        `Referenced generated document ${gid} does not exist in this company`,
        'GENERATED_DOCUMENT_NOT_FOUND'
      );
    }
    explicitGenDocs.push(gdoc);
  }

  const explicitDocs = [];
  for (const did of explicitSourceIds.documentIds || []) {
    const doc = await documentRepository.findByIdForCompany(did, companyId);
    if (!doc) {
      throw ApiError.notFound(
        `Referenced document ${did} does not exist in this company`,
        'DOCUMENT_NOT_FOUND'
      );
    }
    explicitDocs.push(doc);
  }

  const explicitProcessings = [];
  for (const pid of explicitSourceIds.processingIds || []) {
    const proc = await documentProcessingRepository.findByIdForCompany(pid, companyId);
    if (!proc) {
      throw ApiError.notFound(
        `Referenced document processing ${pid} does not exist in this company`,
        'DOCUMENT_PROCESSING_NOT_FOUND'
      );
    }
    explicitProcessings.push(proc);
  }

  // Auto-discover generated documents for Order/Shipment/Quotation
  const entityIds = [order?._id, shipment?._id, quotation?._id].filter(Boolean);
  const discoveredGenDocs = entityIds.length
    ? await generatedDocumentRepository.model
        .find({
          companyId,
          deletedAt: null,
          status: {
            $nin: [GENERATION_STATUS.SUPERSEDED, GENERATION_STATUS.FAILED, GENERATION_STATUS.CANCELLED, GENERATION_STATUS.ARCHIVED]
          },
          $or: [
            { sourceEntityId: { $in: entityIds } },
            { 'relatedEntities.entityId': { $in: entityIds } }
          ]
        })
        .sort({ generationVersion: -1, createdAt: -1 })
        .exec()
    : [];

  const allGenDocs = [...explicitGenDocs, ...(anchorGenDoc ? [anchorGenDoc] : []), ...discoveredGenDocs];

  // Auto-discover Phase 3 documents for entities
  const discoveredDocs = entityIds.length
    ? await documentRepository.model
        .find({
          companyId,
          deletedAt: null,
          status: { $nin: ['DELETED', 'FAILED', 'ARCHIVED', 'UPLOAD_PENDING'] },
          $or: [
            { entityId: { $in: entityIds } },
            { 'relatedEntities.entityId': { $in: entityIds } },
            ...(order?.purchaseOrderFileId ? [{ _id: order.purchaseOrderFileId }] : [])
          ]
        })
        .sort({ versionNumber: -1, createdAt: -1 })
        .exec()
    : [];

  const allDocsMap = new Map();
  for (const d of [...explicitDocs, ...(anchorDoc ? [anchorDoc] : []), ...discoveredDocs]) {
    allDocsMap.set(String(d._id), d);
  }

  // Load processings for discovered documents
  const docIdsForProc = [...allDocsMap.keys()];
  const discoveredProcs = docIdsForProc.length
    ? await documentProcessingRepository.model
        .find({
          companyId,
          documentId: { $in: docIdsForProc }
        })
        .sort({ createdAt: -1 })
        .exec()
    : [];

  const allProcsMap = new Map();
  for (const p of [...explicitProcessings, ...discoveredProcs]) {
    allProcsMap.set(String(p._id), p);
  }

  const sourcesByRole = {};
  const unreviewedExtractions = [];
  const sourceDocumentIds = new Set([...allDocsMap.keys()]);
  const sourceDocumentVersions = [];

  // Map Generation Documents by documentType (prefer APPROVED over GENERATED, highest version)
  const sortedGenDocs = [...allGenDocs].sort((a, b) => {
    const aApp = a.status === GENERATION_STATUS.APPROVED ? 1 : 0;
    const bApp = b.status === GENERATION_STATUS.APPROVED ? 1 : 0;
    if (aApp !== bApp) return bApp - aApp;
    return (b.generationVersion || 1) - (a.generationVersion || 1);
  });

  for (const gdoc of sortedGenDocs) {
    if (!sourcesByRole[gdoc.documentType]) {
      const built = buildGeneratedSourceRole(gdoc, exporter);
      sourcesByRole[gdoc.documentType] = built;
      if (gdoc.renderedFileDocumentId) {
        sourceDocumentIds.add(String(gdoc.renderedFileDocumentId));
      }
      sourceDocumentVersions.push({
        sourceKind: 'GENERATED_DOCUMENT',
        entityType: 'GENERATED_DOCUMENT',
        entityId: String(gdoc._id),
        documentId: gdoc.renderedFileDocumentId ? String(gdoc.renderedFileDocumentId) : null,
        documentNumber: gdoc.generatedDocumentNumber,
        versionNumber: gdoc.generationVersion,
        approvalStatus: gdoc.status,
        updatedAt: gdoc.updatedAt
      });
    }
  }

  // Map Approved AI Extractions into roles (e.g. PURCHASE_ORDER, COMMERCIAL_INVOICE, PACKING_LIST)
  for (const proc of allProcsMap.values()) {
    const doc = allDocsMap.get(String(proc.documentId));
    const category = doc?.category || proc.documentCategory || proc.detectedDocumentType;
    const roleMap = {
      PURCHASE_ORDER: 'PURCHASE_ORDER',
      PROFORMA_INVOICE: 'PROFORMA_INVOICE',
      COMMERCIAL_INVOICE: 'COMMERCIAL_INVOICE',
      PACKING_LIST: 'PACKING_LIST',
      CERTIFICATE_OF_ORIGIN: 'CERTIFICATE_OF_ORIGIN_DRAFT'
    };
    const roleName = roleMap[category] || roleMap[proc.detectedDocumentType] || null;

    if (proc.reviewDecision !== EXTRACTION_REVIEW_DECISION.APPROVED) {
      unreviewedExtractions.push({
        processingId: String(proc._id),
        processingNumber: proc.processingNumber,
        documentId: String(proc.documentId),
        documentVersionId: String(proc.documentVersionId),
        detectedCategory: roleName || category || 'UNKNOWN',
        reviewDecision: proc.reviewDecision,
        status: proc.status
      });
      continue;
    }

    if (roleName && !sourcesByRole[roleName]) {
      const built = buildApprovedExtractionRole(proc, roleName, exporter);
      sourcesByRole[roleName] = built;
      sourceDocumentVersions.push({
        sourceKind: 'APPROVED_EXTRACTION',
        entityType: 'DOCUMENT_PROCESSING',
        entityId: String(proc._id),
        documentId: String(proc.documentId),
        documentVersionId: String(proc.documentVersionId),
        documentNumber: proc.processingNumber,
        versionNumber: doc?.versionNumber || 1,
        approvalStatus: 'APPROVED',
        updatedAt: proc.reviewedAt || proc.updatedAt
      });
    }
  }

  // Business master records
  if (order) {
    const builtOrder = buildOrderRole(order, buyer, exporter, 'ORDER', 'Order');
    sourcesByRole.ORDER = builtOrder;
    sourceDocumentVersions.push({
      sourceKind: 'BUSINESS_RECORD',
      entityType: 'ORDER',
      entityId: String(order._id),
      documentNumber: order.orderNumber,
      versionNumber: 1,
      approvalStatus: order.orderStatus,
      updatedAt: order.updatedAt
    });

    // If no separate approved PO extraction exists and the Order explicitly carries PO details, expose PO view cleanly
    if (!sourcesByRole.PURCHASE_ORDER && order.purchaseOrderNumber) {
      sourcesByRole.PURCHASE_ORDER = buildOrderRole(
        order,
        buyer,
        exporter,
        'PURCHASE_ORDER',
        'Recorded Order PO'
      );
    }
  }

  if (shipment) {
    sourcesByRole.SHIPMENT = buildShipmentRole(shipment, buyer, exporter);
    sourceDocumentVersions.push({
      sourceKind: 'BUSINESS_RECORD',
      entityType: 'SHIPMENT',
      entityId: String(shipment._id),
      documentNumber: shipment.shipmentNumber,
      versionNumber: 1,
      approvalStatus: shipment.shipmentStatus,
      updatedAt: shipment.updatedAt
    });
  }

  // Check product HS verification status across referenced items
  const allProductIds = new Set();
  for (const src of Object.values(sourcesByRole)) {
    for (const li of src.data.lineItems || []) {
      const pid = extractIdStr(li.productId);
      if (pid) allProductIds.add(pid);
    }
  }
  const products = allProductIds.size
    ? await productRepository.findManyByIdsForCompany(companyId, [...allProductIds])
    : [];
  const productMap = new Map(products.map((p) => [String(p._id), p]));

  const unverifiedProductHs = [];
  for (const prod of products) {
    if (
      (prod.hsCodeCandidates?.length > 0 || prod.selectedHsCode) &&
      prod.hsCodeReviewStatus !== HS_REVIEW_STATUS.VERIFIED
    ) {
      unverifiedProductHs.push({
        productId: String(prod._id),
        productName: prod.productName,
        sku: prod.SKU || '',
        hsCodeReviewStatus: prod.hsCodeReviewStatus
      });
    }
  }

  const relatedEntities = [];
  if (order) relatedEntities.push({ entityType: 'ORDER', entityId: order._id });
  if (shipment) relatedEntities.push({ entityType: 'SHIPMENT', entityId: shipment._id });
  if (quotation) relatedEntities.push({ entityType: 'QUOTATION', entityId: quotation._id });
  if (buyer) relatedEntities.push({ entityType: 'BUYER', entityId: buyer._id });

  return {
    company,
    exporter,
    order,
    shipment,
    quotation,
    buyer,
    productMap,
    sourcesByRole,
    unreviewedExtractions,
    unverifiedProductHs,
    relatedEntities,
    sourceDocumentIds: [...sourceDocumentIds],
    sourceDocumentVersions
  };
}
