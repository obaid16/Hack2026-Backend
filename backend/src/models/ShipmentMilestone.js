import mongoose from 'mongoose';
import { MILESTONE_STATUS } from '../constants/statuses.js';

const shipmentMilestoneSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    shipmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Shipment',
      required: true,
      index: true
    },
    milestoneType: {
      type: String,
      required: [true, 'milestoneType is required'],
      trim: true,
      uppercase: true,
      maxlength: 80
    },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    plannedDate: { type: Date, default: null },
    actualDate: { type: Date, default: null },
    status: {
      type: String,
      enum: Object.values(MILESTONE_STATUS),
      default: MILESTONE_STATUS.PENDING,
      index: true
    },
    source: {
      type: String,
      enum: ['MANUAL', 'SYSTEM', 'CARRIER'],
      default: 'MANUAL'
    },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'shipment_milestones',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

shipmentMilestoneSchema.index({ companyId: 1, shipmentId: 1, plannedDate: 1, createdAt: 1 });

export const ShipmentMilestone = mongoose.model('ShipmentMilestone', shipmentMilestoneSchema);
