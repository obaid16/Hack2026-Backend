import mongoose from 'mongoose';

const assistantMessageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    structuredBreakdown: {
      verifiedFacts: { type: [mongoose.Schema.Types.Mixed], default: [] },
      officialSources: { type: [mongoose.Schema.Types.Mixed], default: [] },
      estimatedCalculations: { type: [mongoose.Schema.Types.Mixed], default: [] },
      aiSuggestions: { type: [String], default: [] },
      missingOrUnavailable: { type: [String], default: [] },
      recommendedActions: { type: [mongoose.Schema.Types.Mixed], default: [] }
    },
    citations: { type: [mongoose.Schema.Types.Mixed], default: [] },
    generalExplanation: { type: String, default: '' },
    suggestedQuestions: { type: [String], default: [] },
    provider: { type: String, default: '' },
    model: { type: String, default: null },
    fallbackUsed: { type: Boolean, default: false },
    fallbackReason: { type: String, default: null },
    aiProviderUsed: { type: String, default: 'none' },
    usageMetrics: { type: mongoose.Schema.Types.Mixed, default: null },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const assistantConversationSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, trim: true, maxlength: 200, default: 'Export Intelligence Query' },
    contextScope: {
      entityType: { type: String, default: '' },
      entityId: { type: mongoose.Schema.Types.ObjectId, default: null }
    },
    messages: { type: [assistantMessageSchema], default: [] },
    lastMessageAt: { type: Date, default: Date.now },
    deletedAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    collection: 'assistant_conversations',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

assistantConversationSchema.index({ companyId: 1, userId: 1, deletedAt: 1, lastMessageAt: -1 });

export const AssistantConversation = mongoose.model(
  'AssistantConversation',
  assistantConversationSchema
);
