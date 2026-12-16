import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true
    },
    sequenceKey: {
      type: String,
      required: true,
      trim: true
    },
    seq: {
      type: Number,
      default: 0
    }
  },
  {
    timestamps: false,
    collection: 'counters'
  }
);

counterSchema.index({ companyId: 1, sequenceKey: 1 }, { unique: true });

export const Counter = mongoose.model('Counter', counterSchema);
