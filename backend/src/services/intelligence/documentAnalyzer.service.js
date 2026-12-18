import { env } from '../../config/environment.js';
import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import {
  DOCUMENT_DOWNLOADABLE_STATUSES,
  DOCUMENT_STATUS
} from '../../constants/documentStatuses.js';
import { FIELD_REVIEW_STATUS, PROCESSING_STATUS } from '../../constants/processingStatuses.js';
import { getAiServiceClient } from '../../integrations/ai/aiService.client.js';
import { documentRepository } from '../../repositories/document.repository.js';
import { documentAnalysisRepository } from '../../repositories/documentAnalysis.repository.js';
import { documentProcessingRepository } from '../../repositories/documentProcessing.repository.js';
import { documentVersionRepository } from '../../repositories/documentVersion.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';
import { getStorageProvider } from '../storage/storage.factory.js';

const SUPPORTED_ANALYSIS_MIME_TYPES = new Set([
  'application/pdf',
  'text/csv',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/webp'
]);

function normalizeCompareKey(fieldKey) {
  const aliases = {
    exporterName: 'sellerName',
    exporterAddress: 'sellerAddress',
    importerName: 'buyerName',
    importerAddress: 'buyerAddress',
    consigneeName: 'buyerName',
    unitOfMeasurement: 'unit',
    uom: 'unit',
    totalValue: 'totalAmount',
    grandTotal: 'totalAmount',
    invoiceTotal: 'totalAmount',
    totalGrossWeight: 'grossWeight',
    totalNetWeight: 'netWeight',
    totalPackages: 'packageCount',
    purchaseOrderNumber: 'poNumber',
    description: 'productDescription',
    productName: 'productDescription',
    'lineItems[0].quantity': 'quantity',
    'lineItems[0].unitPrice': 'unitPrice',
    'lineItems[0].hsCode': 'hsCode'
  };
  return aliases[fieldKey] || fieldKey;
}

