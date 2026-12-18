import mongoose from 'mongoose';

const recommendedCorrectionSchema = new mongoose.Schema(
  {
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
    affectedDocument: { type: String, trim: true, maxlength: 240, default: '' },
    fieldKey: { type: String, required: true, trim: true, maxlength: 120 },
    currentValue: { type: mongoose.Schema.Types.Mixed, default: null },
    suggestedValue: { type: mongoose.Schema.Types.Mixed, default: null },
    reason: { type: String, trim: true, maxlength: 600, default: '' },
    requiresHumanReview: { type: Boolean, default: true },
    reviewStatus: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'REJECTED'],
      default: 'PENDING'
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, trim: true, maxlength: 500, default: '' }
  },
  { _id: true }
);

const documentAnalysisSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    analysisNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    documentIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'Document',
      required: true,
      default: []
    },
    documentTypes: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({})
    },
    status: {
      type: String,
      enum: ['COMPLETED', 'FAILED'],
      default: 'COMPLETED'
    },
    severity: {
      type: String,
      enum: ['NONE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
      default: 'NONE'
    },
    extractedFields: { type: [mongoose.Schema.Types.Mixed], default: [] },
    missingFields: { type: [mongoose.Schema.Types.Mixed], default: [] },
    inconsistencies: { type: [mongoose.Schema.Types.Mixed], default: [] },
    explanation: { type: String, default: '' },
    recommendedCorrection: { type: [recommendedCorrectionSchema], default: [] },
    crossDocumentComparison: { type: [mongoose.Schema.Types.Mixed], default: [] },
    confidence: { type: Number, min: 0, max: 1, default: 0 },
    citations: { type: [mongoose.Schema.Types.Mixed], default: [] },
    provider: { type: String, default: 'deterministic_analyzer' },
    model: { type: String, default: null },
    usage: { type: mongoose.Schema.Types.Mixed, default: null },
    fallbackUsed: { type: Boolean, default: false },
    fallbackReason: { type: String, default: null },
    deletedAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    collection: 'document_analyses',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

documentAnalysisSchema.index({ companyId: 1, createdAt: -1 });
documentAnalysisSchema.index({ companyId: 1, analysisNumber: 1 }, { unique: true });

export const DocumentAnalysis = mongoose.model('DocumentAnalysis', documentAnalysisSchema);
