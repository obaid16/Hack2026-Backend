import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { env } from '../config/environment.js';
import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { USER_STATUS } from '../constants/statuses.js';
import { emailService } from '../integrations/email/email.service.js';
import { membershipRepository } from '../repositories/membership.repository.js';
import { sessionRepository } from '../repositories/session.repository.js';
import { userRepository } from '../repositories/user.repository.js';
import { ApiError } from '../utils/ApiError.js';
import {
  generateOpaqueToken,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken
} from '../utils/tokens.js';
import { auditService } from './audit.service.js';

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

class AuthService {
  async register({ name, email, password, requestMeta = {} }) {
    const existing = await userRepository.findByEmail(email);
    if (existing) {
      throw ApiError.conflict('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
    }

    const passwordHash = await bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS);
    const rawVerificationToken = generateOpaqueToken(32);

    const user = await userRepository.create({
      name,
      email,
      passwordHash,
      status: USER_STATUS.ACTIVE,
      emailVerified: false,
      emailVerificationTokenHash: hashToken(rawVerificationToken),
      emailVerificationExpiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS)
    });

    const emailDelivery = await emailService.sendVerificationEmail({
      to: user.email,
      name: user.name,
      token: rawVerificationToken
    });

    await auditService.record({
      userId: user._id,
      action: AUDIT_ACTIONS.USER_REGISTERED,
      resourceType: 'User',
      resourceId: user._id,
      metadata: {
        ...requestMeta,
        emailDeliveryStatus: emailDelivery.status
      }
    });

