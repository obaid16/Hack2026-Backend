import mongoose from 'mongoose';

const reminderSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reminderType: {
      type: String,
      enum: [
        'PENDING_ENQUIRY',
        'QUOTATION_APPROVAL',
        'UNANSWERED_QUOTATION',
        'MISSING_DOCUMENT',
        'VALIDATION_ISSUE',
        'SHIPMENT_DEPARTURE',
        'SHIPMENT_ARRIVAL',
        'DELAYED_SHIPMENT',
        'EXPIRING_DOCUMENT',
        'OVERDUE_PAYMENT',
        'GENERAL_FOLLOW_UP'
      ],
      default: 'GENERAL_FOLLOW_UP'
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    dueAt: { type: Date, required: true, index: true },
    relatedEntityType: { type: String, default: '' },
    relatedEntityId: { type: String, default: '' },
    dedupKey: { type: String, default: '', index: true },
    status: { type: String, enum: ['PENDING', 'SENT', 'COMPLETED', 'CANCELLED'], default: 'PENDING', index: true },
    completedAt: { type: Date, default: null },
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  {
    timestamps: true,
    collection: 'reminders',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

reminderSchema.index({ companyId: 1, userId: 1, status: 1, dueAt: 1 });

export const Reminder = mongoose.model('Reminder', reminderSchema);
