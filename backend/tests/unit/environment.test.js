import { describe, expect, it } from 'vitest';
import '../setup.js';
import { loadEnvironment } from '../../src/config/environment.js';
import { queueManager } from '../../src/jobs/queueManager.js';

describe('Environment & Cloud Staging Configuration Guards', () => {
  const baseValidEnv = {
    NODE_ENV: 'development',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/exportmate_test',
    JWT_SECRET: 'dev-jwt-secret-minimum-32-characters-long',
    JWT_REFRESH_SECRET: 'dev-refresh-secret-minimum-32-chars-long',
  };

  it('normalizes Render private hostport AI_SERVICE_URL and derives frontendBaseUrl', () => {
    const parsed = loadEnvironment({
      ...baseValidEnv,
      AI_SERVICE_URL: 'exportmate-staging-ai:8001',
      CORS_ORIGIN: 'https://staging.exportmate.example/',
    });
    expect(parsed.AI_SERVICE_URL).toBe('http://exportmate-staging-ai:8001');
    expect(parsed.frontendBaseUrl).toBe('https://staging.exportmate.example');

    const withExplicitFrontend = loadEnvironment({
      ...baseValidEnv,
      AI_SERVICE_URL: 'https://ai.internal.example:8443',
      FRONTEND_BASE_URL: 'https://app.exportmate.example/',
    });
    expect(withExplicitFrontend.AI_SERVICE_URL).toBe('https://ai.internal.example:8443');
    expect(withExplicitFrontend.frontendBaseUrl).toBe('https://app.exportmate.example');
  });

  it('reports pending_configuration in queueManager.checkHealth when REDIS_URL is unset', async () => {
    const health = await queueManager.checkHealth();
    expect(health.reachable).toBe(false);
    expect(health.status).toBe('pending_configuration');
  });

  it('rejects wildcard CORS_ORIGIN and missing encryption/internal secrets in production', () => {
    expect(() =>
      loadEnvironment({
        ...baseValidEnv,
        NODE_ENV: 'production',
        CORS_ORIGIN: '*',
        INTEGRATION_ENCRYPTION_KEY: '01234567890123456789012345678901',
      })
    ).toThrow(/CORS_ORIGIN/i);
  });
});
