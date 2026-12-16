import mongoose from 'mongoose';
import { COMPANY_ROLES, PERMISSIONS } from '../constants/roles.js';
import { MEMBERSHIP_STATUS } from '../constants/statuses.js';

const membershipSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'userId is required'],
      index: true
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'companyId is required'],
      index: true
    },
    role: {
      type: String,
      enum: Object.values(COMPANY_ROLES),
      required: [true, 'Role is required'],
      index: true
    },
    permissions: {
      type: [String],
      enum: Object.values(PERMISSIONS),
      default: []
    },
    status: {
      type: String,
      enum: Object.values(MEMBERSHIP_STATUS),
      default: MEMBERSHIP_STATUS.ACTIVE,
      index: true
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    joinedAt: {
      type: Date,
      default: Date.now
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true
    }
  },
  {
    timestamps: true,
    collection: 'memberships',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

membershipSchema.index(
  { userId: 1, companyId: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null }
  }
);
membershipSchema.index({ companyId: 1, role: 1, status: 1 });

export const Membership = mongoose.model('Membership', membershipSchema);
