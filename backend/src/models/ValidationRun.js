import mongoose from 'mongoose';
import {
  VALIDATION_OVERALL_RESULT,
  VALIDATION_PROFILES,
  VALIDATION_RUN_STATUS,
  VALIDATION_SOURCE_ENTITIES,
  SYSTEM_RULESET_VERSION
} from '../constants/validations.js';

const sourceVersionSchema = new mongoose.Schema(
  {
    sourceKind: { type: String, required: true, trim: true },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: String, required: true, trim: true },
    documentId: { type: String, default: null },
    documentVersionId: { type: String, default: null },
    documentNumber: { type: String, default: '' },
    versionNumber: { type: Number, default: 1 },
    approvalStatus: { type: String, default: 'UNSPECIFIED' },
    updatedAt: { type: Date, default: null }
  },
  { _id: false }
);

const validationRunSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    validationNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    validationProfile: {
      type: String,
      enum: Object.values(VALIDATION_PROFILES),
      required: true,
      index: true
    },
    sourceEntityType: {
      type: String,
      enum: VALIDATION_SOURCE_ENTITIES,
      required: true,
      index: true
    },
    sourceEntityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true
    },
    relatedEntities: {
      type: [
        new mongoose.Schema(
          {
            entityType: { type: String, required: true, trim: true },
            entityId: { type: mongoose.Schema.Types.ObjectId, required: true }
          },
          { _id: false }
        )
      ],
      default: []
    },
    explicitSourceIds: {
      documentIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
      generatedDocumentIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
      processingIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
      includeUnreviewedCandidates: { type: Boolean, default: false }
    },
    sourceDocumentIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: []
    },
    sourceDocumentVersions: {
      type: [sourceVersionSchema],
      default: []
    },
    ruleSetVersion: {
      type: String,
      required: true,
      default: SYSTEM_RULESET_VERSION
    },
    status: {
      type: String,
      enum: Object.values(VALIDATION_RUN_STATUS),
      default: VALIDATION_RUN_STATUS.QUEUED,
      index: true
    },
    overallResult: {
      type: String,
      enum: Object.values(VALIDATION_OVERALL_RESULT),
      default: VALIDATION_OVERALL_RESULT.PENDING,
      index: true
    },
    summary: {
      criticalCount: { type: Number, default: 0 },
      highCount: { type: Number, default: 0 },
      mediumCount: { type: Number, default: 0 },
      lowCount: { type: Number, default: 0 },
      infoCount: { type: Number, default: 0 },
      reviewRequiredCount: { type: Number, default: 0 },
      acceptedDifferenceCount: { type: Number, default: 0 },
      waivedCount: { type: Number, default: 0 },
      correctedCount: { type: Number, default: 0 }
    },
    totalChecks: { type: Number, default: 0 },
    passedChecks: { type: Number, default: 0 },
    failedChecks: { type: Number, default: 0 },
    warningChecks: { type: Number, default: 0 },
    unresolvedChecks: { type: Number, default: 0 },
    blockingIssueCount: { type: Number, default: 0 },
    comparisonCoverage: {
      evaluatedPairs: { type: [String], default: [] },
      skippedPairs: { type: [mongoose.Schema.Types.Mixed], default: [] }
    },
    aiAssistance: {
      requested: { type: Boolean, default: false },
      status: { type: String, default: 'NOT_REQUESTED' },
      summarySuggestion: { type: String, default: '' },
      disclaimer: {
        type: String,
        default: 'AI commentary is an optional suggestion only and does not determine pass/fail or legal compliance.'
      }
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null
    },
    executionMode: {
      type: String,
      enum: ['bullmq', 'async-in-process', 'sync'],
      default: 'async-in-process'
    },
    jobId: { type: String, default: null },
    isStale: { type: Boolean, default: false, index: true },
    staleReason: { type: String, default: '' },
    staleMarkedAt: { type: Date, default: null },
    parentRunId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ValidationRun',
      default: null
    },
    supersededByRunId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ValidationRun',
      default: null
    },
    reportDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null
    },
    errorCode: { type: String, default: null },
    errorMessage: { type: String, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deletedAt: { type: Date, default: null, index: true }
  },
  {
    timestamps: true,
    collection: 'validation_runs',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

validationRunSchema.index(
  { companyId: 1, validationNumber: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);
validationRunSchema.index(
  { companyId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null, idempotencyKey: { $type: 'string' } }
  }
);
validationRunSchema.index({ companyId: 1, sourceEntityType: 1, sourceEntityId: 1, createdAt: -1 });
validationRunSchema.index({ companyId: 1, status: 1, isStale: 1, createdAt: -1 });

export const ValidationRun = mongoose.model('ValidationRun', validationRunSchema);
