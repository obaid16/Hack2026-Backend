import { env } from '../config/environment.js';
import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { DOMAIN_EVENT_TYPES } from '../constants/automation.js';
import { publishDomainEvent } from '../events/domainEvents.js';
import {
  DOCUMENT_DOWNLOADABLE_STATUSES,
  DOCUMENT_STATUS
} from '../constants/documentStatuses.js';
import {
  FIELD_REVIEW_STATUS,
  PROCESSING_STATUS
} from '../constants/processingStatuses.js';
import { getAiServiceClient } from '../integrations/ai/aiService.client.js';
import {
  enqueueAiProcessingJob,
  registerAiProcessingExecutor
} from '../jobs/documentProcessing.jobs.js';
import { aiUsageLogRepository } from '../repositories/aiUsageLog.repository.js';
import { documentRepository } from '../repositories/document.repository.js';
import { documentProcessingRepository } from '../repositories/documentProcessing.repository.js';
import { documentVersionRepository } from '../repositories/documentVersion.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { generateBusinessNumber } from '../utils/numberGenerator.js';
import { parsePagination } from '../utils/pagination.js';
import { auditService } from './audit.service.js';
import { getStorageProvider } from './storage/storage.factory.js';

class DocumentProcessingService {
  constructor() {
    registerAiProcessingExecutor((jobData) => this.executeProcessingJob(jobData));
  }

