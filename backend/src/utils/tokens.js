import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/environment.js';

/**
 * Generates a cryptographically secure random hex token.
 * @param {number} [bytes=32]
 * @returns {string}
 */
export function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Computes deterministic SHA-256 hash for storing sensitive tokens safely.
 * @param {string} rawToken
 * @returns {string}
 */
export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Signs a short-lived JWT access token.
 */
export function signAccessToken({ userId, sessionId, platformRole }) {
  return jwt.sign(
    {
      sub: String(userId),
      sid: String(sessionId),
      platformRole,
      type: 'access'
    },
    env.JWT_SECRET,
    {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      issuer: 'exportmate-api',
      audience: 'exportmate-client'
    }
  );
}

/**
 * Verifies a JWT access token and enforces token type.
 */
export function verifyAccessToken(token) {
  const decoded = jwt.verify(token, env.JWT_SECRET, {
    issuer: 'exportmate-api',
    audience: 'exportmate-client'
  });

  if (decoded.type !== 'access') {
    throw new Error('Invalid token type');
  }
  return decoded;
}

/**
 * Signs a refresh JWT bound to a sessionId and token family.
 */
export function signRefreshToken({ userId, sessionId, tokenFamily, jti }) {
  return jwt.sign(
    {
      sub: String(userId),
      sid: String(sessionId),
      fam: tokenFamily,
      jti,
      type: 'refresh'
    },
    env.JWT_REFRESH_SECRET,
    {
      expiresIn: `${env.JWT_REFRESH_EXPIRES_DAYS}d`,
      issuer: 'exportmate-api',
      audience: 'exportmate-client'
    }
  );
}

/**
 * Verifies a refresh JWT and enforces token type.
 */
export function verifyRefreshToken(token) {
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET, {
    issuer: 'exportmate-api',
    audience: 'exportmate-client'
  });

  if (decoded.type !== 'refresh') {
    throw new Error('Invalid token type');
  }
  return decoded;
}
