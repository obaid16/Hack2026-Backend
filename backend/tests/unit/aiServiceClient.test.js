import { afterEach, describe, expect, it, vi } from 'vitest';
import '../setup.js';
import { HttpAiServiceClient } from '../../src/integrations/ai/aiService.client.js';

describe('AI Service Client – Authenticated Communication, Timeouts & Diagnostics', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('sends authenticated request with X-Internal-Service-Token and trims trailing slashes', async () => {
    let capturedUrl = null;
    let capturedHeaders = null;
    globalThis.fetch = vi.fn(async (url, opts) => {
      capturedUrl = url;
      capturedHeaders = opts.headers;
      return new Response(
        JSON.stringify({ processingId: 'p1', detectedDocumentType: 'PURCHASE_ORDER', extractedFields: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const client = new HttpAiServiceClient({
      getBaseUrl: () => 'https://exportmate-ai.onrender.com/',
      getToken: () => 'internal-shared-secret-minimum-32-chars',
      getTimeoutMs: () => 15000,
    });
    const res = await client.processDocument({ processingId: 'p1' });

    expect(capturedUrl).toBe('https://exportmate-ai.onrender.com/internal/process-document');
    expect(capturedHeaders['X-Internal-Service-Token']).toBe('internal-shared-secret-minimum-32-chars');
    expect(res.detectedDocumentType).toBe('PURCHASE_ORDER');
    expect(client.getConfigSummary()).toMatchObject({
      configured: true,
      tokenConfigured: true,
      targetOrigin: 'https://exportmate-ai.onrender.com',
      timeoutMs: 15000,
    });

    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          openaiEnabled: true,
          providers: { llm: { active: 'openai', enabled: true, configured: true } },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const healthOk = await client.checkHealth();
    expect(healthOk).toMatchObject({
      reachable: true,
      status: 'healthy',
      configured: true,
      tokenConfigured: true,
      openaiEnabled: true,
      llmConfigured: true,
    });
    expect(JSON.stringify(healthOk)).not.toContain('internal-shared-secret');
  });

  it('propagates 401 authentication failure cleanly when tokens do not match', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: false,
          error: { code: 'INVALID_INTERNAL_SERVICE_TOKEN', message: 'Invalid or missing internal service authentication token' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const client = new HttpAiServiceClient({
      getBaseUrl: () => 'https://exportmate-ai.onrender.com',
      getToken: () => 'wrong-token-minimum-32-characters-long',
    });
    await expect(client.processDocument({ processingId: 'p1' })).rejects.toMatchObject({
      statusCode: 401,
      code: 'INVALID_INTERNAL_SERVICE_TOKEN',
    });
  });

  it('classifies timeouts, DNS failures, connection failures, and malformed JSON cleanly', async () => {
    const client = new HttpAiServiceClient({
      getBaseUrl: () => 'https://exportmate-ai.onrender.com',
      getToken: () => 'internal-shared-secret-minimum-32-chars',
    });

    // Timeout
    globalThis.fetch = vi.fn(async () => {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    });
    await expect(client.processDocument({ processingId: 'p1' })).rejects.toMatchObject({
      statusCode: 504,
      code: 'AI_SERVICE_TIMEOUT',
    });

    // DNS failure
    globalThis.fetch = vi.fn(async () => {
      const err = new Error('fetch failed');
      err.cause = Object.assign(new Error('getaddrinfo ENOTFOUND bad-host'), { code: 'ENOTFOUND' });
      throw err;
    });
    await expect(client.processDocument({ processingId: 'p1' })).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_SERVICE_DNS_ERROR',
    });
    const healthDns = await client.checkHealth();
    expect(healthDns.reachable).toBe(false);
    expect(healthDns.category).toBe('DNS_FAILURE');

    // Connection refused
    globalThis.fetch = vi.fn(async () => {
      const err = new Error('fetch failed');
      err.cause = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:8001'), { code: 'ECONNREFUSED' });
      throw err;
    });
    await expect(client.processDocument({ processingId: 'p1' })).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_SERVICE_CONNECTION_ERROR',
    });

    // Invalid JSON response
    globalThis.fetch = vi.fn(async () => new Response('<html>502 Bad Gateway</html>', { status: 200 }));
    await expect(client.processDocument({ processingId: 'p1' })).rejects.toMatchObject({
      statusCode: 502,
      code: 'AI_SERVICE_INVALID_RESPONSE',
    });
  });
});
