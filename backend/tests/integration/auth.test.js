import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from '../setup.js';

let app;
let User;
let generateOpaqueToken;
let hashToken;

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ User } = await import('../../src/models/User.js'));
  ({ generateOpaqueToken, hashToken } = await import('../../src/utils/tokens.js'));
  app = createApp();
});

beforeEach(async () => {
  await clearTestDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe('Authentication & Session Management API', () => {
  const validUser = {
    name: 'Priya Sharma',
    email: 'priya@globalexports.com',
    password: 'StrongPassword1'
  };

  it('registers a user, prevents duplicate email, and reports pending email provider honestly', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(validUser);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(validUser.email);
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.emailDelivery.status).toBe('pending_integration');

    const dupRes = await request(app).post('/api/v1/auth/register').send(validUser);
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  it('rejects privileged fields like platformRole or status in registration body', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...validUser, platformRole: 'PLATFORM_SUPER_ADMIN' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in, accesses /me, rotates refresh tokens, and detects refresh token reuse', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: validUser.email,
      password: validUser.password
    });

    expect(loginRes.status).toBe(200);
    const { accessToken, refreshToken } = loginRes.body.data.tokens;
    expect(accessToken).toBeTruthy();
    expect(refreshToken).toBeTruthy();

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe(validUser.email);

    // Refresh token rotation
    const refreshRes = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
    expect(refreshRes.status).toBe(200);
    const rotatedRefresh = refreshRes.body.data.tokens.refreshToken;
    expect(rotatedRefresh).not.toBe(refreshToken);

    // Reusing old refresh token triggers family revocation
    const reuseRes = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // Rotated token is now also invalidated because the family was revoked
    const postReuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotatedRefresh });
    expect(postReuseRes.status).toBe(401);
  });

  it('verifies email, resets password, and invalidates all active sessions', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);

    const rawVerifyToken = generateOpaqueToken(32);
    await User.updateOne(
      { email: validUser.email },
      {
        emailVerificationTokenHash: hashToken(rawVerifyToken),
        emailVerificationExpiresAt: new Date(Date.now() + 60000)
      }
    );

    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: rawVerifyToken });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.emailVerified).toBe(true);

    // Login to establish an active session
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: validUser.email,
      password: validUser.password
    });
    const oldAccessToken = loginRes.body.data.tokens.accessToken;

    // Trigger forgot password & inject known reset token for integration test
    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: validUser.email });
    expect(forgotRes.status).toBe(200);

    const rawResetToken = generateOpaqueToken(32);
    await User.updateOne(
      { email: validUser.email },
      {
        passwordResetTokenHash: hashToken(rawResetToken),
        passwordResetExpiresAt: new Date(Date.now() + 60000)
      }
    );

    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: rawResetToken,
      newPassword: 'NewStrongPassword2'
    });
    expect(resetRes.status).toBe(200);

    // Old session access token must be rejected
    const meAfterReset = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${oldAccessToken}`);
    expect(meAfterReset.status).toBe(401);
    expect(meAfterReset.body.error.code).toBe('SESSION_REVOKED');

    // Login succeeds with new password
    const newLoginRes = await request(app).post('/api/v1/auth/login').send({
      email: validUser.email,
      password: 'NewStrongPassword2'
    });
    expect(newLoginRes.status).toBe(200);
  });

  it('logs out and invalidates current session', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: validUser.email,
      password: validUser.password
    });
    const { accessToken } = loginRes.body.data.tokens;

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(logoutRes.status).toBe(200);

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(401);
  });
});
