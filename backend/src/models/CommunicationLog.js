import mongoose from 'mongoose';

const communicationLogSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'CommunicationTemplate', default: null },
    templateType: { type: String, default: '' },
    recipientType: { type: String, enum: ['BUYER', 'SUPPLIER', 'OTHER'], default: 'BUYER' },
    recipientId: { type: mongoose.Schema.Types.ObjectId, default: null },
    recipientEmail: { type: String, required: true, trim: true, lowercase: true },
    ccEmails: { type: [String], default: [] },
    senderEmail: { type: String, trim: true, default: '' },
    subject: { type: String, required: true, trim: true },
    bodyHtml: { type: String, default: '' },
    bodyText: { type: String, default: '' },
    attachmentDocumentIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    relatedEntityType: { type: String, default: '' },
    relatedEntityId: { type: mongoose.Schema.Types.ObjectId, default: null },
    provider: { type: String, required: true },
    providerMessageId: { type: String, default: '' },
    status: {
      type: String,
      enum: ['QUEUED', 'SENT', 'PENDING_INTEGRATION', 'FAILED'],
      default: 'QUEUED',
      index: true
    },
    providerResponse: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sentAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    collection: 'communication_logs',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

communicationLogSchema.index({ companyId: 1, relatedEntityType: 1, relatedEntityId: 1, createdAt: -1 });

export const CommunicationLog = mongoose.model('CommunicationLog', communicationLogSchema);
