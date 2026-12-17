import { describe, expect, it } from 'vitest';
import {
  buildCookieOptions,
  isSecureRequest,
  resolveProxyTimeoutMs,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';

function makeRequest(method, headersObj = {}, url = 'http://127.0.0.1:3000/api/proxy/buyers') {
  const headers = new Headers(headersObj);
  return {
    method,
    url,
    headers,
    nextUrl: new URL(url),
  };
}

describe('BFF CSRF and Cookie Security Controls', () => {
  it('blocks mutating cross-origin and Sec-Fetch-Site: cross-site requests with 403', async () => {
    const crossOriginReq = makeRequest('POST', {
      host: 'app.exportmate.ai',
      'x-forwarded-proto': 'https',
      origin: 'https://evil.example.com',
    });
    const blocked = verifyCsrfOrigin(crossOriginReq);
    expect(blocked).not.toBeNull();
    expect(blocked.status).toBe(403);
    const body = await blocked.json();
    expect(body.error.code).toBe('CSRF_ORIGIN_MISMATCH');

    const crossSiteFetch = makeRequest('DELETE', {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'cross-site',
    });
    const blockedSite = verifyCsrfOrigin(crossSiteFetch);
    expect(blockedSite).not.toBeNull();
    expect(blockedSite.status).toBe(403);
  });

  it('allows safe GET requests and matching same-origin mutations', () => {
    const getReq = makeRequest('GET', { 'sec-fetch-site': 'cross-site' });
    expect(verifyCsrfOrigin(getReq)).toBeNull();

    const sameOriginPost = makeRequest('POST', {
      host: 'app.exportmate.ai',
      'x-forwarded-proto': 'https',
      origin: 'https://app.exportmate.ai',
      'sec-fetch-site': 'same-origin',
    });
    expect(verifyCsrfOrigin(sameOriginPost)).toBeNull();
  });

  it('configures HttpOnly and SameSite=Lax cookies and detects HTTPS termination cleanly', () => {
    const httpsReq = makeRequest('POST', { 'x-forwarded-proto': 'https' });
    const httpReq = makeRequest('POST', { host: '127.0.0.1:3000' }, 'http://127.0.0.1:3000/api/auth/login');
    expect(isSecureRequest(httpsReq)).toBe(true);
    expect(isSecureRequest(httpReq)).toBe(false);

    const opts = buildCookieOptions(900, true);
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe('lax');
    expect(opts.secure).toBe(true);
  });

  it('allocates coordinated timeouts for new /intelligence/* endpoints vs standard CRUD routes', () => {
    expect(resolveProxyTimeoutMs('intelligence/documents/analyze', 'application/json')).toBe(55000);
    expect(resolveProxyTimeoutMs('intelligence/hs-code/suggest', 'application/json')).toBe(45000);
    expect(resolveProxyTimeoutMs('intelligence/compliance/check', 'application/json')).toBe(45000);
    expect(resolveProxyTimeoutMs('intelligence/insights', 'application/json')).toBe(45000);
    expect(resolveProxyTimeoutMs('intelligence/assistant/query', 'application/json')).toBe(45000);
    expect(resolveProxyTimeoutMs('buyers', 'application/json')).toBe(25000);
  });
});
