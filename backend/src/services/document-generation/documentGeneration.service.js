import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../../config/environment.js';
import { logger } from '../../config/logger.js';
import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { getCategoryMetadata } from '../../constants/documentCategories.js';
import {
  GENERATED_DOCUMENT_TYPE_META,
  GENERATED_DOCUMENT_TYPES,
  GENERATION_STATUS,
  PLANNED_DOCUMENT_TYPES
} from '../../constants/documentGeneration.js';
import {
  DOCUMENT_STATUS,
  DOCUMENT_VERSION_STATUS,
  MALWARE_SCAN_STATUS
} from '../../constants/documentStatuses.js';
import { Counter } from '../../models/Counter.js';
import { documentRepository } from '../../repositories/document.repository.js';
import { documentTemplateRepository } from '../../repositories/documentTemplate.repository.js';
import { documentVersionRepository } from '../../repositories/documentVersion.repository.js';
import { generatedDocumentRepository } from '../../repositories/generatedDocument.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { buildSearchRegex } from '../../utils/entityLookup.js';
import { buildDocumentStorageKey, computeSha256 } from '../../utils/fileSecurity.js';
import { calculateDocumentFinancials } from '../../utils/money.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { runInTransaction } from '../../utils/transaction.js';
import { auditService } from '../audit.service.js';
import { documentService } from '../document.service.js';
import { getStorageProvider } from '../storage/storage.factory.js';
import { staleValidationService } from '../validation/staleValidation.service.js';
import { applyManualOverrides, resolveDocumentSourceData } from './mappers/sourceResolver.js';
import { getPdfRenderer } from './renderers/pdf.renderer.js';
import { getTemplateRenderer } from './templates/templateRegistry.js';
import { validateBeforeGeneration } from './validators/preGenerationValidator.js';

const MAX_HISTORY_NOTE_LENGTH = 500;
const MAX_ERROR_MESSAGE_LENGTH = 900;

/**
 * Strips absolute paths/stack noise and safely bounds text for Mongoose schema constraints.
 */
