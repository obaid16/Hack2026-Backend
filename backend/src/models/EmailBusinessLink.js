import mongoose from 'mongoose';

const emailBusinessLinkSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    emailMessageId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailMessage', required: true, index: true },
    entityType: {
      type: String,
      enum: ['BUYER', 'SUPPLIER', 'ENQUIRY', 'QUOTATION', 'ORDER', 'SHIPMENT'],
      required: true
    },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    linkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'email_business_links',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

emailBusinessLinkSchema.index({ companyId: 1, emailMessageId: 1, entityType: 1, entityId: 1 }, { unique: true });

export const EmailBusinessLink = mongoose.model('EmailBusinessLink', emailBusinessLinkSchema);
