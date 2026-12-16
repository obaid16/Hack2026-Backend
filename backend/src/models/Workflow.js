import mongoose from 'mongoose';
import {
  WORKFLOW_ACTION_TYPES,
  WORKFLOW_CONDITION_OPERATORS,
  WORKFLOW_TRIGGERS
} from '../constants/automation.js';

const conditionSchema = new mongoose.Schema(
  {
    field: { type: String, required: true, trim: true, maxlength: 100 },
    operator: { type: String, enum: WORKFLOW_CONDITION_OPERATORS, required: true },
    value: { type: mongoose.Schema.Types.Mixed, required: true }
  },
  { _id: false }
);

const actionSchema = new mongoose.Schema(
  {
    actionType: { type: String, enum: WORKFLOW_ACTION_TYPES, required: true },
    config: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    requiresPreAuthorization: { type: Boolean, default: false }
  },
  { _id: false }
);

const workflowSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    workflowKey: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 600, default: '' },
    trigger: { type: String, enum: Object.values(WORKFLOW_TRIGGERS), required: true, index: true },
    conditions: { type: [conditionSchema], default: [] },
    actions: { type: [actionSchema], required: true },
    executionPolicy: {
      preAuthorizedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      maxExecutionsPerHour: { type: Number, min: 1, max: 1000, default: 60 },
      maxChainDepth: { type: Number, min: 1, max: 5, default: 2 },
      eligibleRecipientEmails: { type: [String], default: [] }
    },
    status: { type: String, enum: ['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'], default: 'DRAFT', index: true },
    version: { type: Number, default: 1, min: 1 },
    lastExecutedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'workflows',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

workflowSchema.index({ companyId: 1, workflowKey: 1, version: 1 }, { unique: true });

export const Workflow = mongoose.model('Workflow', workflowSchema);
