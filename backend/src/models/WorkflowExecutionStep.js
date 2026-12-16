import mongoose from 'mongoose';

const workflowExecutionStepSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    executionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WorkflowExecution',
      required: true,
      index: true
    },
    stepIndex: { type: Number, required: true },
    actionType: { type: String, required: true },
    status: {
      type: String,
      enum: ['PENDING', 'COMPLETED', 'SKIPPED_APPROVAL_REQUIRED', 'FAILED'],
      default: 'PENDING'
    },
    output: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    errorMessage: { type: String, default: '' },
    executedAt: { type: Date, default: Date.now }
  },
  {
    timestamps: true,
    collection: 'workflow_execution_steps',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

workflowExecutionStepSchema.index({ companyId: 1, executionId: 1, stepIndex: 1 }, { unique: true });

export const WorkflowExecutionStep = mongoose.model(
  'WorkflowExecutionStep',
  workflowExecutionStepSchema
);
