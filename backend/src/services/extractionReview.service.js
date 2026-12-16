import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import {
  EXTRACTION_REVIEW_DECISION,
  FIELD_REVIEW_STATUS,
  PROCESSING_STATUS
} from '../constants/processingStatuses.js';
import { aiUsageLogRepository } from '../repositories/aiUsageLog.repository.js';
import { documentRepository } from '../repositories/document.repository.js';
import { documentProcessingRepository } from '../repositories/documentProcessing.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { auditService } from './audit.service.js';
import { staleValidationService } from './validation/staleValidation.service.js';

class ExtractionReviewService {
  async getReviewPayload({ companyId, processingId }) {
    const processing = await documentProcessingRepository.findByIdForCompany(
      processingId,
      companyId
    );
    if (!processing) {
      throw ApiError.notFound('Document processing record not found', 'PROCESSING_NOT_FOUND');
    }

    const [document, usage] = await Promise.all([
      documentRepository.findByIdForCompany(processing.documentId, companyId),
      aiUsageLogRepository.findByProcessingId(companyId, processingId)
    ]);

    return {
      processing,
      document: document ? document.toJSON() : null,
      usage
    };
  }

  _locateField(processing, fieldId) {
    const field = processing.extractedFields.id(fieldId);
    if (!field) {
      throw ApiError.notFound('Extracted field not found', 'EXTRACTED_FIELD_NOT_FOUND');
    }
    return field;
  }

  _assertReviewableProcessing(processing) {
    if (processing.status !== PROCESSING_STATUS.REVIEW_REQUIRED) {
      throw ApiError.unprocessable(
        `Extraction review is only allowed when status is REVIEW_REQUIRED (current: ${processing.status})`,
        'EXTRACTION_NOT_REVIEWABLE'
      );
    }
  }

  async updateField({ companyId, processingId, fieldId, userId, payload, requestMeta = {} }) {
    const processing = await documentProcessingRepository.findByIdForCompany(
      processingId,
      companyId
    );
    if (!processing) {
      throw ApiError.notFound('Document processing record not found', 'PROCESSING_NOT_FOUND');
    }

    this._assertReviewableProcessing(processing);
    const field = this._locateField(processing, fieldId);

    // Keep field.originalValue immutable; update current value and review metadata only
    if (payload.value !== undefined) {
      field.value = payload.value;
    }
    if (payload.reviewStatus) {
      field.reviewStatus = payload.reviewStatus;
    } else if (payload.value !== undefined) {
      field.reviewStatus =
        field.originalValue === null && payload.value !== null
          ? FIELD_REVIEW_STATUS.MANUAL
          : FIELD_REVIEW_STATUS.EDITED;
    }
    if (payload.reviewComment !== undefined) {
      field.reviewComment = payload.reviewComment;
    }
    field.reviewedBy = userId;
    field.reviewedAt = new Date();

    await processing.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.EXTRACTION_FIELD_UPDATED,
      resourceType: 'DocumentProcessing',
      resourceId: processingId,
      metadata: {
        ...requestMeta,
        fieldId: String(field._id),
        fieldKey: field.fieldKey,
        reviewStatus: field.reviewStatus
      }
    });

    return field;
  }

  async approveField({ companyId, processingId, fieldId, userId, comment = '', requestMeta = {} }) {
    const processing = await documentProcessingRepository.findByIdForCompany(
      processingId,
      companyId
    );
    if (!processing) {
      throw ApiError.notFound('Document processing record not found', 'PROCESSING_NOT_FOUND');
    }

    this._assertReviewableProcessing(processing);
    const field = this._locateField(processing, fieldId);

    field.reviewStatus = FIELD_REVIEW_STATUS.ACCEPTED;
    if (comment) field.reviewComment = comment;
    field.reviewedBy = userId;
    field.reviewedAt = new Date();

    await processing.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.EXTRACTION_FIELD_APPROVED,
      resourceType: 'DocumentProcessing',
      resourceId: processingId,
      metadata: {
        ...requestMeta,
        fieldId: String(field._id),
        fieldKey: field.fieldKey
      }
    });

    return field;
  }

  async rejectField({ companyId, processingId, fieldId, userId, reason, requestMeta = {} }) {
    const processing = await documentProcessingRepository.findByIdForCompany(
      processingId,
      companyId
    );
    if (!processing) {
      throw ApiError.notFound('Document processing record not found', 'PROCESSING_NOT_FOUND');
    }

    this._assertReviewableProcessing(processing);
    const field = this._locateField(processing, fieldId);

    field.reviewStatus = FIELD_REVIEW_STATUS.REJECTED;
    field.reviewComment = reason;
    field.reviewedBy = userId;
    field.reviewedAt = new Date();

    await processing.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.EXTRACTION_FIELD_REJECTED,
      resourceType: 'DocumentProcessing',
      resourceId: processingId,
      metadata: {
        ...requestMeta,
        fieldId: String(field._id),
        fieldKey: field.fieldKey,
        reason
      }
    });

    return field;
  }

  async approveExtraction({ companyId, processingId, userId, comment = '', requestMeta = {} }) {
    const processing = await documentProcessingRepository.findByIdForCompany(
      processingId,
      companyId
    );
    if (!processing) {
      throw ApiError.notFound('Document processing record not found', 'PROCESSING_NOT_FOUND');
    }

    this._assertReviewableProcessing(processing);

    const now = new Date();
    for (const field of processing.extractedFields) {
      if (field.reviewStatus === FIELD_REVIEW_STATUS.PENDING && field.value !== null) {
        field.reviewStatus = FIELD_REVIEW_STATUS.ACCEPTED;
        field.reviewedBy = userId;
        field.reviewedAt = now;
      }
    }

    processing.reviewDecision = EXTRACTION_REVIEW_DECISION.APPROVED;
    processing.status = PROCESSING_STATUS.COMPLETED;
    processing.reviewedBy = userId;
    processing.reviewedAt = now;
    processing.reviewComment = comment;

    await processing.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.EXTRACTION_APPROVED,
      resourceType: 'DocumentProcessing',
      resourceId: processingId,
      metadata: {
        ...requestMeta,
        processingNumber: processing.processingNumber,
        documentId: String(processing.documentId)
      }
    });

    await staleValidationService.markStaleForEntity({
      companyId,
      entityType: 'DOCUMENT',
      entityId: processing.documentId,
      reason: `Extraction ${processing.processingNumber} approved`
    });

    return processing;
  }

  async rejectExtraction({ companyId, processingId, userId, reason, requestMeta = {} }) {
    const processing = await documentProcessingRepository.findByIdForCompany(
      processingId,
      companyId
    );
    if (!processing) {
      throw ApiError.notFound('Document processing record not found', 'PROCESSING_NOT_FOUND');
    }

    this._assertReviewableProcessing(processing);

    processing.reviewDecision = EXTRACTION_REVIEW_DECISION.REJECTED;
    processing.status = PROCESSING_STATUS.COMPLETED;
    processing.reviewedBy = userId;
    processing.reviewedAt = new Date();
    processing.reviewComment = reason;

    await processing.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.EXTRACTION_REJECTED,
      resourceType: 'DocumentProcessing',
      resourceId: processingId,
      metadata: {
        ...requestMeta,
        processingNumber: processing.processingNumber,
        reason
      }
    });

    return processing;
  }
}

export const extractionReviewService = new ExtractionReviewService();
