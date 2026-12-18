import mongoose from 'mongoose';
import { COMPLIANCE_CATEGORIES, COMPLIANCE_STATUS } from '../constants/intelligence.js';

const evaluatedRequirementSchema = new mongoose.Schema(
  {
    requirementCode: { type: String, required: true },
    title: { type: String, required: true },
    category: { type: String, enum: COMPLIANCE_CATEGORIES, required: true },
    description: { type: String, default: '' },
    applicableCountry: { type: String, default: '' },
    applicableHsCode: { type: String, default: '' },
    applicabilityConditions: { type: [String], default: [] },
    requiredDocuments: { type: [String], default: [] },
    responsibleAuthority: { type: String, default: '' },
    officialSourceUrl: { type: String, default: '' },
    sourcePublicationDate: { type: Date, default: null },
    lastVerifiedDate: { type: Date, default: null },
    effectiveDate: { type: Date, default: null },
    expiryDate: { type: Date, default: null },
    verificationStatus: { type: String, default: 'UNVERIFIED_SOURCE' },
    applicabilityStatus: { type: String, enum: Object.values(COMPLIANCE_STATUS), required: true },
    recommendedAction: { type: String, default: '' }
  },
  { _id: true }
);

const complianceAssessmentSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    assessmentNumber: { type: String, required: true, trim: true, uppercase: true },
    assessmentType: {
      type: String,
      enum: ['BASIC_COUNTRY_CHECK', 'INTELLIGENT_COMPLIANCE_CHECK'],
      default: 'BASIC_COUNTRY_CHECK'
    },
    transactionId: { type: String, trim: true, default: '' },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    shipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shipment', default: null },
    hsRecommendationId: { type: mongoose.Schema.Types.ObjectId, ref: 'HSCodeRecommendation', default: null },
    documentIds: { type: [mongoose.Schema.Types.ObjectId], ref: 'Document', default: [] },
    documentAnalysisIds: { type: [mongoose.Schema.Types.ObjectId], ref: 'DocumentAnalysis', default: [] },
    originCountry: { type: String, trim: true, default: '' },
    destinationCountry: { type: String, trim: true, default: '' },
    destinationCountryCode: { type: String, trim: true, uppercase: true, default: '' },
    hsCodeUsed: { type: String, trim: true, default: '' },
    hsCodeVerified: { type: Boolean, default: false },
    overallStatus: { type: String, trim: true, default: '' },
    executiveSummary: { type: String, default: '' },
    complianceScore: { type: Number, min: 0, max: 100, default: null },
    complianceScoreMethodology: { type: String, default: '' },
    verifiedFindings: { type: [mongoose.Schema.Types.Mixed], default: [] },
    documentFindings: { type: [mongoose.Schema.Types.Mixed], default: [] },
    productFindings: { type: [mongoose.Schema.Types.Mixed], default: [] },
    destinationFindings: { type: [mongoose.Schema.Types.Mixed], default: [] },
    shipmentFindings: { type: [mongoose.Schema.Types.Mixed], default: [] },
    riskIndicators: { type: [mongoose.Schema.Types.Mixed], default: [] },
    recommendedActions: { type: [String], default: [] },
    verificationRequired: { type: [mongoose.Schema.Types.Mixed], default: [] },
    officialSources: { type: [mongoose.Schema.Types.Mixed], default: [] },
    sourceLastVerifiedAt: { type: Date, default: null },
    requirements: { type: [evaluatedRequirementSchema], default: [] },
    missingInformation: { type: [String], default: [] },
    warnings: { type: [String], default: [] },
    providerStatus: { type: String, default: 'COMPLETED' },
    provider: { type: String, default: 'country_compliance_provider' },
    model: { type: String, default: null },
    usage: { type: mongoose.Schema.Types.Mixed, default: null },
    fallbackUsed: { type: Boolean, default: false },
    fallbackReason: { type: String, default: null },
    legalDisclaimer: {
      type: String,
      default: 'INFORMATIONAL COMPLIANCE ASSISTANCE ONLY: This assessment does not guarantee customs clearance, regulatory compliance, or export eligibility. Confirm all requirements with the destination customs authority or a licensed trade compliance professional.'
    },
    status: {
      type: String,
      enum: ['QUEUED', 'RUNNING', 'COMPLETED', 'REQUIRES_REVIEW', 'FAILED'],
      default: 'COMPLETED',
      index: true
    },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'compliance_assessments',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

complianceAssessmentSchema.index({ companyId: 1, assessmentNumber: 1 }, { unique: true });

export const ComplianceAssessment = mongoose.model('ComplianceAssessment', complianceAssessmentSchema);
