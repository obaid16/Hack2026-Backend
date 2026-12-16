import mongoose from 'mongoose';
import {
  FINDING_CATEGORIES,
  FINDING_STATUS,
  VALIDATION_COMPARISON_PAIRS,
  VALIDATION_RULE_TYPES,
  VALIDATION_SEVERITIES
} from '../constants/validations.js';

const sourceRefSchema = new mongoose.Schema(
  {
    sourceType: { type: String, default: '' },
    label: { type: String, default: '' },
    entityType: { type: String, default: '' },
    entityId: { type: String, default: null },
    documentId: { type: String, default: null },
    documentVersionId: { type: String, default: null },
    documentNumber: { type: String, default: '' },
    approvalStatus: { type: String, default: 'UNSPECIFIED' },
    page: { type: Number, default: null },
    evidenceText: { type: String, default: '' }
  },
  { _id: false }
);

const findingCommentSchema = new mongoose.Schema(
  {
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    comment: { type: String, required: true, trim: true, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const resolutionHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    fromStatus: { type: String, required: true },
    toStatus: { type: String, required: true },
    reason: { type: String, default: '' },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const validationFindingSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    validationRunId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ValidationRun',
      required: true,
      index: true
    },
    ruleId: { type: String, required: true, trim: true, uppercase: true, index: true },
    ruleVersion: { type: String, required: true, default: '1.0.0' },
    comparisonType: {
      type: String,
      enum: Object.values(VALIDATION_RULE_TYPES),
      required: true
    },
    comparisonPair: {
      type: String,
      enum: Object.values(VALIDATION_COMPARISON_PAIRS),
      required: true,
      index: true
    },
    category: {
      type: String,
      enum: Object.values(FINDING_CATEGORIES),
      required: true,
      index: true
    },
    fieldPath: { type: String, required: true, trim: true },
    fieldLabel: { type: String, required: true, trim: true },
    sourceA: { type: sourceRefSchema, default: () => ({}) },
    sourceB: { type: sourceRefSchema, default: () => ({}) },
    valueA: { type: mongoose.Schema.Types.Mixed, default: null },
    valueB: { type: mongoose.Schema.Types.Mixed, default: null },
    normalizedValueA: { type: mongoose.Schema.Types.Mixed, default: null },
    normalizedValueB: { type: mongoose.Schema.Types.Mixed, default: null },
    difference: { type: mongoose.Schema.Types.Mixed, default: null },
    toleranceApplied: {
      type: {
        type: String,
        default: 'NONE'
      },
      value: { type: Number, default: 0 },
      currency: { type: String, default: '' },
      unit: { type: String, default: '' },
      withinTolerance: { type: Boolean, default: false }
    },
    severity: {
      type: String,
      enum: Object.values(VALIDATION_SEVERITIES),
      required: true,
      index: true
    },
    blocking: { type: Boolean, default: false, index: true },
    status: {
      type: String,
      enum: Object.values(FINDING_STATUS),
      default: FINDING_STATUS.OPEN,
      index: true
    },
    explanation: { type: String, required: true, trim: true },
    recommendedAction: { type: String, default: '' },
    evidence: { type: [mongoose.Schema.Types.Mixed], default: [] },
    aiSuggestion: {
      explanation: { type: String, default: '' },
      isSuggestionOnly: { type: Boolean, default: true },
      generatedAt: { type: Date, default: null }
    },
    comments: { type: [findingCommentSchema], default: [] },
    resolutionHistory: { type: [resolutionHistorySchema], default: [] },
    previousStatus: { type: String, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
    resolutionReason: { type: String, trim: true, maxlength: 1000, default: '' }
  },
  {
    timestamps: true,
    collection: 'validation_findings',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

validationFindingSchema.index({ companyId: 1, validationRunId: 1, severity: 1, status: 1 });
validationFindingSchema.index({ companyId: 1, validationRunId: 1, blocking: 1 });

export const ValidationFinding = mongoose.model('ValidationFinding', validationFindingSchema);
