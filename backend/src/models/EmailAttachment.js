import mongoose from 'mongoose';

const emailAttachmentSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    emailMessageId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailMessage', required: true, index: true },
    providerAttachmentId: { type: String, required: true, trim: true },
    fileName: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, trim: true },
    fileSize: { type: Number, required: true, min: 0 },
    validationStatus: {
      type: String,
      enum: ['VALID', 'REJECTED_SIZE', 'REJECTED_TYPE', 'STORED'],
      default: 'VALID'
    },
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
    rejectionReason: { type: String, default: '' }
  },
  {
    timestamps: true,
    collection: 'email_attachments',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

emailAttachmentSchema.index({ companyId: 1, emailMessageId: 1, providerAttachmentId: 1 }, { unique: true });

export const EmailAttachment = mongoose.model('EmailAttachment', emailAttachmentSchema);
