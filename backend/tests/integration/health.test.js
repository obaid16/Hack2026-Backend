import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectTestDatabase, disconnectTestDatabase } from '../setup.js';

let app;

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  app = createApp();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe('Health & OpenAPI Endpoints', () => {
  it('returns 200 and service metadata on GET /', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.service).toBe('exportmate-backend');
    expect(res.body.healthEndpoint).toBe('/api/v1/health');
  });

  it('returns 200 and connected database status on GET /api/v1/health', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database.state).toBe('connected');
    expect(res.body.data.integrations.email.status).toBe('pending_configuration');
  });

  it('serves OpenAPI specification JSON on GET /api/v1/docs.json', async () => {
    const res = await request(app).get('/api/v1/docs.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths['/auth/login']).toBeDefined();
  });

  it('reports safe AI readiness diagnostics on GET /api/v1/health/dependencies without exposing tokens', async () => {
    const res = await request(app).get('/api/v1/health/dependencies');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.aiService).toBeDefined();
    expect(res.body.data.aiService).toHaveProperty('reachable');
    expect(res.body.data.aiService).toHaveProperty('configured');
    expect(res.body.data.aiService).toHaveProperty('tokenConfigured');
    expect(res.body.data.aiService).toHaveProperty('openaiEnabled');
    expect(JSON.stringify(res.body)).not.toContain('test-internal');
  });
});