function sanitizeTextForDb(value, maxLength = MAX_HISTORY_NOTE_LENGTH) {
  const cleaned = String(value || '')
    .replace(/[A-Za-z]:\\[^\s'"]+|\/(?:opt|usr|home|var|tmp|app|etc)\/[^\s'"]+/g, '[path]')
    .replace(/\s+at\s+.+$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return `${cleaned.slice(0, Math.max(0, maxLength - 3))}...`;
}

function buildSafeRendererFailure(err) {
  const errorCode = err?.code || 'PDF_GENERATION_FAILED';
  const rawMessage = String(err?.message || 'Document PDF generation failed');
  const sanitizedMessage = sanitizeTextForDb(rawMessage, MAX_ERROR_MESSAGE_LENGTH) || 'Document PDF generation failed';
  const safeNote = sanitizeTextForDb(sanitizedMessage, 450) || `Generation failed (${errorCode})`;

  let httpError = err;
  if (!(err instanceof ApiError)) {
    const lower = rawMessage.toLowerCase();
    if (lower.includes("executable doesn't exist") || lower.includes('failed to launch') || lower.includes('shared libraries')) {
      httpError = new ApiError(503, sanitizedMessage, 'PDF_RENDERER_UNAVAILABLE');
    } else if (err?.name === 'TimeoutError' || lower.includes('timed out') || lower.includes('timeout')) {
      httpError = new ApiError(504, sanitizedMessage, 'PDF_RENDER_TIMEOUT');
    } else {
      httpError = new ApiError(500, sanitizedMessage, errorCode);
    }
  } else if (rawMessage.length > MAX_ERROR_MESSAGE_LENGTH || env.isProduction) {
    httpError = new ApiError(err.statusCode, sanitizedMessage, errorCode, err.details || null);
  }

  return {
    errorCode: httpError.code || errorCode,
    errorMessage: sanitizedMessage,
    historyNote: safeNote,
    httpError
  };
}

class DocumentGenerationService {
  getSupportedTypes() {
    return {
      activeTypes: Object.values(GENERATED_DOCUMENT_TYPE_META),
      plannedTypes: PLANNED_DOCUMENT_TYPES
    };
  }

  async _storeRenderedPdfAsPhase3Document({
    companyId,
    userId,
    documentType,
    generatedDocumentNumber,
    generationVersion,
    sourceEntityType,
    sourceEntityId,
    relatedEntities,
    pdfBuffer,
    existingDocumentId = null
  }) {
    const typeMeta = GENERATED_DOCUMENT_TYPE_META[documentType];
    const storage = getStorageProvider();
    const checksumSHA256 = computeSha256(pdfBuffer);
    const fileSize = pdfBuffer.length;
    const originalFileName = `${generatedDocumentNumber}-v${generationVersion}.pdf`;
    const storedFileName = `${crypto.randomUUID()}-${originalFileName}`;
    const catMeta = getCategoryMetadata(typeMeta.documentCategory);

    const entityTypeForDoc =
      sourceEntityType === 'DOCUMENT_PROCESSING' ? 'COMPANY' : sourceEntityType;
    const entityIdForDoc =
      sourceEntityType === 'DOCUMENT_PROCESSING' ? companyId : sourceEntityId;

    if (!existingDocumentId) {
      const documentId = new mongoose.Types.ObjectId();
      const documentNumber = await generateBusinessNumber({ companyId, prefix: 'DOC' });
      const storageKey = buildDocumentStorageKey({
        companyId,
        documentId: String(documentId),
        versionNumber: 1,
        storedFileName
      });

      await storage.upload({
        storageKey,
        buffer: pdfBuffer,
        contentType: 'application/pdf'
      });

      const doc = await runInTransaction(async (session) => {
        const createdDoc = await documentRepository.create(
          {
            _id: documentId,
            companyId,
            documentNumber,
            originalFileName,
            storedFileName,
            fileExtension: 'pdf',
            mimeType: 'application/pdf',
            fileSize,
            checksumSHA256,
            storageProvider: storage.name,
            storageBucket: storage.bucket,
            storageKey,
            category: typeMeta.documentCategory,
            categoryGroup: catMeta.group,
            documentTitle: `${typeMeta.label} (${generatedDocumentNumber})`,
            description: `System-generated ${typeMeta.label} v${generationVersion}`,
            entityType: entityTypeForDoc,
            entityId: entityIdForDoc,
            relatedEntities: relatedEntities.filter(
              (re) => re.entityType !== 'DOCUMENT_PROCESSING'
            ),
            versionNumber: 1,
            isLatestVersion: true,
            status: DOCUMENT_STATUS.AVAILABLE,
            malwareScan: {
              status: MALWARE_SCAN_STATUS.CLEAN,
              provider: 'internal-pdf-renderer',
              scannedAt: new Date(),
              details: 'Generated directly by internal Playwright PDF renderer'
            },
            uploadedBy: userId,
            updatedBy: userId,
            tags: ['generated', documentType.toLowerCase()],
            metadata: {
              generatedDocumentNumber,
              generationVersion
            },
            history: [
              {
                action: 'GENERATED_PDF_STORED',
                fromStatus: null,
                toStatus: DOCUMENT_STATUS.AVAILABLE,
                versionNumber: 1,
                changedBy: userId,
                changedAt: new Date(),
                note: `Stored generated ${generatedDocumentNumber} v${generationVersion}`
              }
            ]
          },
          session
        );

        await documentVersionRepository.create(
          {
            companyId,
            documentId: createdDoc._id,
            versionNumber: 1,
            originalFileName,
            storedFileName,
            fileExtension: 'pdf',
            mimeType: 'application/pdf',
            fileSize,
            checksumSHA256,
            storageProvider: storage.name,
            storageBucket: storage.bucket,
            storageKey,
            status: DOCUMENT_VERSION_STATUS.AVAILABLE,
            malwareScan: {
              status: MALWARE_SCAN_STATUS.CLEAN,
              provider: 'internal-pdf-renderer',
              scannedAt: new Date(),
              details: 'Generated directly by internal Playwright PDF renderer'
            },
            isLatestVersion: true,
            uploadedBy: userId,
            changeDescription: `Generated ${generatedDocumentNumber} v${generationVersion}`
          },
          session
        );

        await Counter.findOneAndUpdate(
          { companyId, sequenceKey: `DOC_VER_${createdDoc._id}` },
          { $setOnInsert: { seq: 1 } },
          { upsert: true, new: true, ...(session ? { session } : {}) }
        ).exec();

        return createdDoc;
      });

      return doc;
    }

    // Append a new immutable DocumentVersion to existing Phase 3 Document
    const counter = await Counter.findOneAndUpdate(
      { companyId, sequenceKey: `DOC_VER_${existingDocumentId}` },
      { $inc: { seq: 1 } },
      { upsert: true, new: true }
    ).exec();
    const nextVer = counter.seq;

    const storageKey = buildDocumentStorageKey({
      companyId,
      documentId: String(existingDocumentId),
      versionNumber: nextVer,
      storedFileName
    });

    await storage.upload({
      storageKey,
      buffer: pdfBuffer,
      contentType: 'application/pdf'
    });

    const updatedDoc = await runInTransaction(async (session) => {
      await documentVersionRepository.markPreviousVersionsNotLatest(
        companyId,
        existingDocumentId,
        nextVer,
        session
      );

      await documentVersionRepository.create(
        {
          companyId,
          documentId: existingDocumentId,
          versionNumber: nextVer,
          originalFileName,
          storedFileName,
          fileExtension: 'pdf',
          mimeType: 'application/pdf',
          fileSize,
          checksumSHA256,
          storageProvider: storage.name,
          storageBucket: storage.bucket,
          storageKey,
          status: DOCUMENT_VERSION_STATUS.AVAILABLE,
          malwareScan: {
            status: MALWARE_SCAN_STATUS.CLEAN,
            provider: 'internal-pdf-renderer',
            scannedAt: new Date(),
            details: 'Generated directly by internal Playwright PDF renderer'
          },
          isLatestVersion: true,
          uploadedBy: userId,
          changeDescription: `Updated ${generatedDocumentNumber} v${generationVersion}`
        },
        session
      );

      return documentRepository.updateByIdForCompany(
        existingDocumentId,
        companyId,
        {
          originalFileName,
          storedFileName,
          fileSize,
          checksumSHA256,
          storageKey,
          versionNumber: nextVer,
          updatedBy: userId,
          $push: {
            history: {
              action: 'GENERATED_PDF_VERSION_STORED',
              fromStatus: DOCUMENT_STATUS.AVAILABLE,
              toStatus: DOCUMENT_STATUS.AVAILABLE,
              versionNumber: nextVer,
              changedBy: userId,
              changedAt: new Date(),
              note: `Stored updated PDF v${nextVer}`
            }
          }
        },
        { session }
      );
    });

    return updatedDoc;
  }

  async previewGeneration({ companyId, userId, payload, requestMeta = {} }) {
    const template = await documentTemplateRepository.findActiveTemplate({
      companyId,
      documentType: payload.documentType,
      templateId: payload.templateId || null
    });

    const resolved = await resolveDocumentSourceData({
      companyId,
      documentType: payload.documentType,
      sourceEntityType: payload.sourceEntityType,
      sourceEntityId: payload.sourceEntityId,
      approvedProcessingId: payload.approvedProcessingId || null,
      manualOverrides: payload.manualOverrides || {},
      brandingOverrides: payload.branding || {},
      template
    });

    const validationReport = validateBeforeGeneration({
      documentType: payload.documentType,
      effectiveData: resolved.effectiveData,
      financialSnapshot: resolved.financialSnapshot,
      conflicts: resolved.conflicts,
      unverifiedHsWarnings: resolved.unverifiedHsWarnings,
      validationRules: template?.validationRules || {}
    });

    const templateEntry = getTemplateRenderer(payload.documentType);
    const htmlPreview = templateEntry.renderHtml({
      documentNumber: 'PREVIEW-DRAFT',
      generationVersion: 1,
      branding: resolved.brandingSnapshot,
      effectiveData: resolved.effectiveData,
      financialSnapshot: resolved.financialSnapshot
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.GENERATION_PREVIEW_CREATED,
      resourceType: 'GeneratedDocument',
      resourceId: null,
      metadata: {
        ...requestMeta,
        documentType: payload.documentType,
        sourceEntityType: payload.sourceEntityType,
        sourceEntityId: String(payload.sourceEntityId),
        valid: validationReport.valid
      }
    });

    return {
      documentType: payload.documentType,
      title: payload.title || GENERATED_DOCUMENT_TYPE_META[payload.documentType].label,
      templateVersion: template?.templateVersion || templateEntry.version,
      brandingSnapshot: resolved.brandingSnapshot,
      effectiveData: resolved.effectiveData,
      financialSnapshot: resolved.financialSnapshot,
      fieldMappings: resolved.fieldMappings,
      validationReport,
      canGenerate: validationReport.valid,
      htmlPreview
    };
  }

  async generateDocument({ companyId, userId, payload, requestMeta = {} }) {
    const typeMeta = GENERATED_DOCUMENT_TYPE_META[payload.documentType];
    if (!typeMeta) {
      throw ApiError.unprocessable(
        `Unsupported documentType "${payload.documentType}"`,
        'INVALID_DOCUMENT_TYPE'
      );
    }

    const template = await documentTemplateRepository.findActiveTemplate({
      companyId,
      documentType: payload.documentType,
      templateId: payload.templateId || null
    });

    const resolved = await resolveDocumentSourceData({
      companyId,
      documentType: payload.documentType,
      sourceEntityType: payload.sourceEntityType,
      sourceEntityId: payload.sourceEntityId,
      approvedProcessingId: payload.approvedProcessingId || null,
      manualOverrides: payload.manualOverrides || {},
      brandingOverrides: payload.branding || {},
      template
    });

    const validationReport = validateBeforeGeneration({
      documentType: payload.documentType,
      effectiveData: resolved.effectiveData,
      financialSnapshot: resolved.financialSnapshot,
      conflicts: resolved.conflicts,
      unverifiedHsWarnings: resolved.unverifiedHsWarnings,
      validationRules: template?.validationRules || {}
    });

    if (!validationReport.valid && !payload.saveIncompleteDraft) {
      throw ApiError.unprocessable(
        'Pre-generation validation failed: required fields are missing or invalid',
        'PRE_GENERATION_VALIDATION_FAILED',
        validationReport
      );
    }

    const generatedDocumentNumber = await generateBusinessNumber({
      companyId,
      prefix: typeMeta.prefix
    });
    const generationGroupId = crypto.randomUUID();
    const templateEntry = getTemplateRenderer(payload.documentType);
    const templateVersion = template?.templateVersion || templateEntry.version;

    const initialStatus = !validationReport.valid
      ? GENERATION_STATUS.NEEDS_INFORMATION
      : GENERATION_STATUS.GENERATION_PENDING;

    const genDoc = await generatedDocumentRepository.create({
      companyId,
      generationGroupId,
      generatedDocumentNumber,
      documentType: payload.documentType,
      title: payload.title || `${typeMeta.label} - ${generatedDocumentNumber}`,
      status: initialStatus,
      sourceEntityType: payload.sourceEntityType,
      sourceEntityId: payload.sourceEntityId,
      relatedEntities: resolved.relatedEntities,
      generationVersion: 1,
      isLatestVersion: true,
      templateId: template?._id || null,
      templateVersion,
      brandingSnapshot: resolved.brandingSnapshot,
      sourceSnapshot: resolved.sourceSnapshot,
      manualEdits: payload.manualOverrides || {},
      effectiveData: resolved.effectiveData,
      fieldMappings: resolved.fieldMappings,
      financialSnapshot: resolved.financialSnapshot,
      validationResults: validationReport,
      missingFields: validationReport.missingFields,
      warnings: validationReport.warnings,
      generatedBy: userId,
      history: [
        {
          action: initialStatus === GENERATION_STATUS.NEEDS_INFORMATION
            ? 'SAVED_NEEDS_INFORMATION'
            : 'GENERATION_STARTED',
          fromStatus: null,
          toStatus: initialStatus,
          generationVersion: 1,
          changedBy: userId,
          changedAt: new Date(),
          note: initialStatus === GENERATION_STATUS.NEEDS_INFORMATION
            ? 'Saved incomplete draft awaiting missing information'
            : 'Document generation initiated'
        }
      ]
    });

    // Seed atomic version counter for this generationGroupId
    await Counter.findOneAndUpdate(
      { companyId, sequenceKey: `GEN_VER_${generationGroupId}` },
      { $setOnInsert: { seq: 1 } },
      { upsert: true, new: true }
    ).exec();

    if (initialStatus === GENERATION_STATUS.NEEDS_INFORMATION) {
      return genDoc;
    }

    return this._renderAndFinalize({
      companyId,
      userId,
      genDoc,
      templateEntry,
      requestMeta
    });
  }

  async _renderAndFinalize({ companyId, userId, genDoc, templateEntry, requestMeta }) {
    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_GENERATION_STARTED,
      resourceType: 'GeneratedDocument',
      resourceId: genDoc._id,
      metadata: {
        ...requestMeta,
        generatedDocumentNumber: genDoc.generatedDocumentNumber,
        documentType: genDoc.documentType,
        generationVersion: genDoc.generationVersion
      }
    });

    try {
      const html = templateEntry.renderHtml({
        documentNumber: genDoc.generatedDocumentNumber,
        generationVersion: genDoc.generationVersion,
        branding: genDoc.brandingSnapshot,
        effectiveData: genDoc.effectiveData,
        financialSnapshot: genDoc.financialSnapshot
      });

      const pdfBuffer = await getPdfRenderer().renderHtmlToPdf({
        html,
        documentNumber: genDoc.generatedDocumentNumber,
        footerText: genDoc.brandingSnapshot?.footerText
      });

      const storedDoc = await this._storeRenderedPdfAsPhase3Document({
        companyId,
        userId,
        documentType: genDoc.documentType,
        generatedDocumentNumber: genDoc.generatedDocumentNumber,
        generationVersion: genDoc.generationVersion,
        sourceEntityType: genDoc.sourceEntityType,
        sourceEntityId: genDoc.sourceEntityId,
        relatedEntities: genDoc.relatedEntities || [],
        pdfBuffer,
        existingDocumentId: null
      });

      const finalized = await generatedDocumentRepository.updateByIdForCompany(
        genDoc._id,
        companyId,
        {
          status: GENERATION_STATUS.GENERATED,
          renderedFileDocumentId: storedDoc._id,
          generatedAt: new Date(),
          errorCode: null,
          errorMessage: null,
          $push: {
            history: {
              action: 'PDF_GENERATED',
              fromStatus: genDoc.status,
              toStatus: GENERATION_STATUS.GENERATED,
              generationVersion: genDoc.generationVersion,
              changedBy: userId,
              changedAt: new Date(),
              note: `Rendered PDF stored as ${storedDoc.documentNumber}`
            }
          }
        }
      );

      await auditService.record({
        companyId,
        userId,
        action: AUDIT_ACTIONS.DOCUMENT_GENERATED,
        resourceType: 'GeneratedDocument',
        resourceId: genDoc._id,
        metadata: {
          ...requestMeta,
          generatedDocumentNumber: genDoc.generatedDocumentNumber,
          generationVersion: genDoc.generationVersion,
          renderedFileDocumentId: String(storedDoc._id),
          checksumSHA256: storedDoc.checksumSHA256
        }
      });

      return finalized;
    } catch (err) {
      const failure = buildSafeRendererFailure(err);

      logger.error(
        {
          companyId: String(companyId),
          generatedDocumentId: String(genDoc._id),
          generatedDocumentNumber: genDoc.generatedDocumentNumber,
          errorCode: failure.errorCode,
          err
        },
        'Generated document PDF rendering failed'
      );

      try {
        await generatedDocumentRepository.updateByIdForCompany(genDoc._id, companyId, {
          status: GENERATION_STATUS.FAILED,
          errorCode: failure.errorCode,
          errorMessage: failure.errorMessage,
          $push: {
            history: {
              action: 'GENERATION_FAILED',
              fromStatus: genDoc.status,
              toStatus: GENERATION_STATUS.FAILED,
              generationVersion: genDoc.generationVersion,
              changedBy: userId,
              changedAt: new Date(),
              note: failure.historyNote
            }
          }
        });
      } catch (persistErr) {
        logger.error(
          {
            companyId: String(companyId),
            generatedDocumentId: String(genDoc._id),
            persistErr
          },
          'Failed to persist FAILED status on GeneratedDocument after render error'
        );
      }

      await auditService
        .record({
          companyId,
          userId,
          action: AUDIT_ACTIONS.DOCUMENT_GENERATION_FAILED,
          resourceType: 'GeneratedDocument',
          resourceId: genDoc._id,
          metadata: {
            ...requestMeta,
            generatedDocumentNumber: genDoc.generatedDocumentNumber,
            errorCode: failure.errorCode,
            errorMessage: failure.errorMessage
          }
        })
        .catch((auditErr) => {
          logger.error({ auditErr, generatedDocumentId: String(genDoc._id) }, 'Failed to write failure audit log');
        });

      throw failure.httpError;
    }
  }

  async listGeneratedDocuments({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = {};

    if (query.documentType) filter.documentType = query.documentType;
    if (query.status) filter.status = query.status;
    if (query.sourceEntityType) filter.sourceEntityType = query.sourceEntityType;
    if (query.sourceEntityId) filter.sourceEntityId = query.sourceEntityId;
    if (query.latestOnly === 'true') filter.isLatestVersion = true;
    if (query.search) {
      const regex = buildSearchRegex(query.search);
      filter.$or = [{ generatedDocumentNumber: regex }, { title: regex }];
    }

    return generatedDocumentRepository.findPaginatedForCompany(companyId, {
      filter,
      page,
      limit,
      sort: { createdAt: -1 },
      populate: [
        {
          path: 'renderedFileDocumentId',
          select: 'documentNumber originalFileName fileSize checksumSHA256 status versionNumber'
        },
        { path: 'generatedBy', select: 'name email' },
        { path: 'approvedBy', select: 'name email' }
      ]
    });
  }

  async getGeneratedDocumentById({ companyId, generatedDocumentId }) {
    const doc = await generatedDocumentRepository.findByIdForCompany(
      generatedDocumentId,
      companyId,
      {
        populate: [
          {
            path: 'renderedFileDocumentId',
            select: 'documentNumber originalFileName fileSize checksumSHA256 status versionNumber'
          },
          { path: 'generatedBy', select: 'name email' },
          { path: 'approvedBy', select: 'name email' }
        ]
      }
    );
    if (!doc) {
      throw ApiError.notFound('Generated document not found', 'GENERATED_DOCUMENT_NOT_FOUND');
    }
    return doc;
  }

  async getExistingPreview({ companyId, generatedDocumentId }) {
    const doc = await this.getGeneratedDocumentById({ companyId, generatedDocumentId });
    const templateEntry = getTemplateRenderer(doc.documentType);
    const htmlPreview = templateEntry.renderHtml({
      documentNumber: doc.generatedDocumentNumber,
      generationVersion: doc.generationVersion,
      branding: doc.brandingSnapshot,
      effectiveData: doc.effectiveData,
      financialSnapshot: doc.financialSnapshot
    });

    return {
      generatedDocument: doc,
      htmlPreview
    };
  }

  async getDownloadUrl({ companyId, generatedDocumentId, userId, requestMeta = {} }) {
    const genDoc = await generatedDocumentRepository.findByIdForCompany(
      generatedDocumentId,
      companyId
    );
    if (!genDoc) {
      throw ApiError.notFound('Generated document not found', 'GENERATED_DOCUMENT_NOT_FOUND');
    }

    if (!genDoc.renderedFileDocumentId) {
      throw ApiError.unprocessable(
        'No rendered PDF file exists for this generation record yet',
        'PDF_NOT_RENDERED'
      );
    }

    const download = await documentService.generateDownloadUrl({
      companyId,
      documentId: genDoc.renderedFileDocumentId,
      userId,
      requestMeta
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.GENERATED_DOCUMENT_DOWNLOADED,
      resourceType: 'GeneratedDocument',
      resourceId: genDoc._id,
      metadata: {
        ...requestMeta,
        generatedDocumentNumber: genDoc.generatedDocumentNumber,
        generationVersion: genDoc.generationVersion
      }
    });

    return {
      generatedDocumentId: String(genDoc._id),
      generatedDocumentNumber: genDoc.generatedDocumentNumber,
      generationVersion: genDoc.generationVersion,
      ...download
    };
  }

  async getVersions({ companyId, generatedDocumentId }) {
    const genDoc = await generatedDocumentRepository.findByIdForCompany(
      generatedDocumentId,
      companyId
    );
    if (!genDoc) {
      throw ApiError.notFound('Generated document not found', 'GENERATED_DOCUMENT_NOT_FOUND');
    }
    return generatedDocumentRepository.findVersionsByGroup(companyId, genDoc.generationGroupId);
  }

  async updateGeneratedDocument({
    companyId,
    generatedDocumentId,
    userId,
    payload,
    requestMeta = {}
  }) {
    const existing = await generatedDocumentRepository.findByIdForCompany(
      generatedDocumentId,
      companyId
    );
    if (!existing) {
      throw ApiError.notFound('Generated document not found', 'GENERATED_DOCUMENT_NOT_FOUND');
    }

    if (
      [
        GENERATION_STATUS.APPROVED,
        GENERATION_STATUS.SUPERSEDED,
        GENERATION_STATUS.ARCHIVED
      ].includes(existing.status)
    ) {
      throw ApiError.unprocessable(
        `Generated document in status ${existing.status} cannot be edited in place. Use POST /:id/regenerate to create a new version.`,
        'GENERATED_DOCUMENT_IMMUTABLE'
      );
    }

    const mergedManualEdits = {
      ...(existing.manualEdits || {}),
      ...(payload.manualOverrides || {})
    };
    const nextFieldMappings = [...(existing.fieldMappings || []).map((f) => f.toObject())];
    const effectiveData = applyManualOverrides(
      existing.sourceSnapshot,
      mergedManualEdits,
      nextFieldMappings
    );

    const typeMeta = GENERATED_DOCUMENT_TYPE_META[existing.documentType];
    let financialSnapshot = existing.financialSnapshot;
    if (
      effectiveData.lineItems?.length > 0 &&
      (typeMeta.requiresFinancials || effectiveData.lineItems.some((li) => li.unitPrice > 0))
    ) {
      const charges = [];
      if (Number(effectiveData.chargesBreakdown?.freightCharge || 0) > 0) {
        charges.push({
          label: 'Freight Charges',
          amount: Number(effectiveData.chargesBreakdown.freightCharge)
        });
      }
      if (Number(effectiveData.chargesBreakdown?.insuranceCharge || 0) > 0) {
        charges.push({
          label: 'Insurance Charges',
          amount: Number(effectiveData.chargesBreakdown.insuranceCharge)
        });
      }
      for (const extra of effectiveData.chargesBreakdown?.otherCharges || []) {
        charges.push({ label: extra.label, amount: Number(extra.amount) });
      }

      const calc = calculateDocumentFinancials({
        lineItems: effectiveData.lineItems,
        discount: effectiveData.discount,
        additionalCharges: charges,
        tax: effectiveData.tax
      });
      effectiveData.lineItems = effectiveData.lineItems.map((orig, idx) => ({
        ...orig,
        ...calc.lineItems[idx]
      }));
      financialSnapshot = {
        currency: effectiveData.tradeTerms?.currency || 'USD',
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

    const validationReport = validateBeforeGeneration({
      documentType: existing.documentType,
      effectiveData,
      financialSnapshot
    });

    let nextStatus = existing.status;
    let renderedFileDocumentId = existing.renderedFileDocumentId;
    let generatedAt = existing.generatedAt;

    if (!validationReport.valid) {
      nextStatus = GENERATION_STATUS.NEEDS_INFORMATION;
    } else if (payload.reRenderPdf !== false) {
      const templateEntry = getTemplateRenderer(existing.documentType);
      const html = templateEntry.renderHtml({
        documentNumber: existing.generatedDocumentNumber,
        generationVersion: existing.generationVersion,
        branding: existing.brandingSnapshot,
        effectiveData,
        financialSnapshot
      });
      const pdfBuffer = await getPdfRenderer().renderHtmlToPdf({
        html,
        documentNumber: existing.generatedDocumentNumber,
        footerText: existing.brandingSnapshot?.footerText
      });
      const storedDoc = await this._storeRenderedPdfAsPhase3Document({
        companyId,
        userId,
        documentType: existing.documentType,
        generatedDocumentNumber: existing.generatedDocumentNumber,
        generationVersion: existing.generationVersion,
        sourceEntityType: existing.sourceEntityType,
        sourceEntityId: existing.sourceEntityId,
        relatedEntities: existing.relatedEntities || [],
        pdfBuffer,
        existingDocumentId: existing.renderedFileDocumentId
      });
      renderedFileDocumentId = storedDoc._id;
      generatedAt = new Date();
      nextStatus = GENERATION_STATUS.GENERATED;
    }

    const updated = await generatedDocumentRepository.updateByIdForCompany(
      generatedDocumentId,
      companyId,
      {
        title: payload.title || existing.title,
        manualEdits: mergedManualEdits,
        effectiveData,
        fieldMappings: nextFieldMappings,
        financialSnapshot,
        validationResults: validationReport,
        missingFields: validationReport.missingFields,
        warnings: validationReport.warnings,
        status: nextStatus,
        renderedFileDocumentId,
        generatedAt,
        $push: {
          history: {
            action: 'MANUAL_EDIT_APPLIED',
            fromStatus: existing.status,
            toStatus: nextStatus,
            generationVersion: existing.generationVersion,
            changedBy: userId,
            changedAt: new Date(),
            note: 'Updated document edits and recalculated fields'
          }
        }
      }
    );

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.GENERATED_DOCUMENT_UPDATED,
      resourceType: 'GeneratedDocument',
      resourceId: generatedDocumentId,
      metadata: {
        ...requestMeta,
        generatedDocumentNumber: updated.generatedDocumentNumber,
        status: updated.status
      }
    });

    return updated;
  }

  async regenerateDocument({
    companyId,
    generatedDocumentId,
    userId,
    payload = {},
    requestMeta = {}
  }) {
    const existing = await generatedDocumentRepository.findByIdForCompany(
      generatedDocumentId,
      companyId
    );
    if (!existing) {
      throw ApiError.notFound('Generated document not found', 'GENERATED_DOCUMENT_NOT_FOUND');
    }

    const template = await documentTemplateRepository.findActiveTemplate({
      companyId,
      documentType: existing.documentType,
      templateId: payload.templateId || existing.templateId || null
    });

    const manualOverrides = {
      ...(existing.manualEdits || {}),
      ...(payload.manualOverrides || {})
    };

    const resolved = await resolveDocumentSourceData({
      companyId,
      documentType: existing.documentType,
      sourceEntityType: existing.sourceEntityType,
      sourceEntityId: existing.sourceEntityId,
      approvedProcessingId: payload.approvedProcessingId || null,
      manualOverrides,
      brandingOverrides: payload.branding || {},
      template
    });

    const validationReport = validateBeforeGeneration({
      documentType: existing.documentType,
      effectiveData: resolved.effectiveData,
      financialSnapshot: resolved.financialSnapshot,
      conflicts: resolved.conflicts,
      unverifiedHsWarnings: resolved.unverifiedHsWarnings,
      validationRules: template?.validationRules || {}
    });

    if (!validationReport.valid) {
      throw ApiError.unprocessable(
        'Pre-generation validation failed during regeneration',
        'PRE_GENERATION_VALIDATION_FAILED',
        validationReport
      );
    }

    const counter = await Counter.findOneAndUpdate(
      { companyId, sequenceKey: `GEN_VER_${existing.generationGroupId}` },
      { $inc: { seq: 1 } },
      { upsert: true, new: true }
    ).exec();
    const nextVersion = Math.max(counter.seq, existing.generationVersion + 1);

    const templateEntry = getTemplateRenderer(existing.documentType);

    const newGenDoc = await runInTransaction(async (session) => {
      await generatedDocumentRepository.markPreviousVersionsNotLatest(
        companyId,
        existing.generationGroupId,
        existing._id,
        session
      );

      // Mark previous version SUPERSEDED and not latest while preserving its snapshot & PDF
      await generatedDocumentRepository.updateByIdForCompany(
        existing._id,
        companyId,
        {
          isLatestVersion: false,
          status: GENERATION_STATUS.SUPERSEDED,
          $push: {
            history: {
              action: 'SUPERSEDED',
              fromStatus: existing.status,
              toStatus: GENERATION_STATUS.SUPERSEDED,
              generationVersion: existing.generationVersion,
              changedBy: userId,
              changedAt: new Date(),
              note: `Superseded by regeneration v${nextVersion}`
            }
          }
        },
        { session }
      );

      return generatedDocumentRepository.create(
        {
          companyId,
          generationGroupId: existing.generationGroupId,
          generatedDocumentNumber: existing.generatedDocumentNumber,
          documentType: existing.documentType,
          title: payload.title || existing.title,
          status: GENERATION_STATUS.GENERATION_PENDING,
          sourceEntityType: existing.sourceEntityType,
          sourceEntityId: existing.sourceEntityId,
          relatedEntities: resolved.relatedEntities,
          generationVersion: nextVersion,
          isLatestVersion: true,
          parentGeneratedDocumentId: existing._id,
          templateId: template?._id || existing.templateId,
          templateVersion: template?.templateVersion || templateEntry.version,
          brandingSnapshot: resolved.brandingSnapshot,
          sourceSnapshot: resolved.sourceSnapshot,
          manualEdits: manualOverrides,
          effectiveData: resolved.effectiveData,
          fieldMappings: resolved.fieldMappings,
          financialSnapshot: resolved.financialSnapshot,
          validationResults: validationReport,
          missingFields: validationReport.missingFields,
          warnings: validationReport.warnings,
          generatedBy: userId,
          history: [
            {
              action: 'REGENERATION_STARTED',
              fromStatus: null,
              toStatus: GENERATION_STATUS.GENERATION_PENDING,
              generationVersion: nextVersion,
              changedBy: userId,
              changedAt: new Date(),
              note: `Regenerated from v${existing.generationVersion}`
            }
          ]
        },
        session
      );
    });

    const finalized = await this._renderAndFinalize({
      companyId,
      userId,
      genDoc: newGenDoc,
      templateEntry,
      requestMeta
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.GENERATED_DOCUMENT_REGENERATED,
      resourceType: 'GeneratedDocument',
      resourceId: finalized._id,
      metadata: {
        ...requestMeta,
        generatedDocumentNumber: finalized.generatedDocumentNumber,
        generationVersion: finalized.generationVersion,
        parentGeneratedDocumentId: String(existing._id)
      }
    });

    await staleValidationService.markStaleForEntity({
      companyId,
      entityType: finalized.sourceEntityType,
      entityId: finalized.sourceEntityId,
      reason: `Generated document ${finalized.generatedDocumentNumber} regenerated as v${finalized.generationVersion}`
    });

    return finalized;
  }

  async approve({ companyId, generatedDocumentId, userId, comment = '', requestMeta = {} }) {
    const existing = await generatedDocumentRepository.findByIdForCompany(
      generatedDocumentId,
      companyId
    );
    if (!existing) {
      throw ApiError.notFound('Generated document not found', 'GENERATED_DOCUMENT_NOT_FOUND');
    }

    if (
      ![GENERATION_STATUS.GENERATED, GENERATION_STATUS.UNDER_REVIEW].includes(existing.status)
    ) {
      throw ApiError.unprocessable(
        `Generated document in status ${existing.status} cannot be approved`,
        'GENERATED_DOCUMENT_NOT_APPROVABLE'
      );
    }

    const updated = await generatedDocumentRepository.updateByIdForCompany(
      generatedDocumentId,
      companyId,
      {
        status: GENERATION_STATUS.APPROVED,
        reviewedBy: userId,
        approvedBy: userId,
        approvedAt: new Date(),
        rejectionReason: '',
        $push: {
          history: {
            action: 'APPROVED',
            fromStatus: existing.status,
            toStatus: GENERATION_STATUS.APPROVED,
            generationVersion: existing.generationVersion,
            changedBy: userId,
            changedAt: new Date(),
            note: sanitizeTextForDb(comment || 'Generated document approved', MAX_HISTORY_NOTE_LENGTH)
          }
        }
      }
    );

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.GENERATED_DOCUMENT_APPROVED,
      resourceType: 'GeneratedDocument',
      resourceId: generatedDocumentId,
      metadata: {
        ...requestMeta,
        generatedDocumentNumber: updated.generatedDocumentNumber,
        generationVersion: updated.generationVersion
      }
    });

    await staleValidationService.markStaleForEntity({
      companyId,
      entityType: updated.sourceEntityType,
      entityId: updated.sourceEntityId,
      reason: `Generated document ${updated.generatedDocumentNumber} approved`
    });

    return updated;
  }

  async reject({ companyId, generatedDocumentId, userId, reason, requestMeta = {} }) {
    const existing = await generatedDocumentRepository.findByIdForCompany(
      generatedDocumentId,
      companyId
    );
    if (!existing) {
      throw ApiError.notFound('Generated document not found', 'GENERATED_DOCUMENT_NOT_FOUND');
    }

    if (
      ![GENERATION_STATUS.GENERATED, GENERATION_STATUS.UNDER_REVIEW].includes(existing.status)
    ) {
      throw ApiError.unprocessable(
        `Generated document in status ${existing.status} cannot be rejected`,
        'GENERATED_DOCUMENT_NOT_REJECTABLE'
      );
    }

    const updated = await generatedDocumentRepository.updateByIdForCompany(
      generatedDocumentId,
      companyId,
      {
        status: GENERATION_STATUS.REJECTED,
        reviewedBy: userId,
        rejectionReason: reason,
        $push: {
          history: {
            action: 'REJECTED',
            fromStatus: existing.status,
            toStatus: GENERATION_STATUS.REJECTED,
            generationVersion: existing.generationVersion,
            changedBy: userId,
            changedAt: new Date(),
            note: sanitizeTextForDb(reason, MAX_HISTORY_NOTE_LENGTH)
          }
        }
      }
    );

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.GENERATED_DOCUMENT_REJECTED,
      resourceType: 'GeneratedDocument',
      resourceId: generatedDocumentId,
      metadata: {
        ...requestMeta,
        generatedDocumentNumber: updated.generatedDocumentNumber,
        generationVersion: updated.generationVersion,
        reason
      }
    });

    return updated;
  }

  async archive({ companyId, generatedDocumentId, userId, reason = '', requestMeta = {} }) {
    const existing = await generatedDocumentRepository.findByIdForCompany(
      generatedDocumentId,
      companyId
    );
    if (!existing) {
      throw ApiError.notFound('Generated document not found', 'GENERATED_DOCUMENT_NOT_FOUND');
    }

    if (existing.status === GENERATION_STATUS.ARCHIVED) {
      return existing;
    }

    const updated = await generatedDocumentRepository.updateByIdForCompany(
      generatedDocumentId,
      companyId,
      {
        status: GENERATION_STATUS.ARCHIVED,
        $push: {
          history: {
            action: 'ARCHIVED',
            fromStatus: existing.status,
            toStatus: GENERATION_STATUS.ARCHIVED,
            generationVersion: existing.generationVersion,
            changedBy: userId,
            changedAt: new Date(),
            note: sanitizeTextForDb(reason || 'Generated document archived', MAX_HISTORY_NOTE_LENGTH)
          }
        }
      }
    );

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.GENERATED_DOCUMENT_ARCHIVED,
      resourceType: 'GeneratedDocument',
      resourceId: generatedDocumentId,
      metadata: {
        ...requestMeta,
        generatedDocumentNumber: updated.generatedDocumentNumber,
        generationVersion: updated.generationVersion
      }
    });

    return updated;
  }
}

export const documentGenerationService = new DocumentGenerationService();
