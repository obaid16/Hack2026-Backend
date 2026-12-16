import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    refreshTokenHash: {
      type: String,
      required: true,
      index: true
    },
    tokenFamily: {
      type: String,
      required: true,
      index: true
    },
    jti: {
      type: String,
      required: true
    },
    isRevoked: {
      type: Boolean,
      default: false,
      index: true
    },
    revokedAt: {
      type: Date,
      default: null
    },
    revokedReason: {
      type: String,
      default: null
    },
    expiresAt: {
      type: Date,
      required: true
    },
    userAgent: {
      type: String,
      maxlength: 512,
      default: 'unknown'
    },
    ipAddress: {
      type: String,
      maxlength: 128,
      default: 'unknown'
    },
    lastUsedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true,
    collection: 'sessions',
    toJSON: {
      transform(_doc, ret) {
        delete ret.refreshTokenHash;
        delete ret.tokenFamily;
        delete ret.jti;
        delete ret.__v;
        return ret;
      }
    }
  }
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ userId: 1, isRevoked: 1, expiresAt: 1 });

export const Session = mongoose.model('Session', sessionSchema);
