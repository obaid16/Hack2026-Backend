import { BaseRepository } from './base.repository.js';
import { Session } from '../models/Session.js';

class SessionRepository extends BaseRepository {
  constructor() {
    super(Session, { supportsSoftDelete: false });
  }

  async findByRefreshTokenHash(refreshTokenHash) {
    return this.model.findOne({ refreshTokenHash }).exec();
  }

  async findActiveByUser(userId) {
    return this.model
      .find({
        userId,
        isRevoked: false,
        expiresAt: { $gt: new Date() }
      })
      .sort({ lastUsedAt: -1 })
      .exec();
  }

  async revokeById(sessionId, reason = 'user_logout', session = null) {
    return this.model
      .findOneAndUpdate(
        { _id: sessionId, isRevoked: false },
        { isRevoked: true, revokedAt: new Date(), revokedReason: reason },
        { new: true, ...(session ? { session } : {}) }
      )
      .exec();
  }

  async revokeTokenFamily(tokenFamily, reason = 'token_reuse_detected', session = null) {
    return this.model
      .updateMany(
        { tokenFamily, isRevoked: false },
        { isRevoked: true, revokedAt: new Date(), revokedReason: reason },
        session ? { session } : undefined
      )
      .exec();
  }

  async revokeAllForUser(userId, reason = 'logout_all', session = null) {
    return this.model
      .updateMany(
        { userId, isRevoked: false },
        { isRevoked: true, revokedAt: new Date(), revokedReason: reason },
        session ? { session } : undefined
      )
      .exec();
  }
}

export const sessionRepository = new SessionRepository();
