import mongoose from 'mongoose';

const workflowExecutionSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    workflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workflow', required: true, index: true },
    workflowVersion: { type: Number, required: true },
    triggerEventId: { type: String, required: true, trim: true },
    triggerType: { type: String, required: true },
    executionNumber: { type: String, required: true, trim: true, uppercase: true },
    contextSnapshot: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    chainDepth: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['QUEUED', 'RUNNING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED', 'CANCELLED', 'SKIPPED_CONDITION'],
      default: 'QUEUED',
      index: true
    },
    errorMessage: { type: String, default: '' },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  {
    timestamps: true,
    collection: 'workflow_executions',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

workflowExecutionSchema.index({ companyId: 1, workflowId: 1, triggerEventId: 1 }, { unique: true });

export const WorkflowExecution = mongoose.model('WorkflowExecution', workflowExecutionSchema);
