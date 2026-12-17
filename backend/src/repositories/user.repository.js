import { BaseRepository } from './base.repository.js';
import { User } from '../models/User.js';

class UserRepository extends BaseRepository {
  constructor() {
    super(User, { supportsSoftDelete: true });
  }

  async findByEmail(email, { includeSecrets = false, session = null } = {}) {
    const normalized = String(email).trim().toLowerCase();
    const select = includeSecrets
      ? '+passwordHash +emailVerificationTokenHash +emailVerificationExpiresAt +passwordResetTokenHash +passwordResetExpiresAt +failedLoginAttempts +lockedUntil'
      : null;
    return this.findOne({ email: normalized }, { select, session });
  }

  async findByVerificationTokenHash(tokenHash) {
    return this.findOne(
      {
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: { $gt: new Date() }
      },
      { select: '+emailVerificationTokenHash +emailVerificationExpiresAt' }
    );
  }

  async findByPasswordResetTokenHash(tokenHash) {
    return this.findOne(
      {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: new Date() }
      },
      { select: '+passwordResetTokenHash +passwordResetExpiresAt +passwordHash' }
    );
  }
}

export const userRepository = new UserRepository();
