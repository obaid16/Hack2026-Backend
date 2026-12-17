import mongoose from 'mongoose';
import { DATA_QUALITY_STATUS } from '../constants/intelligence.js';

const intelligenceSourceSchema = new mongoose.Schema(
  {
    providerKey: { type: String, required: true, trim: true, uppercase: true, index: true },
    sourceName: { type: String, required: true, trim: true, maxlength: 200 },
    sourceUrl: { type: String, trim: true, maxlength: 500, default: '' },
    jurisdiction: { type: String, trim: true, maxlength: 100, default: 'GLOBAL', index: true },
    module: { type: String, required: true, trim: true, uppercase: true, index: true },
    dataPeriod: { type: String, trim: true, maxlength: 40, default: '' },
    publicationDate: { type: Date, default: null },
    effectiveDate: { type: Date, default: null },
    retrievedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: null, index: true },
    dataVersion: { type: String, trim: true, maxlength: 40, default: '1.0' },
    verificationStatus: {
      type: String,
      enum: Object.values(DATA_QUALITY_STATUS),
      default: DATA_QUALITY_STATUS.VERIFIED_SOURCE
    },
    licensingNotes: { type: String, trim: true, maxlength: 500, default: '' }
  },
  {
    timestamps: true,
    collection: 'intelligence_sources',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

intelligenceSourceSchema.index({ providerKey: 1, module: 1, jurisdiction: 1, dataVersion: 1 }, { unique: true });

export const IntelligenceSource = mongoose.model('IntelligenceSource', intelligenceSourceSchema);
