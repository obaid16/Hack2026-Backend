import mongoose from 'mongoose';

const hsCodeReviewSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    recommendationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HSCodeRecommendation',
      required: true,
      index: true
    },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    decision: {
      type: String,
      enum: ['APPROVED', 'REJECTED', 'REQUEST_MORE_DETAILS'],
      required: true
    },
    selectedHsCode: { type: String, trim: true, default: null },
    previousProductHsCode: { type: String, trim: true, default: null },
    previousProductReviewStatus: { type: String, default: 'UNREVIEWED' },
    appliedToProduct: { type: Boolean, default: false },
    comment: { type: String, trim: true, maxlength: 1000, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reviewedAt: { type: Date, default: Date.now }
  },
  {
    timestamps: true,
    collection: 'hs_code_reviews',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

hsCodeReviewSchema.index({ companyId: 1, productId: 1, reviewedAt: -1 });

export const HSCodeReview = mongoose.model('HSCodeReview', hsCodeReviewSchema);
