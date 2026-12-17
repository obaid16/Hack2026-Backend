import mongoose from 'mongoose';
import {
  EXTRACTION_REVIEW_DECISION,
  FIELD_REVIEW_STATUS,
  PROCESSING_STATUS
} from '../constants/processingStatuses.js';

const extractedFieldSchema = new mongoose.Schema(
  {
    fieldKey: { type: String, required: true, trim: true, maxlength: 120 },
    fieldLabel: { type: String, required: true, trim: true, maxlength: 160 },
    section: {
      type: String,
      enum: ['header', 'lineItem', 'totals', 'parties', 'logistics'],
      default: 'header'
    },
    lineItemIndex: { type: Number, default: null },
    originalValue: { type: mongoose.Schema.Types.Mixed, default: null },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
    confidence: { type: Number, min: 0, max: 1, default: 0 },
    source: {
      documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
      documentVersionId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DocumentVersion',
        required: true
      },
      page: { type: Number, min: 1, default: null },
      evidenceText: { type: String, trim: true, maxlength: 2000, default: null }
    },
    reviewStatus: {
      type: String,
      enum: Object.values(FIELD_REVIEW_STATUS),
      default: FIELD_REVIEW_STATUS.PENDING
    },
    reviewComment: { type: String, trim: true, maxlength: 500, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null }
  },
  { _id: true }
);

const documentProcessingSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true
    },
    documentVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentVersion',
      required: true,
      index: true
    },
    processingNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 160,
      default: null
    },
    documentCategory: { type: String, required: true, trim: true, maxlength: 80 },
    detectedDocumentType: { type: String, trim: true, maxlength: 80, default: 'UNKNOWN' },
    status: {
      type: String,
      enum: Object.values(PROCESSING_STATUS),
      default: PROCESSING_STATUS.QUEUED,
      index: true
    },
    ocrProvider: { type: String, trim: true, maxlength: 60, default: null },
    aiProvider: { type: String, trim: true, maxlength: 60, default: null },
    ocrOutputReference: {
      pageCount: { type: Number, default: 0 },
      tableCount: { type: Number, default: 0 },
      textLength: { type: Number, default: 0 },
      textSha256: { type: String, default: null },
      providerMetadata: { type: mongoose.Schema.Types.Mixed, default: () => ({}) }
    },
    rawAiOutput: { type: mongoose.Schema.Types.Mixed, default: null },
    extractedFields: { type: [extractedFieldSchema], default: [] },
    confidenceSummary: {
      totalFields: { type: Number, default: 0 },
      nonNullFields: { type: Number, default: 0 },
      average: { type: Number, default: 0 },
      min: { type: Number, default: 0 },
      lowConfidenceCount: { type: Number, default: 0 }
    },
    missingFields: { type: [mongoose.Schema.Types.Mixed], default: [] },
    ambiguousFields: { type: [mongoose.Schema.Types.Mixed], default: [] },
    lowConfidenceFields: { type: [mongoose.Schema.Types.Mixed], default: [] },
    warnings: { type: [String], default: [] },
    validationErrors: { type: [mongoose.Schema.Types.Mixed], default: [] },
    errorCode: { type: String, trim: true, maxlength: 80, default: null },
    errorMessage: { type: String, trim: true, maxlength: 1000, default: null },
    retryCount: { type: Number, min: 0, default: 0 },
    parentProcessingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentProcessing',
      default: null
    },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewDecision: {
      type: String,
      enum: Object.values(EXTRACTION_REVIEW_DECISION),
      default: EXTRACTION_REVIEW_DECISION.PENDING
    },
    reviewComment: { type: String, trim: true, maxlength: 1000, default: '' }
  },
  {
    timestamps: true,
    collection: 'document_processings',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

documentProcessingSchema.index({ companyId: 1, processingNumber: 1 }, { unique: true });
documentProcessingSchema.index(
  { companyId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string', $gt: '' } } }
);
documentProcessingSchema.index({ companyId: 1, documentId: 1, createdAt: -1 });
documentProcessingSchema.index({ companyId: 1, status: 1, createdAt: -1 });

export const DocumentProcessing = mongoose.model('DocumentProcessing', documentProcessingSchema);
