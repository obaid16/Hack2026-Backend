import { USER_STATUS } from '../constants/statuses.js';
import { sessionRepository } from '../repositories/session.repository.js';
import { userRepository } from '../repositories/user.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAccessToken } from '../utils/tokens.js';

/**
 * Verifies Bearer JWT access token, validates live session state, and loads active user.
 */
export const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw ApiError.unauthorized('Missing or malformed Authorization header', 'MISSING_TOKEN');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw ApiError.unauthorized('Access token is empty', 'MISSING_TOKEN');
  }

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (err) {
    const code = err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
    throw ApiError.unauthorized('Invalid or expired access token', code);
  }

  const session = await sessionRepository.findById(decoded.sid);
  if (!session || session.isRevoked || session.expiresAt <= new Date()) {
    throw ApiError.unauthorized('Session is no longer active', 'SESSION_REVOKED');
  }

  const user = await userRepository.findById(decoded.sub);
  if (!user) {
    throw ApiError.unauthorized('User account no longer exists', 'USER_NOT_FOUND');
  }

  if (user.status !== USER_STATUS.ACTIVE) {
    throw ApiError.forbidden(
      `Account is ${user.status.toLowerCase()}. Access denied.`,
      'ACCOUNT_INACTIVE'
    );
  }

  req.user = {
    id: String(user._id),
    email: user.email,
    name: user.name,
    platformRole: user.platformRole,
    status: user.status,
    emailVerified: user.emailVerified
  };
  req.sessionId = String(session._id);

  next();
});
