import mongoose from 'mongoose';
import { RISK_CATEGORIES, RISK_FINDING_STATUS, RISK_SEVERITIES } from '../constants/intelligence.js';

const riskHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    fromStatus: { type: String, required: true },
    toStatus: { type: String, required: true },
    reason: { type: String, default: '' },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const riskFindingSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    riskAssessmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RiskAssessment',
      required: true,
      index: true
    },
    riskCode: { type: String, required: true, trim: true, uppercase: true },
    category: { type: String, enum: RISK_CATEGORIES, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 240 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    severity: { type: String, enum: Object.values(RISK_SEVERITIES), required: true, index: true },
    probabilityEstimate: { type: String, trim: true, default: 'DETERMINISTIC' },
    potentialImpact: { type: String, trim: true, default: '' },
    sourceRecords: { type: [mongoose.Schema.Types.Mixed], default: [] },
    evidence: { type: [String], default: [] },
    recommendedAction: { type: String, default: '' },
    status: {
      type: String,
      enum: Object.values(RISK_FINDING_STATUS),
      default: RISK_FINDING_STATUS.OPEN,
      index: true
    },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    comments: {
      type: [
        new mongoose.Schema(
          {
            authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
            comment: { type: String, required: true, trim: true, maxlength: 1000 },
            createdAt: { type: Date, default: Date.now }
          },
          { _id: true }
        )
      ],
      default: []
    },
    resolutionHistory: { type: [riskHistorySchema], default: [] },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
    resolutionReason: { type: String, trim: true, default: '' }
  },
  {
    timestamps: true,
    collection: 'risk_findings',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

riskFindingSchema.index({ companyId: 1, riskAssessmentId: 1, severity: 1, status: 1 });

export const RiskFinding = mongoose.model('RiskFinding', riskFindingSchema);
