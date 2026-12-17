import mongoose from 'mongoose';

const emailMessageSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    connectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailConnection', required: true, index: true },
    providerMessageId: { type: String, required: true, trim: true },
    threadId: { type: String, trim: true, default: '', index: true },
    direction: { type: String, enum: ['INBOUND', 'OUTBOUND'], default: 'INBOUND' },
    fromAddress: { type: String, required: true, trim: true, lowercase: true },
    fromName: { type: String, trim: true, default: '' },
    toAddresses: { type: [String], default: [] },
    ccAddresses: { type: [String], default: [] },
    subject: { type: String, trim: true, maxlength: 500, default: '' },
    snippet: { type: String, trim: true, maxlength: 1000, default: '' },
    bodyText: { type: String, default: '' },
    receivedAt: { type: Date, required: true, index: true },
    hasAttachments: { type: Boolean, default: false },
    aiClassification: {
      intent: { type: String, default: 'UNCLASSIFIED' },
      confidence: { type: Number, min: 0, max: 1, default: null },
      extractedProducts: { type: [mongoose.Schema.Types.Mixed], default: [] },
      extractedDestination: { type: String, default: '' },
      suggestedResponseType: { type: String, default: '' },
      isSuggestionOnly: { type: Boolean, default: true }
    },
    enquiryDraftId: { type: mongoose.Schema.Types.ObjectId, ref: 'Enquiry', default: null }
  },
  {
    timestamps: true,
    collection: 'email_messages',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

emailMessageSchema.index({ companyId: 1, connectionId: 1, providerMessageId: 1 }, { unique: true });
emailMessageSchema.index({ companyId: 1, connectionId: 1, receivedAt: -1 });

export const EmailMessage = mongoose.model('EmailMessage', emailMessageSchema);
