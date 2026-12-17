import mongoose from 'mongoose';

const riskAssessmentSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    assessmentNumber: { type: String, required: true, trim: true, uppercase: true },
    sourceEntityType: {
      type: String,
      enum: ['ORDER', 'SHIPMENT', 'QUOTATION', 'PRODUCT', 'BUYER', 'SUPPLIER'],
      required: true,
      index: true
    },
    sourceEntityId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    overallRiskLevel: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
      default: 'LOW'
    },
    summary: {
      criticalCount: { type: Number, default: 0 },
      highCount: { type: Number, default: 0 },
      mediumCount: { type: Number, default: 0 },
      lowCount: { type: Number, default: 0 },
      informationalCount: { type: Number, default: 0 },
      openCount: { type: Number, default: 0 },
      resolvedCount: { type: Number, default: 0 },
      acceptedCount: { type: Number, default: 0 }
    },
    evaluatedInputs: { type: [String], default: [] },
    status: {
      type: String,
      enum: ['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED'],
      default: 'COMPLETED',
      index: true
    },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'risk_assessments',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

riskAssessmentSchema.index({ companyId: 1, assessmentNumber: 1 }, { unique: true });
riskAssessmentSchema.index({ companyId: 1, sourceEntityType: 1, sourceEntityId: 1, createdAt: -1 });

export const RiskAssessment = mongoose.model('RiskAssessment', riskAssessmentSchema);
