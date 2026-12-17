import mongoose from 'mongoose';
import { COMPLIANCE_CATEGORIES, DATA_QUALITY_STATUS } from '../constants/intelligence.js';

const complianceRequirementSchema = new mongoose.Schema(
  {
    requirementCode: { type: String, required: true, trim: true, uppercase: true, unique: true },
    title: { type: String, required: true, trim: true, maxlength: 240 },
    category: { type: String, enum: COMPLIANCE_CATEGORIES, required: true, index: true },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    countryCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 3, index: true },
    countryName: { type: String, required: true, trim: true },
    hsPrefixes: { type: [String], default: [] },
    productCategories: { type: [String], default: [] },
    applicabilityConditions: { type: [String], default: [] },
    requiredDocuments: { type: [String], default: [] },
    responsibleAuthority: { type: String, required: true, trim: true },
    officialSourceUrl: { type: String, required: true, trim: true },
    sourceName: { type: String, required: true, trim: true },
    sourcePublicationDate: { type: Date, default: null },
    lastVerifiedDate: { type: Date, default: Date.now },
    effectiveDate: { type: Date, default: null },
    expiryDate: { type: Date, default: null },
    verificationStatus: {
      type: String,
      enum: Object.values(DATA_QUALITY_STATUS),
      default: DATA_QUALITY_STATUS.VERIFIED_SOURCE
    }
  },
  {
    timestamps: true,
    collection: 'compliance_requirements',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

complianceRequirementSchema.index({ countryCode: 1, category: 1 });

export const ComplianceRequirement = mongoose.model('ComplianceRequirement', complianceRequirementSchema);
