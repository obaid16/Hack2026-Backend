import mongoose from 'mongoose';
import { DATA_QUALITY_STATUS } from '../constants/intelligence.js';

const countryProfileSchema = new mongoose.Schema(
  {
    countryCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 3, unique: true },
    countryName: { type: String, required: true, trim: true, maxlength: 120, index: true },
    customsPortalName: { type: String, trim: true, default: '' },
    customsPortalUrl: { type: String, trim: true, default: '' },
    regulatoryAuthorities: { type: [String], default: [] },
    importDocumentationSummary: { type: [String], default: [] },
    certificationSummary: { type: [String], default: [] },
    labellingRequirements: { type: [String], default: [] },
    packagingRequirements: { type: [String], default: [] },
    knownProductRestrictions: { type: [String], default: [] },
    tariffReferenceUrl: { type: String, trim: true, default: '' },
    tradeAgreements: { type: [String], default: [] },
    sourceName: { type: String, required: true, trim: true },
    sourceUrl: { type: String, trim: true, default: '' },
    sourceTimestamp: { type: Date, default: Date.now },
    retrievedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    verificationStatus: {
      type: String,
      enum: Object.values(DATA_QUALITY_STATUS),
      default: DATA_QUALITY_STATUS.VERIFIED_SOURCE
    }
  },
  {
    timestamps: true,
    collection: 'country_profiles',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

export const CountryProfile = mongoose.model('CountryProfile', countryProfileSchema);
