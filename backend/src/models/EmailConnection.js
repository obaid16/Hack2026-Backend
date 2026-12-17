import mongoose from 'mongoose';
import { EMAIL_PROVIDERS } from '../constants/automation.js';

const emailConnectionSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    provider: { type: String, enum: Object.values(EMAIL_PROVIDERS), required: true, index: true },
    accountEmail: { type: String, required: true, trim: true, lowercase: true },
    status: {
      type: String,
      enum: ['OAUTH_PENDING', 'CONNECTED', 'DISCONNECTED', 'TOKEN_EXPIRED', 'ERROR'],
      default: 'OAUTH_PENDING',
      index: true
    },
    scopes: { type: [String], default: [] },
    oauthStateHash: { type: String, default: '' },
    encryptedAccessToken: { type: String, default: '' },
    encryptedRefreshToken: { type: String, default: '' },
    tokenExpiresAt: { type: Date, default: null },
    lastSyncedAt: { type: Date, default: null },
    lastError: { type: String, default: '' },
    disconnectedAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    collection: 'email_connections',
    toJSON: {
      transform(_doc, ret) {
        delete ret.encryptedAccessToken;
        delete ret.encryptedRefreshToken;
        delete ret.oauthStateHash;
        delete ret.__v;
        return ret;
      }
    }
  }
);

emailConnectionSchema.index({ companyId: 1, provider: 1, accountEmail: 1 });

export const EmailConnection = mongoose.model('EmailConnection', emailConnectionSchema);