function highestSeverity(values = []) {
  const rank = { NONE: 0, LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
  let best = 'NONE';
  for (const val of values) {
    const key = String(val || 'NONE').toUpperCase();
    if ((rank[key] || 0) > rank[best]) best = key;
  }
  return best;
}

/**
 * Deterministic Node fallback when the Python AI microservice is unreachable,
 * preserving extracted fields, arithmetic/field checks, and strict tenant safety.
 */
function buildDeterministicFallbackAnalysis(docPayloads) {
  const extractedFields = [];
  const missingFields = [];
  const inconsistencies = [];
  const recommendedCorrection = [];
  const crossDocumentComparison = [];
  const docTypes = {};
  const perDocMaps = [];

  for (const dp of docPayloads) {
    const label = dp.documentTitle || dp.documentNumber || dp.documentId;
    docTypes[dp.documentId] = dp.documentCategory || 'UNKNOWN';
    const fieldMap = {};

    for (const ef of dp.existingExtractedFields || []) {
      const norm = normalizeCompareKey(ef.fieldKey);
      if (ef.value !== null && ef.value !== undefined && String(ef.value).trim() !== '' && !(norm in fieldMap)) {
        fieldMap[norm] = ef.value;
      }
      extractedFields.push({
        documentId: dp.documentId,
        documentLabel: label,
        documentType: dp.documentCategory,
        fieldKey: ef.fieldKey,
        normalizedField: norm,
        fieldLabel: ef.fieldLabel || ef.fieldKey,
        value: ef.value,
        confidence: typeof ef.confidence === 'number' ? ef.confidence : 0.85,
        page: ef.page ?? 1,
        evidenceText: ef.evidenceText || null
      });
    }

    if (Object.keys(fieldMap).length === 0) {
      missingFields.push({
        documentId: dp.documentId,
        documentLabel: label,
        documentType: dp.documentCategory,
        field: 'ocrExtraction',
        fieldLabel: 'Extracted Document Fields',
        severity: 'MEDIUM',
        reason: 'No pre-extracted OCR fields exist yet and the AI service could not be reached to run OCR.'
      });
    }

    const qty = Number(String(fieldMap.quantity || '').replace(/[^0-9.-]/g, ''));
    const unitPrice = Number(String(fieldMap.unitPrice || '').replace(/[^0-9.-]/g, ''));
    const total = Number(String(fieldMap.totalAmount || '').replace(/[^0-9.-]/g, ''));
    if (Number.isFinite(qty) && Number.isFinite(unitPrice) && Number.isFinite(total) && qty > 0 && unitPrice >= 0) {
      const expected = Number((qty * unitPrice).toFixed(2));
      if (Math.abs(total - expected) > 0.05) {
        inconsistencies.push({
          affectedDocumentId: dp.documentId,
          affectedDocument: label,
          field: 'totalAmount',
          observedValue: total,
          expectedOrComparisonValue: expected,
          severity: 'CRITICAL',
          reason: `Total amount (${total}) does not match quantity (${qty}) x unit price (${unitPrice}) = ${expected}.`,
          recommendedAction: `Verify and update totalAmount to ${expected}.`,
          isLegitimateVariation: false
        });
        recommendedCorrection.push({
          documentId: dp.documentId,
          affectedDocument: label,
          fieldKey: 'totalAmount',
          currentValue: total,
          suggestedValue: expected,
          reason: `Matches quantity (${qty}) x unit price (${unitPrice}).`,
          requiresHumanReview: true
        });
      }
    }

    perDocMaps.push({ documentId: dp.documentId, label, documentType: dp.documentCategory, map: fieldMap });
  }

  if (perDocMaps.length > 1) {
    const compareKeys = [
      ['buyerName', 'Importer / Buyer Name'],
      ['sellerName', 'Exporter / Seller Name'],
      ['hsCode', 'HS Code'],
      ['quantity', 'Quantity'],
      ['currency', 'Currency'],
      ['totalAmount', 'Total Invoice Value']
    ];
    for (const [key, fieldLabel] of compareKeys) {
      const values = perDocMaps.map((d) => ({
        documentId: d.documentId,
        documentLabel: d.label,
        documentType: d.documentType,
        value: d.map[key] ?? null
      }));
      const populated = values.filter((v) => v.value !== null && String(v.value).trim() !== '');
      if (!populated.length) continue;
      const baseVal = populated[0].value;
      const mismatches = populated.slice(1).filter((v) => String(v.value).trim().toLowerCase() !== String(baseVal).trim().toLowerCase());
      crossDocumentComparison.push({
        field: key,
        fieldLabel,
        status: mismatches.length === 0 ? 'MATCH' : 'MISMATCH',
        values
      });
      for (const mm of mismatches) {
        inconsistencies.push({
          affectedDocumentId: mm.documentId,
          affectedDocument: mm.documentLabel,
          field: key,
          observedValue: mm.value,
          expectedOrComparisonValue: baseVal,
          severity: 'CRITICAL',
          reason: `${fieldLabel} mismatch between ${mm.documentLabel} ('${mm.value}') and ${populated[0].documentLabel} ('${baseVal}').`,
          recommendedAction: `Align '${fieldLabel}' across compared documents.`,
          isLegitimateVariation: false
        });
        recommendedCorrection.push({
          documentId: mm.documentId,
          affectedDocument: mm.documentLabel,
          fieldKey: key,
          currentValue: mm.value,
          suggestedValue: baseVal,
          reason: `Matches ${fieldLabel} in ${populated[0].documentLabel}.`,
          requiresHumanReview: true
        });
      }
    }
  }

  const confs = extractedFields.map((f) => f.confidence).filter((c) => typeof c === 'number');
  const avgConfidence = confs.length ? Number((confs.reduce((a, b) => a + b, 0) / confs.length).toFixed(2)) : 0;

  return {
    documentIds: docPayloads.map((d) => d.documentId),
    documentTypes: docTypes,
    extractedFields,
    missingFields,
    inconsistencies,
    severity: highestSeverity([
      ...inconsistencies.map((i) => i.severity),
      ...missingFields.map((m) => m.severity)
    ]),
    explanation: `AI microservice was unreachable; completed deterministic analysis across ${docPayloads.length} document(s) (${missingFields.length} missing item(s), ${inconsistencies.length} issue(s)).`,
    recommendedCorrection,
    crossDocumentComparison,
    confidence: avgConfidence,
    citations: docPayloads.map((d) => ({
      kind: 'ANALYZED_DOCUMENT',
      label: d.documentTitle || d.documentNumber || d.documentId,
      id: d.documentId,
      documentType: d.documentCategory
    })),
    provider: 'deterministic_node_fallback',
    model: null,
    usage: { provider: 'deterministic_node_fallback', model: null, inputTokens: 0, outputTokens: 0, totalTokens: 0, costKnown: false },
    fallbackUsed: true
  };
}

class DocumentAnalyzerService {
  async analyzeDocuments({ companyId, userId, payload, requestMeta = {} }) {
    if (!env.AI_PROCESSING_ENABLED) {
      throw ApiError.serviceUnavailable('AI document analysis is disabled by configuration', 'AI_PROCESSING_DISABLED');
    }

    const uniqueDocIds = [...new Set((payload.documentIds || []).map(String))];
    if (uniqueDocIds.length === 0 || uniqueDocIds.length > 6) {
      throw ApiError.unprocessable('Select between 1 and 6 documents to analyze', 'INVALID_DOCUMENT_SELECTION');
    }

    const storage = getStorageProvider();
    const docPayloads = [];

    for (const docId of uniqueDocIds) {
      const doc = await documentRepository.findByIdForCompany(docId, companyId);
      if (!doc || doc.status === DOCUMENT_STATUS.DELETED) {
        throw ApiError.notFound(`Document ${docId} not found in active company`, 'DOCUMENT_NOT_FOUND');
      }
      if (doc.status === DOCUMENT_STATUS.QUARANTINED) {
        throw ApiError.forbidden(`Document ${doc.documentNumber || docId} is quarantined and blocked from analysis`, 'DOCUMENT_QUARANTINED');
      }
      if (!DOCUMENT_DOWNLOADABLE_STATUSES.has(doc.status)) {
        throw ApiError.unprocessable(
          `Document ${doc.documentNumber || docId} in status ${doc.status} is not ready for analysis`,
          'DOCUMENT_NOT_PROCESSABLE'
        );
      }
      if (!SUPPORTED_ANALYSIS_MIME_TYPES.has(String(doc.mimeType || '').toLowerCase())) {
        throw ApiError.unprocessable(
          `Unsupported document MIME type '${doc.mimeType}' for AI Document Analyzer`,
          'UNSUPPORTED_DOCUMENT_TYPE'
        );
      }
      if (doc.fileSize > env.maxDocumentSizeBytes) {
        throw ApiError.unprocessable(
          `Document exceeds max allowed analysis size (${env.MAX_DOCUMENT_SIZE_MB} MB)`,
          'DOCUMENT_TOO_LARGE'
        );
      }

      const versionDoc = await documentVersionRepository.findVersionForDocument(
        companyId,
        doc._id,
        doc.versionNumber
      );

      let downloadUrl = null;
      if (versionDoc?.storageKey && versionDoc.status === 'AVAILABLE') {
        const exists = await storage.headObject(versionDoc.storageKey);
        if (exists) {
          const dl = await storage.generateDownloadUrl({
            storageKey: versionDoc.storageKey,
            fileName: versionDoc.originalFileName,
            contentType: versionDoc.mimeType
          });
          downloadUrl = dl.downloadUrl;
        }
      }

      const existingProc = await documentProcessingRepository.model
        .findOne({
          companyId,
          documentId: doc._id,
          status: { $in: [PROCESSING_STATUS.REVIEW_REQUIRED, PROCESSING_STATUS.COMPLETED] }
        })
        .sort({ createdAt: -1 })
        .lean()
        .exec();

      docPayloads.push({
        documentId: String(doc._id),
        documentNumber: doc.documentNumber || '',
        documentTitle: doc.documentTitle || doc.originalFileName || '',
        documentCategory: doc.category || 'OTHER',
        mimeType: doc.mimeType,
        fileExtension: doc.fileExtension || 'pdf',
        downloadUrl,
        maxPages: Math.min(25, env.AI_MAX_PAGES_PER_DOCUMENT),
        existingExtractedFields: (existingProc?.extractedFields || []).map((f) => ({
          fieldKey: f.fieldKey,
          fieldLabel: f.fieldLabel || f.fieldKey,
          section: f.section || 'header',
          lineItemIndex: f.lineItemIndex ?? null,
          value: f.value,
          confidence: typeof f.confidence === 'number' ? f.confidence : 0.85,
          page: f.source?.page ?? 1,
          evidenceText: f.source?.evidenceText ?? null
        }))
      });
    }

    const aiRes = await getAiServiceClient().analyzeDocuments({
      documents: docPayloads,
      deterministicDiscrepancies: []
    });

    let resultData;
    if (aiRes.available && aiRes.data) {
      resultData = aiRes.data;
    } else {
      resultData = buildDeterministicFallbackAnalysis(docPayloads);
      resultData.fallbackReason = aiRes.status || 'AI_SERVICE_UNAVAILABLE';
    }

    const analysisNumber = await generateBusinessNumber({ companyId, prefix: 'ANL' });
    const created = await documentAnalysisRepository.create({
      companyId,
      analysisNumber,
      requestedBy: userId,
      documentIds: uniqueDocIds,
      documentTypes: resultData.documentTypes || {},
      status: 'COMPLETED',
      severity: resultData.severity || 'NONE',
      extractedFields: resultData.extractedFields || [],
      missingFields: resultData.missingFields || [],
      inconsistencies: resultData.inconsistencies || [],
      explanation: resultData.explanation || '',
      recommendedCorrection: (resultData.recommendedCorrection || []).map((rc) => ({
        documentId: rc.documentId,
        affectedDocument: rc.affectedDocument || '',
        fieldKey: rc.fieldKey,
        currentValue: rc.currentValue ?? null,
        suggestedValue: rc.suggestedValue ?? null,
        reason: rc.reason || '',
        requiresHumanReview: true,
        reviewStatus: 'PENDING'
      })),
      crossDocumentComparison: resultData.crossDocumentComparison || [],
      confidence: typeof resultData.confidence === 'number' ? resultData.confidence : 0,
      citations: resultData.citations || [],
      provider: resultData.provider || 'deterministic_analyzer',
      model: resultData.model || null,
      usage: resultData.usage || null,
      fallbackUsed: Boolean(resultData.fallbackUsed),
      fallbackReason: resultData.fallbackReason || null
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_ANALYSIS_CREATED,
      resourceType: 'DocumentAnalysis',
      resourceId: created._id,
      metadata: {
        ...requestMeta,
        analysisNumber,
        documentCount: uniqueDocIds.length,
        severity: created.severity,
        provider: created.provider,
        fallbackUsed: created.fallbackUsed
      }
    });

    return {
      analysisId: String(created._id),
      analysisNumber: created.analysisNumber,
      documentIds: created.documentIds.map(String),
      documentTypes: created.documentTypes,
      extractedFields: created.extractedFields,
      missingFields: created.missingFields,
      inconsistencies: created.inconsistencies,
      severity: created.severity,
      explanation: created.explanation,
      recommendedCorrection: created.recommendedCorrection,
      crossDocumentComparison: created.crossDocumentComparison,
      confidence: created.confidence,
      citations: created.citations,
      provider: created.provider,
      model: created.model,
      usage: created.usage,
      fallbackUsed: created.fallbackUsed,
      ...(created.fallbackReason ? { fallbackReason: created.fallbackReason } : {}),
      createdAt: created.createdAt
    };
  }

  async listAnalyses({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    return documentAnalysisRepository.findPaginatedForCompany(
      companyId,
      {},
      { page, limit, sort: { createdAt: -1 } }
    );
  }

  async getAnalysisById({ companyId, analysisId }) {
    const analysis = await documentAnalysisRepository.findByIdForCompany(analysisId, companyId);
    if (!analysis) {
      throw ApiError.notFound('Document analysis not found', 'DOCUMENT_ANALYSIS_NOT_FOUND');
    }
    return analysis;
  }

  async decideCorrection({ companyId, analysisId, correctionId, userId, decision, note = '', requestMeta = {} }) {
    const analysis = await documentAnalysisRepository.findByIdForCompany(analysisId, companyId);
    if (!analysis) {
      throw ApiError.notFound('Document analysis not found', 'DOCUMENT_ANALYSIS_NOT_FOUND');
    }

    const corr = analysis.recommendedCorrection.id(correctionId);
    if (!corr) {
      throw ApiError.notFound('Recommended correction not found', 'CORRECTION_NOT_FOUND');
    }

    corr.reviewStatus = decision;
    corr.reviewedBy = userId;
    corr.reviewedAt = new Date();
    corr.reviewNote = String(note || '').slice(0, 500);
    await analysis.save();

    // Only upon explicit human ACCEPT decision: apply to editable (unapproved) DocumentProcessing reviewed value
    // while keeping originalValue and uploaded DocumentVersion immutable.
    let appliedToProcessing = false;
    if (decision === 'ACCEPTED') {
      const proc = await documentProcessingRepository.model
        .findOne({
          companyId,
          documentId: corr.documentId,
          status: PROCESSING_STATUS.REVIEW_REQUIRED
        })
        .sort({ createdAt: -1 })
        .exec();

      if (proc) {
        const targetField = proc.extractedFields.find(
          (f) => f.fieldKey === corr.fieldKey || normalizeCompareKey(f.fieldKey) === normalizeCompareKey(corr.fieldKey)
        );
        if (targetField) {
          targetField.value = corr.suggestedValue;
          targetField.reviewStatus = FIELD_REVIEW_STATUS.EDITED;
          targetField.reviewComment = `Accepted from AI Document Analysis ${analysis.analysisNumber}`;
          targetField.reviewedBy = userId;
          targetField.reviewedAt = new Date();
          await proc.save();
          appliedToProcessing = true;
        }
      }
    }

    await auditService.record({
      companyId,
      userId,
      action:
        decision === 'ACCEPTED'
          ? AUDIT_ACTIONS.DOCUMENT_ANALYSIS_CORRECTION_ACCEPTED
          : AUDIT_ACTIONS.DOCUMENT_ANALYSIS_CORRECTION_REJECTED,
      resourceType: 'DocumentAnalysis',
      resourceId: analysis._id,
      metadata: {
        ...requestMeta,
        analysisNumber: analysis.analysisNumber,
        correctionId: String(correctionId),
        fieldKey: corr.fieldKey,
        appliedToProcessing
      }
    });

    return {
      analysis,
      correction: corr,
      appliedToProcessing
    };
  }
}

export const documentAnalyzerService = new DocumentAnalyzerService();
