import { describe, expect, it } from 'vitest';
import '../setup.js';
import {
  generateOpaqueToken,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken
} from '../../src/utils/tokens.js';

describe('Token Utilities', () => {
  it('hashes opaque tokens deterministically without exposing raw value', () => {
    const raw = generateOpaqueToken(32);
    const h1 = hashToken(raw);
    const h2 = hashToken(raw);

    expect(raw).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(raw);
  });

  it('signs and verifies access tokens while rejecting refresh tokens as access tokens', () => {
    const access = signAccessToken({
      userId: '507f1f77bcf86cd799439011',
      sessionId: '507f1f77bcf86cd799439012',
      platformRole: 'USER'
    });
    const decoded = verifyAccessToken(access);
    expect(decoded.sub).toBe('507f1f77bcf86cd799439011');
    expect(decoded.type).toBe('access');

    const refresh = signRefreshToken({
      userId: '507f1f77bcf86cd799439011',
      sessionId: '507f1f77bcf86cd799439012',
      tokenFamily: 'fam-1',
      jti: 'jti-1'
    });

    expect(() => verifyAccessToken(refresh)).toThrow();
    expect(verifyRefreshToken(refresh).type).toBe('refresh');
  });
});