  async requestProcessing({ companyId, documentId, userId, payload = {}, requestMeta = {} }) {
    if (!env.AI_PROCESSING_ENABLED) {
      throw new ApiError(
        503,
        'AI document processing is currently disabled by configuration',
        'AI_PROCESSING_DISABLED'
      );
    }

    const doc = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!doc || doc.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    if (!DOCUMENT_DOWNLOADABLE_STATUSES.has(doc.status)) {
      throw ApiError.unprocessable(
        `Document in status ${doc.status} cannot be processed`,
        'DOCUMENT_NOT_PROCESSABLE'
      );
    }

    const targetVersionNumber = payload.versionNumber || doc.versionNumber;
    const versionDoc = await documentVersionRepository.findVersionForDocument(
      companyId,
      documentId,
      targetVersionNumber
    );
    if (!versionDoc || versionDoc.status !== 'AVAILABLE') {
      throw ApiError.unprocessable(
        `Document version v${targetVersionNumber} is not available for processing`,
        'DOCUMENT_VERSION_NOT_AVAILABLE'
      );
    }

    if (payload.idempotencyKey) {
      const existingByKey = await documentProcessingRepository.findByIdempotencyKey(
        companyId,
        payload.idempotencyKey
      );
      if (existingByKey) {
        return {
          processing: existingByKey,
          deduplicated: true,
          queue: { mode: 'idempotent-replay' }
        };
      }
    }

    const activeJob = await documentProcessingRepository.findActiveForVersion(
      companyId,
      versionDoc._id
    );
    if (activeJob) {
      throw ApiError.conflict(
        `Processing job ${activeJob.processingNumber} is already active for this document version`,
        'PROCESSING_ALREADY_IN_PROGRESS'
      );
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const dailyCount = await documentProcessingRepository.countCompanyRequestsSince(
      companyId,
      since
    );
    if (dailyCount >= env.AI_DAILY_LIMIT_PER_COMPANY) {
      throw ApiError.tooManyRequests(
        `Company daily AI processing limit (${env.AI_DAILY_LIMIT_PER_COMPANY}) reached`,
        'AI_DAILY_LIMIT_EXCEEDED'
      );
    }

    const processingNumber = await generateBusinessNumber({ companyId, prefix: 'PRC' });

    const processing = await documentProcessingRepository.create({
      companyId,
      documentId: doc._id,
      documentVersionId: versionDoc._id,
      processingNumber,
      idempotencyKey: payload.idempotencyKey || null,
      documentCategory: doc.category,
      status: PROCESSING_STATUS.QUEUED,
      requestedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_PROCESSING_QUEUED,
      resourceType: 'DocumentProcessing',
      resourceId: processing._id,
      metadata: {
        ...requestMeta,
        processingNumber: processing.processingNumber,
        documentId: String(doc._id),
        documentVersionId: String(versionDoc._id)
      }
    });

    const queue = await enqueueAiProcessingJob({
      companyId,
      processingId: processing._id
    });

    return {
      processing,
      deduplicated: false,
      queue
    };
  }

  /**
   * Executes the asynchronous OCR + AI extraction + deterministic validation pipeline.
   */
  async executeProcessingJob({ companyId, processingId }) {
    const processing = await documentProcessingRepository.findByIdForCompany(
      processingId,
      companyId
    );
    if (!processing) {
      return null;
    }

    if (
      [
        PROCESSING_STATUS.CANCELLED,
        PROCESSING_STATUS.REVIEW_REQUIRED,
        PROCESSING_STATUS.COMPLETED
      ].includes(processing.status)
    ) {
      return processing;
    }

    const startedAt = new Date();
    await documentProcessingRepository.updateByIdForCompany(processingId, companyId, {
      status: PROCESSING_STATUS.DOWNLOADING,
      startedAt
    });

    try {
      const versionDoc = await documentVersionRepository.findByIdForCompany(
        processing.documentVersionId,
        companyId
      );
      if (!versionDoc) {
        throw ApiError.notFound('Target document version not found', 'DOCUMENT_VERSION_NOT_FOUND');
      }

      const storage = getStorageProvider();
      const exists = await storage.headObject(versionDoc.storageKey);
      if (!exists) {
        throw ApiError.notFound(
          'Document object missing from storage',
          'STORAGE_OBJECT_NOT_FOUND'
        );
      }

      const downloadInfo = await storage.generateDownloadUrl({
        storageKey: versionDoc.storageKey,
        fileName: versionDoc.originalFileName,
        contentType: versionDoc.mimeType
      });

      await documentProcessingRepository.updateByIdForCompany(processingId, companyId, {
        status: PROCESSING_STATUS.OCR_PROCESSING
      });

      const aiClient = getAiServiceClient();
      const aiResponse = await aiClient.processDocument({
        processingId: String(processing._id),
        companyId: String(companyId),
        documentId: String(processing.documentId),
        documentVersionId: String(processing.documentVersionId),
        documentCategory: processing.documentCategory,
        mimeType: versionDoc.mimeType,
        fileExtension: versionDoc.fileExtension,
        downloadUrl: downloadInfo.downloadUrl,
        maxPages: env.AI_MAX_PAGES_PER_DOCUMENT
      });

      await documentProcessingRepository.updateByIdForCompany(processingId, companyId, {
        status: PROCESSING_STATUS.VALIDATING
      });

      const normalizedFields = (aiResponse.extractedFields || []).map((field) => ({
        fieldKey: field.fieldKey,
        fieldLabel: field.fieldLabel,
        section: field.section || 'header',
        lineItemIndex: field.lineItemIndex ?? null,
        originalValue: field.value ?? null,
        value: field.value ?? null,
        confidence: typeof field.confidence === 'number' ? field.confidence : 0,
        source: {
          documentId: processing.documentId,
          documentVersionId: processing.documentVersionId,
          page: field.source?.page ?? null,
          evidenceText: field.source?.evidenceText ?? null
        },
        reviewStatus: FIELD_REVIEW_STATUS.PENDING
      }));

      const completed = await documentProcessingRepository.updateByIdForCompany(
        processingId,
        companyId,
        {
          detectedDocumentType: aiResponse.detectedDocumentType || 'UNKNOWN',
          status: PROCESSING_STATUS.REVIEW_REQUIRED,
          ocrProvider: aiResponse.ocrProvider || null,
          aiProvider: aiResponse.aiProvider || null,
          ocrOutputReference: {
            pageCount: aiResponse.ocrSummary?.pageCount || 0,
            tableCount: aiResponse.ocrSummary?.tableCount || 0,
            textLength: aiResponse.ocrSummary?.textLength || 0,
            textSha256: aiResponse.ocrSummary?.textSha256 || null,
            providerMetadata: aiResponse.ocrSummary?.providerMetadata || {}
          },
          rawAiOutput: aiResponse.rawAiOutput || null,
          extractedFields: normalizedFields,
          confidenceSummary: aiResponse.confidenceSummary || {},
          missingFields: aiResponse.missingFields || [],
          ambiguousFields: aiResponse.ambiguousFields || [],
          lowConfidenceFields: aiResponse.lowConfidenceFields || [],
          warnings: aiResponse.warnings || [],
          validationErrors: aiResponse.validationErrors || [],
          errorCode: null,
          errorMessage: null,
          completedAt: new Date()
        }
      );

      // Update Document status to UNDER_REVIEW if currently AVAILABLE
      const doc = await documentRepository.findByIdForCompany(processing.documentId, companyId);
      if (doc && doc.status === DOCUMENT_STATUS.AVAILABLE) {
        await documentRepository.updateByIdForCompany(doc._id, companyId, {
          status: DOCUMENT_STATUS.UNDER_REVIEW,
          $push: {
            history: {
              action: 'AI_EXTRACTION_READY_FOR_REVIEW',
              fromStatus: doc.status,
              toStatus: DOCUMENT_STATUS.UNDER_REVIEW,
              versionNumber: doc.versionNumber,
              changedBy: processing.requestedBy,
              changedAt: new Date(),
              note: `AI extraction ${processing.processingNumber} ready for human review`
            }
          }
        });
      }

      if (aiResponse.usage) {
        await aiUsageLogRepository.create({
          companyId,
          processingId: processing._id,
          documentId: processing.documentId,
          provider: aiResponse.usage.provider || aiResponse.aiProvider || 'openai',
          model: aiResponse.usage.model || null,
          ocrProvider: aiResponse.usage.ocrProvider || aiResponse.ocrProvider || null,
          inputTokens: aiResponse.usage.inputTokens || 0,
          outputTokens: aiResponse.usage.outputTokens || 0,
          pagesProcessed: aiResponse.usage.pagesProcessed || 0,
          processingDurationMs: aiResponse.usage.processingDurationMs || 0,
          estimatedCost: aiResponse.usage.estimatedCost ?? null,
          currency: aiResponse.usage.currency ?? null,
          costKnown: Boolean(aiResponse.usage.costKnown)
        });
      }

      await auditService.record({
        companyId,
        userId: processing.requestedBy,
        action: AUDIT_ACTIONS.DOCUMENT_PROCESSING_COMPLETED,
        resourceType: 'DocumentProcessing',
        resourceId: processing._id,
        metadata: {
          processingNumber: processing.processingNumber,
          detectedDocumentType: completed.detectedDocumentType,
          extractedFieldCount: normalizedFields.length,
          missingFieldCount: completed.missingFields.length
        }
      });

      await publishDomainEvent({
        companyId,
        eventType: DOMAIN_EVENT_TYPES.DOCUMENT_PROCESSING_COMPLETED,
        resourceType: 'DocumentProcessing',
        resourceId: completed._id,
        actorId: processing.requestedBy,
        payload: {
          processingNumber: processing.processingNumber,
          documentId: String(processing.documentId),
          detectedDocumentType: completed.detectedDocumentType,
          missingFieldCount: completed.missingFields.length
        },
        idempotencyKey: `document.processing.completed:${completed._id}`
      });

      return completed;
    } catch (err) {
      const errorCode = err.code || 'AI_PROCESSING_FAILED';
      const errorMessage = err.message || 'Document AI processing failed';

      const failed = await documentProcessingRepository.updateByIdForCompany(
        processingId,
        companyId,
        {
          status: PROCESSING_STATUS.FAILED,
          errorCode,
          errorMessage,
          completedAt: new Date()
        }
      );

      await auditService.record({
        companyId,
        userId: processing.requestedBy,
        action: AUDIT_ACTIONS.DOCUMENT_PROCESSING_FAILED,
        resourceType: 'DocumentProcessing',
        resourceId: processing._id,
        metadata: {
          processingNumber: processing.processingNumber,
          errorCode,
          errorMessage
        }
      });

      return failed;
    }
  }

  async listDocumentProcessings({ companyId, documentId, query = {} }) {
    const doc = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!doc || doc.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const { page, limit } = parsePagination(query);
    return documentProcessingRepository.findPaginatedForCompany(companyId, {
      filter: { documentId },
      page,
      limit,
      sort: { createdAt: -1 }
    });
  }

  async getProcessingById({ companyId, processingId }) {
    const processing = await documentProcessingRepository.findByIdForCompany(
      processingId,
      companyId
    );
    if (!processing) {
      throw ApiError.notFound('Document processing record not found', 'PROCESSING_NOT_FOUND');
    }
    return processing;
  }

  async getProcessingResult({ companyId, processingId }) {
    const processing = await this.getProcessingById({ companyId, processingId });
    const usage = await aiUsageLogRepository.findByProcessingId(companyId, processingId);
    return { processing, usage };
  }

  async retryProcessing({ companyId, processingId, userId, requestMeta = {} }) {
    const previous = await this.getProcessingById({ companyId, processingId });

    if (![PROCESSING_STATUS.FAILED, PROCESSING_STATUS.CANCELLED].includes(previous.status)) {
      throw ApiError.unprocessable(
        `Only FAILED or CANCELLED processing jobs can be retried (current status: ${previous.status})`,
        'PROCESSING_NOT_RETRYABLE'
      );
    }

    const nextRetryCount = (previous.retryCount || 0) + 1;
    if (nextRetryCount > env.AI_MAX_PROCESSING_ATTEMPTS) {
      throw ApiError.unprocessable(
        `Maximum retry attempts (${env.AI_MAX_PROCESSING_ATTEMPTS}) exceeded`,
        'MAX_RETRIES_EXCEEDED'
      );
    }

    const processingNumber = await generateBusinessNumber({ companyId, prefix: 'PRC' });

    const retryRecord = await documentProcessingRepository.create({
      companyId,
      documentId: previous.documentId,
      documentVersionId: previous.documentVersionId,
      processingNumber,
      documentCategory: previous.documentCategory,
      status: PROCESSING_STATUS.QUEUED,
      retryCount: nextRetryCount,
      parentProcessingId: previous._id,
      requestedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_PROCESSING_RETRY_CREATED,
      resourceType: 'DocumentProcessing',
      resourceId: retryRecord._id,
      metadata: {
        ...requestMeta,
        processingNumber: retryRecord.processingNumber,
        parentProcessingId: String(previous._id),
        retryCount: nextRetryCount
      }
    });

    const queue = await enqueueAiProcessingJob({
      companyId,
      processingId: retryRecord._id
    });

    return {
      processing: retryRecord,
      queue
    };
  }

  async cancelProcessing({ companyId, processingId, userId, requestMeta = {} }) {
    const existing = await this.getProcessingById({ companyId, processingId });

    if (
      ![
        PROCESSING_STATUS.QUEUED,
        PROCESSING_STATUS.DOWNLOADING,
        PROCESSING_STATUS.PREPROCESSING,
        PROCESSING_STATUS.OCR_PROCESSING,
        PROCESSING_STATUS.AI_EXTRACTION
      ].includes(existing.status)
    ) {
      throw ApiError.unprocessable(
        `Processing job in status ${existing.status} cannot be cancelled`,
        'PROCESSING_NOT_CANCELLABLE'
      );
    }

    const updated = await documentProcessingRepository.updateByIdForCompany(
      processingId,
      companyId,
      {
        status: PROCESSING_STATUS.CANCELLED,
        completedAt: new Date()
      }
    );

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_PROCESSING_CANCELLED,
      resourceType: 'DocumentProcessing',
      resourceId: processingId,
      metadata: {
        ...requestMeta,
        processingNumber: updated.processingNumber
      }
    });

    return updated;
  }
}

export const documentProcessingService = new DocumentProcessingService();
