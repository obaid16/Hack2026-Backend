import mongoose from 'mongoose';
import { DOCUMENT_VERSION_STATUS, MALWARE_SCAN_STATUS } from '../constants/documentStatuses.js';

const documentVersionSchema = new mongoose.Schema(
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
    versionNumber: { type: Number, required: true, min: 1 },
    originalFileName: { type: String, required: true, trim: true, maxlength: 255 },
    storedFileName: { type: String, required: true, trim: true, maxlength: 300 },
    fileExtension: { type: String, required: true, trim: true, lowercase: true, maxlength: 20 },
    mimeType: { type: String, required: true, trim: true, lowercase: true, maxlength: 140 },
    fileSize: { type: Number, required: true, min: 1 },
    checksumSHA256: { type: String, trim: true, lowercase: true, maxlength: 64, default: null },
    storageProvider: { type: String, enum: ['local', 's3'], required: true },
    storageBucket: { type: String, trim: true, maxlength: 160, default: null },
    storageKey: { type: String, required: true, trim: true, maxlength: 600 },
    status: {
      type: String,
      enum: Object.values(DOCUMENT_VERSION_STATUS),
      default: DOCUMENT_VERSION_STATUS.UPLOAD_PENDING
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
    isLatestVersion: { type: Boolean, default: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedAt: { type: Date, default: Date.now },
    changeDescription: { type: String, trim: true, maxlength: 500, default: '' }
  },
  {
    timestamps: true,
    collection: 'document_versions',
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

documentVersionSchema.index(
  { companyId: 1, documentId: 1, versionNumber: 1 },
  { unique: true }
);
documentVersionSchema.index({ companyId: 1, documentId: 1, isLatestVersion: 1 });

export const DocumentVersion = mongoose.model('DocumentVersion', documentVersionSchema);
