import mongoose from 'mongoose';
import {
  GENERATED_DOCUMENT_TYPES,
  GENERATION_SOURCE_ENTITIES,
  GENERATION_STATUS
} from '../constants/documentGeneration.js';

const fieldMappingSchema = new mongoose.Schema(
  {
    fieldKey: { type: String, required: true, trim: true, maxlength: 120 },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
    sourceType: {
      type: String,
      enum: ['BUSINESS_RECORD', 'APPROVED_EXTRACTION', 'COMPANY_SETTINGS', 'MANUAL_INPUT'],
      required: true
    },
    sourceModel: { type: String, trim: true, maxlength: 80, default: null },
    sourceId: { type: String, trim: true, maxlength: 128, default: null },
    sourceField: { type: String, trim: true, maxlength: 120, default: null }
  },
  { _id: false }
);

const historyEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true, maxlength: 80 },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, default: null },
    generationVersion: { type: Number, default: null },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 500, default: '' }
  },
  { _id: false }
);

const generatedDocumentSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    generationGroupId: {
      type: String,
      required: true,
      index: true
    },
    generatedDocumentNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40
    },
    documentType: {
      type: String,
      enum: Object.values(GENERATED_DOCUMENT_TYPES),
      required: true,
      index: true
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    status: {
      type: String,
      enum: Object.values(GENERATION_STATUS),
      default: GENERATION_STATUS.DRAFT,
      index: true
    },
    sourceEntityType: {
      type: String,
      enum: GENERATION_SOURCE_ENTITIES,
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
    generationVersion: { type: Number, required: true, min: 1, default: 1 },
    isLatestVersion: { type: Boolean, default: true, index: true },
    parentGeneratedDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GeneratedDocument',
      default: null
    },
    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentTemplate',
      default: null
    },
    templateVersion: { type: String, required: true, trim: true, default: '1.0.0' },
    brandingSnapshot: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    sourceSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    manualEdits: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    effectiveData: { type: mongoose.Schema.Types.Mixed, required: true },
    fieldMappings: { type: [fieldMappingSchema], default: [] },
    financialSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    validationResults: {
      valid: { type: Boolean, default: false },
      errors: { type: [mongoose.Schema.Types.Mixed], default: [] },
      warnings: { type: [mongoose.Schema.Types.Mixed], default: [] },
      missingFields: { type: [mongoose.Schema.Types.Mixed], default: [] },
      conflictingValues: { type: [mongoose.Schema.Types.Mixed], default: [] },
      requiredActions: { type: [String], default: [] }
    },
    missingFields: { type: [mongoose.Schema.Types.Mixed], default: [] },
    warnings: { type: [String], default: [] },
    renderedFileDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
      index: true
    },
    errorCode: { type: String, trim: true, maxlength: 80, default: null },
    errorMessage: { type: String, trim: true, maxlength: 1000, default: null },
    history: { type: [historyEntrySchema], default: [] },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },
    generatedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null, index: true }
  },
  {
    timestamps: true,
    collection: 'generated_documents',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

generatedDocumentSchema.index(
  { companyId: 1, generatedDocumentNumber: 1, generationVersion: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);
generatedDocumentSchema.index(
  { companyId: 1, generationGroupId: 1, generationVersion: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);
generatedDocumentSchema.index({ companyId: 1, documentType: 1, status: 1, createdAt: -1 });
generatedDocumentSchema.index({ companyId: 1, sourceEntityType: 1, sourceEntityId: 1 });

export const GeneratedDocument = mongoose.model('GeneratedDocument', generatedDocumentSchema);
