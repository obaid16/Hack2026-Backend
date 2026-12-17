import mongoose from 'mongoose';
import { HS_CANDIDATE_REVIEW_STATUS } from '../constants/intelligence.js';

const hsCandidateDetailSchema = new mongoose.Schema(
  {
    hsCode: { type: String, required: true, trim: true, maxlength: 20 },
    classificationDescription: { type: String, required: true, trim: true, maxlength: 1000 },
    nomenclatureVersion: { type: String, default: 'HS 2022' },
    jurisdiction: { type: String, default: 'WCO_INTERNATIONAL' },
    isNationalTariffExtension: { type: Boolean, default: false },
    confidenceEstimate: { type: Number, min: 0, max: 1, default: null },
    supportingCharacteristics: { type: [String], default: [] },
    classificationNotes: { type: String, default: '' },
    sourceReference: { type: String, default: '' },
    sourceUrl: { type: String, default: '' },
    sourcePublicationDate: { type: Date, default: null },
    explanation: { type: String, default: '' },
    reviewStatus: {
      type: String,
      enum: Object.values(HS_CANDIDATE_REVIEW_STATUS),
      default: HS_CANDIDATE_REVIEW_STATUS.PENDING_REVIEW
    }
  },
  { _id: true }
);

const hsCodeRecommendationSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    recommendationNumber: { type: String, required: true, trim: true, uppercase: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null, index: true },
    inputMode: { type: String, enum: ['PRODUCT', 'AD_HOC'], default: 'PRODUCT' },
    destinationCountry: { type: String, trim: true, default: '' },
    productSnapshot: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    productSummary: { type: mongoose.Schema.Types.Mixed, default: null },
    candidates: { type: [hsCandidateDetailSchema], default: [] },
    suggestedCodes: { type: [mongoose.Schema.Types.Mixed], default: [] },
    codeDescription: { type: String, default: '' },
    classificationReasoning: { type: mongoose.Schema.Types.Mixed, default: null },
    missingInformation: { type: [String], default: [] },
    confidence: { type: Number, min: 0, max: 1, default: null },
    uncertainty: { type: mongoose.Schema.Types.Mixed, default: null },
    countrySpecificNotes: { type: mongoose.Schema.Types.Mixed, default: null },
    officialSources: { type: [mongoose.Schema.Types.Mixed], default: [] },
    verificationStatus: { type: String, default: 'PRELIMINARY_SUGGESTION' },
    followUpQuestions: { type: [String], default: [] },
    uncertaintyNotes: { type: [String], default: [] },
    insufficientDetails: { type: Boolean, default: false },
    providerStatus: { type: String, default: 'COMPLETED' },
    aiProviderUsed: { type: String, default: 'none' },
    provider: { type: String, default: 'deterministic_reference_matcher' },
    model: { type: String, default: null },
    usage: { type: mongoose.Schema.Types.Mixed, default: null },
    fallbackUsed: { type: Boolean, default: false },
    fallbackReason: { type: String, default: null },
    officialClassificationDisclaimer: {
      type: String,
      default: 'INFORMATIONAL CLASSIFICATION ASSISTANCE ONLY: AI and reference HS suggestions are not official customs classifications. Confirm national 8-10 digit tariff lines with a licensed customs broker or customs authority.'
    },
    selectedHsCode: { type: String, trim: true, default: null },
    status: {
      type: String,
      enum: ['QUEUED', 'RUNNING', 'PENDING_REVIEW', 'REVIEWED', 'FAILED'],
      default: 'PENDING_REVIEW',
      index: true
    },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    collection: 'hs_code_recommendations',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

hsCodeRecommendationSchema.index({ companyId: 1, recommendationNumber: 1 }, { unique: true });
hsCodeRecommendationSchema.index({ companyId: 1, productId: 1, createdAt: -1 });

export const HSCodeRecommendation = mongoose.model('HSCodeRecommendation', hsCodeRecommendationSchema);
