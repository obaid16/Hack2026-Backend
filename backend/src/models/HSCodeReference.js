import mongoose from 'mongoose';
import { DATA_QUALITY_STATUS } from '../constants/intelligence.js';

const hsCodeReferenceSchema = new mongoose.Schema(
  {
    hsCode: { type: String, required: true, trim: true, maxlength: 20, index: true },
    headingCode: { type: String, trim: true, maxlength: 10, default: '' },
    chapter: { type: String, trim: true, maxlength: 4, default: '', index: true },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    keywords: { type: [String], default: [] },
    classificationNotes: { type: String, trim: true, maxlength: 2000, default: '' },
    nomenclatureVersion: { type: String, required: true, trim: true, default: 'HS 2022' },
    jurisdiction: { type: String, required: true, trim: true, uppercase: true, default: 'WCO_INTERNATIONAL', index: true },
    isNationalTariffExtension: { type: Boolean, default: false },
    sourceId: { type: mongoose.Schema.Types.ObjectId, ref: 'IntelligenceSource', default: null },
    sourceName: { type: String, required: true, trim: true },
    sourceUrl: { type: String, trim: true, default: '' },
    publicationDate: { type: Date, default: null },
    verificationStatus: {
      type: String,
      enum: Object.values(DATA_QUALITY_STATUS),
      default: DATA_QUALITY_STATUS.VERIFIED_SOURCE
    }
  },
  {
    timestamps: true,
    collection: 'hs_code_references',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

hsCodeReferenceSchema.index({ hsCode: 1, jurisdiction: 1, nomenclatureVersion: 1 }, { unique: true });

export const HSCodeReference = mongoose.model('HSCodeReference', hsCodeReferenceSchema);
