import mongoose from 'mongoose';
import { NOTIFICATION_CATEGORIES } from '../constants/automation.js';

const notificationSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    category: { type: String, enum: NOTIFICATION_CATEGORIES, required: true, index: true },
    priority: { type: String, enum: ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'], default: 'NORMAL', index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    channel: { type: String, enum: ['IN_APP', 'EMAIL', 'SMS'], default: 'IN_APP' },
    relatedEntityType: { type: String, default: '' },
    relatedEntityId: { type: String, default: '' },
    dedupKey: { type: String, default: '', index: true },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
    deliveryStatus: { type: String, enum: ['DELIVERED', 'DEFERRED_QUIET_HOURS', 'PENDING_PROVIDER', 'FAILED'], default: 'DELIVERED' },
    retryCount: { type: Number, default: 0 }
  },
  {
    timestamps: true,
    collection: 'notifications',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

notificationSchema.index({ companyId: 1, userId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ companyId: 1, userId: 1, dedupKey: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