    return {
      user: user.toJSON(),
      emailDelivery
    };
  }

  async login({ email, password, requestMeta = {} }) {
    const user = await userRepository.findByEmail(email, { includeSecrets: true });
    if (!user) {
      throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw ApiError.tooManyRequests(
        'Account is temporarily locked due to repeated failed login attempts. Try again later.',
        'ACCOUNT_LOCKED'
      );
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      const nextAttempts = (user.failedLoginAttempts || 0) + 1;
      const shouldLock = nextAttempts >= env.AUTH_LOCKOUT_MAX_ATTEMPTS;
      const lockedUntil = shouldLock
        ? new Date(Date.now() + env.AUTH_LOCKOUT_DURATION_MINUTES * 60 * 1000)
        : null;

      await userRepository.updateById(user._id, {
        failedLoginAttempts: shouldLock ? 0 : nextAttempts,
        lockedUntil
      });

      await auditService.record({
        userId: user._id,
        action: shouldLock ? AUDIT_ACTIONS.ACCOUNT_LOCKED : AUDIT_ACTIONS.USER_LOGIN_FAILED,
        resourceType: 'User',
        resourceId: user._id,
        metadata: { ...requestMeta, failedLoginAttempts: nextAttempts }
      });

      if (shouldLock) {
        throw ApiError.tooManyRequests(
          'Account temporarily locked due to repeated failed login attempts. Try again later.',
          'ACCOUNT_LOCKED'
        );
      }
      throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (user.status !== USER_STATUS.ACTIVE) {
      throw ApiError.forbidden(
        `Account is ${user.status.toLowerCase()}. Contact an administrator.`,
        'ACCOUNT_INACTIVE'
      );
    }

    const tokenFamily = crypto.randomUUID();
    const jti = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000);

    // Create placeholder session first to bind refresh JWT to the session ID
    const session = await sessionRepository.create({
      userId: user._id,
      refreshTokenHash: 'pending',
      tokenFamily,
      jti,
      expiresAt,
      userAgent: requestMeta.userAgent || 'unknown',
      ipAddress: requestMeta.ipAddress || 'unknown',
      lastUsedAt: new Date()
    });

    const refreshToken = signRefreshToken({
      userId: user._id,
      sessionId: session._id,
      tokenFamily,
      jti
    });

    session.refreshTokenHash = hashToken(refreshToken);
    await session.save();

    const accessToken = signAccessToken({
      userId: user._id,
      sessionId: session._id,
      platformRole: user.platformRole
    });

    await userRepository.updateById(user._id, {
      lastLogin: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null
    });

    await auditService.record({
      userId: user._id,
      action: AUDIT_ACTIONS.USER_LOGGED_IN,
      resourceType: 'Session',
      resourceId: session._id,
      metadata: requestMeta
    });

    return {
      user: user.toJSON(),
      tokens: {
        accessToken,
        refreshToken,
        tokenType: 'Bearer',
        expiresIn: env.JWT_ACCESS_EXPIRES_IN
      },
      session: {
        id: session._id,
        expiresAt: session.expiresAt
      }
    };
  }

  async refresh({ refreshToken, requestMeta = {} }) {
    let decoded;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      throw ApiError.unauthorized('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
    }

    const session = await sessionRepository.findById(decoded.sid);
    if (!session) {
      throw ApiError.unauthorized('Session not found or expired', 'SESSION_NOT_FOUND');
    }

    const presentedHash = hashToken(refreshToken);

    // Detect refresh token reuse (revoked session or stale rotated token)
    if (session.isRevoked || session.refreshTokenHash !== presentedHash) {
      await sessionRepository.revokeTokenFamily(session.tokenFamily, 'token_reuse_detected');
      await auditService.record({
        userId: session.userId,
        action: AUDIT_ACTIONS.TOKEN_REUSE_DETECTED,
        resourceType: 'Session',
        resourceId: session._id,
        metadata: requestMeta
      });
      throw ApiError.unauthorized(
        'Refresh token reuse detected. Session family has been revoked.',
        'REFRESH_TOKEN_REUSED'
      );
    }

    if (session.expiresAt <= new Date()) {
      await sessionRepository.revokeById(session._id, 'expired');
      throw ApiError.unauthorized('Refresh session has expired', 'SESSION_EXPIRED');
    }

    const user = await userRepository.findById(session.userId);
    if (!user || user.status !== USER_STATUS.ACTIVE) {
      await sessionRepository.revokeAllForUser(session.userId, 'account_inactive');
      throw ApiError.forbidden('Account is inactive or unavailable', 'ACCOUNT_INACTIVE');
    }

    const nextJti = crypto.randomUUID();
    const nextExpiresAt = new Date(
      Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000
    );

    const nextRefreshToken = signRefreshToken({
      userId: user._id,
      sessionId: session._id,
      tokenFamily: session.tokenFamily,
      jti: nextJti
    });

    session.refreshTokenHash = hashToken(nextRefreshToken);
    session.jti = nextJti;
    session.expiresAt = nextExpiresAt;
    session.lastUsedAt = new Date();
    if (requestMeta.userAgent) session.userAgent = requestMeta.userAgent;
    if (requestMeta.ipAddress) session.ipAddress = requestMeta.ipAddress;
    await session.save();

    const accessToken = signAccessToken({
      userId: user._id,
      sessionId: session._id,
      platformRole: user.platformRole
    });

    await auditService.record({
      userId: user._id,
      action: AUDIT_ACTIONS.TOKEN_REFRESHED,
      resourceType: 'Session',
      resourceId: session._id,
      metadata: requestMeta
    });

    return {
      tokens: {
        accessToken,
        refreshToken: nextRefreshToken,
        tokenType: 'Bearer',
        expiresIn: env.JWT_ACCESS_EXPIRES_IN
      },
      session: {
        id: session._id,
        expiresAt: session.expiresAt
      }
    };
  }

  async logout({ userId, sessionId, requestMeta = {} }) {
    if (sessionId) {
      await sessionRepository.revokeById(sessionId, 'user_logout');
    }

    await auditService.record({
      userId,
      action: AUDIT_ACTIONS.USER_LOGGED_OUT,
      resourceType: 'Session',
      resourceId: sessionId || null,
      metadata: requestMeta
    });
  }

  async logoutAll({ userId, requestMeta = {} }) {
    const result = await sessionRepository.revokeAllForUser(userId, 'logout_all');

    await auditService.record({
      userId,
      action: AUDIT_ACTIONS.ALL_SESSIONS_REVOKED,
      resourceType: 'User',
      resourceId: userId,
      metadata: {
        ...requestMeta,
        revokedCount: result.modifiedCount ?? 0
      }
    });

    return { revokedCount: result.modifiedCount ?? 0 };
  }

  async listActiveSessions(userId) {
    return sessionRepository.findActiveByUser(userId);
  }

  async revokeSession({ userId, sessionId, requestMeta = {} }) {
    const session = await sessionRepository.findOne({ _id: sessionId, userId });
    if (!session) {
      throw ApiError.notFound('Session not found', 'SESSION_NOT_FOUND');
    }

    await sessionRepository.revokeById(session._id, 'revoked_by_user');

    await auditService.record({
      userId,
      action: AUDIT_ACTIONS.SESSION_REVOKED,
      resourceType: 'Session',
      resourceId: session._id,
      metadata: requestMeta
    });
  }

  async forgotPassword({ email, requestMeta = {} }) {
    const user = await userRepository.findByEmail(email);

    if (user && user.status === USER_STATUS.ACTIVE) {
      const rawResetToken = generateOpaqueToken(32);
      await userRepository.updateById(user._id, {
        passwordResetTokenHash: hashToken(rawResetToken),
        passwordResetExpiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS)
      });

      const emailDelivery = await emailService.sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        token: rawResetToken
      });

      await auditService.record({
        userId: user._id,
        action: AUDIT_ACTIONS.PASSWORD_RESET_REQUESTED,
        resourceType: 'User',
        resourceId: user._id,
        metadata: {
          ...requestMeta,
          emailDeliveryStatus: emailDelivery.status
        }
      });
    }

    return {
      message: 'If an account with that email exists, password reset instructions have been processed.',
      emailProviderStatus: emailService.getStatus().status
    };
  }

  async resetPassword({ token, newPassword, requestMeta = {} }) {
    const tokenHash = hashToken(token);
    const user = await userRepository.findByPasswordResetTokenHash(tokenHash);

    if (!user) {
      throw ApiError.badRequest('Invalid or expired password reset token', 'INVALID_RESET_TOKEN');
    }

    const passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_SALT_ROUNDS);

    await userRepository.updateById(user._id, {
      passwordHash,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null
    });

    // Invalidate all existing sessions on password reset
    await sessionRepository.revokeAllForUser(user._id, 'password_reset');

    await auditService.record({
      userId: user._id,
      action: AUDIT_ACTIONS.PASSWORD_RESET_COMPLETED,
      resourceType: 'User',
      resourceId: user._id,
      metadata: requestMeta
    });
  }

  async verifyEmail({ token, requestMeta = {} }) {
    const tokenHash = hashToken(token);
    const user = await userRepository.findByVerificationTokenHash(tokenHash);

    if (!user) {
      throw ApiError.badRequest(
        'Invalid or expired email verification token',
        'INVALID_VERIFICATION_TOKEN'
      );
    }

    if (user.emailVerified) {
      return { emailVerified: true };
    }

    await userRepository.updateById(user._id, {
      emailVerified: true,
      emailVerificationTokenHash: null,
      emailVerificationExpiresAt: null
    });

    await auditService.record({
      userId: user._id,
      action: AUDIT_ACTIONS.EMAIL_VERIFIED,
      resourceType: 'User',
      resourceId: user._id,
      metadata: requestMeta
    });

    return { emailVerified: true };
  }

  async getCurrentUserProfile(userId) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
    }

    const memberships = await membershipRepository.findUserMemberships(userId);
    return {
      user: user.toJSON(),
      memberships
    };
  }
}

export const authService = new AuthService();
