import mongoose from 'mongoose';
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_GROUPS,
  DOCUMENT_ENTITY_TYPES
} from '../constants/documentCategories.js';
import { DOCUMENT_STATUS, MALWARE_SCAN_STATUS } from '../constants/documentStatuses.js';

const relatedEntitySchema = new mongoose.Schema(
  {
    entityType: {
      type: String,
      enum: Object.values(DOCUMENT_ENTITY_TYPES),
      required: true
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    }
  },
  { _id: false }
);

const historyEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true, maxlength: 80 },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, default: null },
    versionNumber: { type: Number, default: null },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 500, default: '' }
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    documentNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40
    },
    originalFileName: { type: String, required: true, trim: true, maxlength: 255 },
    storedFileName: { type: String, required: true, trim: true, maxlength: 300 },
    fileExtension: { type: String, required: true, trim: true, lowercase: true, maxlength: 20 },
    mimeType: { type: String, required: true, trim: true, lowercase: true, maxlength: 140 },
    fileSize: { type: Number, required: true, min: 1 },
    checksumSHA256: { type: String, trim: true, lowercase: true, maxlength: 64, default: null },
    storageProvider: { type: String, enum: ['local', 's3'], required: true },
    storageBucket: { type: String, trim: true, maxlength: 160, default: null },
    storageKey: { type: String, required: true, trim: true, maxlength: 600 },
    category: {
      type: String,
      enum: Object.values(DOCUMENT_CATEGORIES),
      required: true,
      index: true
    },
    categoryGroup: {
      type: String,
      enum: Object.values(DOCUMENT_CATEGORY_GROUPS),
      required: true
    },
    documentTitle: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    entityType: {
      type: String,
      enum: Object.values(DOCUMENT_ENTITY_TYPES),
      required: true,
      index: true
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true
    },
    relatedEntities: {
      type: [relatedEntitySchema],
      default: []
    },
    versionNumber: { type: Number, required: true, min: 1, default: 1 },
    parentDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null
    },
    isLatestVersion: { type: Boolean, default: true },
    status: {
      type: String,
      enum: Object.values(DOCUMENT_STATUS),
      default: DOCUMENT_STATUS.UPLOAD_PENDING,
      index: true
    },
    malwareScan: {
      status: {
        type: String,
        enum: Object.values(MALWARE_SCAN_STATUS),
        default: MALWARE_SCAN_STATUS.PENDING
      },
      provider: { type: String, trim: true, maxlength: 80, default: null },
      scannedAt: { type: Date, default: null },
      details: { type: String, trim: true, maxlength: 500, default: '' }
    },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },
    expiryDate: { type: Date, default: null },
    tags: { type: [String], default: [] },
    metadata: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    history: { type: [historyEntrySchema], default: [] },
    deletedAt: { type: Date, default: null, index: true }
  },
  {
    timestamps: true,
    collection: 'documents',
    toJSON: {
      transform(_doc, ret) {
        delete ret.storageKey;
        delete ret.storageBucket;
        delete ret.__v;
        return ret;
      }
    }
  }
);

documentSchema.index(
  { companyId: 1, documentNumber: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);
documentSchema.index({ companyId: 1, entityType: 1, entityId: 1, status: 1 });
documentSchema.index({
  companyId: 1,
  'relatedEntities.entityType': 1,
  'relatedEntities.entityId': 1
});
documentSchema.index({ companyId: 1, category: 1, status: 1, createdAt: -1 });
documentSchema.index({ companyId: 1, checksumSHA256: 1, entityType: 1, entityId: 1 });
documentSchema.index({ companyId: 1, uploadedBy: 1, createdAt: -1 });
documentSchema.index({ companyId: 1, tags: 1 });

export const Document = mongoose.model('Document', documentSchema);
