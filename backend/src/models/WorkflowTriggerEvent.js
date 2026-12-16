import mongoose from 'mongoose';

const workflowTriggerEventSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    eventId: { type: String, required: true, trim: true },
    eventType: { type: String, required: true, trim: true, index: true },
    resourceType: { type: String, required: true, trim: true },
    resourceId: { type: String, required: true, trim: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    payload: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    chainDepth: { type: Number, default: 0 },
    status: { type: String, enum: ['RECEIVED', 'PROCESSED', 'FAILED'], default: 'RECEIVED' }
  },
  {
    timestamps: true,
    collection: 'workflow_trigger_events',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

workflowTriggerEventSchema.index({ companyId: 1, eventId: 1 }, { unique: true });

export const WorkflowTriggerEvent = mongoose.model(
  'WorkflowTriggerEvent',
  workflowTriggerEventSchema
);
