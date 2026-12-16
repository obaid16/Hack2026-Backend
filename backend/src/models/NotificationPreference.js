import mongoose from 'mongoose';

const notificationPreferenceSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    channels: {
      inApp: { type: Boolean, default: true },
      email: { type: Boolean, default: false },
      sms: { type: Boolean, default: false }
    },
    mutedCategories: { type: [String], default: [] },
    quietHours: {
      enabled: { type: Boolean, default: false },
      startHourUtc: { type: Number, min: 0, max: 23, default: 22 },
      endHourUtc: { type: Number, min: 0, max: 23, default: 6 }
    },
    dedupWindowMinutes: { type: Number, min: 0, max: 1440, default: 60 }
  },
  {
    timestamps: true,
    collection: 'notification_preferences',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

notificationPreferenceSchema.index({ companyId: 1, userId: 1 }, { unique: true });

export const NotificationPreference = mongoose.model(
  'NotificationPreference',
  notificationPreferenceSchema
);
