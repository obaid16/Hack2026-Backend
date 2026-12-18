import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIENT_TIMEOUT_MS, resolveClientTimeoutMs } from '@/lib/apiClient';
import { resolveProxyTimeoutMs } from '@/lib/serverAuth';
import { safeExternalUrl } from '@/lib/format';
import {
  AUDIT_ACTIONS,
  ORDER_STATUS,
  SHIPMENT_STATUS,
  isValidAuditAction,
  isValidOrderStatus,
  isValidShipmentStatus,
} from '@/constants/statuses';

const mockCookieMap = new Map();

vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (name) => (mockCookieMap.has(name) ? { name, value: mockCookieMap.get(name) } : undefined),
  }),
}));

function walkFiles(dir, result = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, result);
    } else if (entry.isFile() && /\.(js|jsx)$/.test(entry.name)) {
      result.push(full);
    }
  }
  return result;
}

describe('Phase 10 Stage 1 – Security, Demo Hardening, Session & Timeout Hierarchy', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieMap.clear();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('1. ensures demo passwords and static demo credentials are not exposed in client source bundles', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const files = walkFiles(srcRoot).filter(
      (f) => !f.includes(`${path.sep}app${path.sep}api${path.sep}`) && !f.endsWith(`${path.sep}serverAuth.js`)
    );

    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/DEMO_ACCOUNT/);
      expect(content).not.toMatch(/ExportMate#2026/);
      expect(content).not.toMatch(/NEXT_PUBLIC_DEMO_/);
      expect(content).not.toMatch(/DEMO_USER_PASSWORD/);
      expect(content).not.toMatch(/DEMO_USER_EMAIL/);
    }
  });

  it('2. keeps demo authentication disabled by default and blocks non-configured requests with 403', async () => {
    delete process.env.ENABLE_DEMO_MODE;
    delete process.env.DEMO_USER_EMAIL;
    delete process.env.DEMO_USER_PASSWORD;

    const { GET, POST, isDemoModeEnabled } = await import('@/app/api/auth/demo-login/route');
    expect(isDemoModeEnabled()).toBe(false);

    const statusRes = await GET();
    const statusJson = await statusRes.json();
    expect(statusRes.status).toBe(200);
    expect(statusJson.data.enabled).toBe(false);

    const postReq = new Request('http://127.0.0.1:3000/api/auth/demo-login', {
      method: 'POST',
      headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' },
    });
    const postRes = await POST(postReq);
    const postJson = await postRes.json();
    expect(postRes.status).toBe(403);
    expect(postJson.error.code).toBe('DEMO_DISABLED');
  });

  it('4. safeExternalUrl accepts only HTTP/HTTPS and rejects javascript:, data:, file:, and invalid URLs', () => {
    expect(safeExternalUrl('https://www.wcoomd.org/')).toBe('https://www.wcoomd.org/');
    expect(safeExternalUrl('http://customs.example.com/taric?hs=610910')).toBe(
      'http://customs.example.com/taric?hs=610910'
    );

    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('JaVaScRiPt:alert(document.cookie)')).toBeNull();
    expect(safeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeExternalUrl('file:///etc/passwd')).toBeNull();
    expect(safeExternalUrl('vbscript:msgbox(1)')).toBeNull();
    expect(safeExternalUrl('//evil.example.com/phish')).toBeNull();
    expect(safeExternalUrl('')).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl('not-a-valid-url')).toBeNull();
  });

  it('5-9. validates exact backend Shipment, Order, and Audit Action enums', () => {
    expect(Object.values(SHIPMENT_STATUS)).toHaveLength(13);
    expect(isValidShipmentStatus('DRAFT')).toBe(true);
    expect(isValidShipmentStatus('READY_FOR_DISPATCH')).toBe(true);
    expect(isValidShipmentStatus('CUSTOMS_PROCESSING')).toBe(true);
    expect(isValidShipmentStatus('PLANNED')).toBe(false);
    expect(isValidShipmentStatus('CARGO_READY')).toBe(false);
    expect(isValidShipmentStatus('CUSTOMS_CLEARED')).toBe(false);

    expect(Object.values(ORDER_STATUS)).toHaveLength(11);
    expect(isValidOrderStatus('PROCUREMENT')).toBe(true);
    expect(isValidOrderStatus('READY_FOR_SHIPMENT')).toBe(true);
    expect(isValidOrderStatus('IN_PRODUCTION')).toBe(false);
    expect(isValidOrderStatus('READY_TO_SHIP')).toBe(false);

    expect(isValidAuditAction(AUDIT_ACTIONS.QUOTATION_APPROVED)).toBe(true);
    expect(isValidAuditAction('QUOT')).toBe(false);
    expect(isValidAuditAction('')).toBe(false);
  });

  it('10. enforces consistent client > BFF timeout hierarchy across CRUD, AI, and Document routes', () => {
    const crudClient = resolveClientTimeoutMs('/buyers', {});
    const crudBff = resolveProxyTimeoutMs('buyers', 'application/json');
    expect(crudClient).toBe(CLIENT_TIMEOUT_MS.CRUD);
    expect(crudBff).toBe(25000);
    expect(crudClient).toBeGreaterThan(crudBff);

    const aiClient = resolveClientTimeoutMs('/intelligence/hs-code/suggest', {});
    const aiBff = resolveProxyTimeoutMs('intelligence/hs-code/suggest', 'application/json');
    expect(aiClient).toBe(CLIENT_TIMEOUT_MS.AI);
    expect(aiBff).toBe(45000);
    expect(aiClient).toBeGreaterThan(aiBff);

    const docAnalyzeClient = resolveClientTimeoutMs('/intelligence/documents/analyze', {});
    const docAnalyzeBff = resolveProxyTimeoutMs('intelligence/documents/analyze', 'application/json');
    expect(docAnalyzeClient).toBe(CLIENT_TIMEOUT_MS.LONG_RUNNING);
    expect(docAnalyzeClient).toBe(65000);
    expect(docAnalyzeBff).toBe(55000);
    expect(docAnalyzeClient).toBeGreaterThan(docAnalyzeBff);

    expect(resolveClientTimeoutMs('/document-generation/generate', {})).toBe(65000);
    expect(resolveClientTimeoutMs('/validations/runs', {})).toBe(65000);
    expect(
      resolveClientTimeoutMs('/documents/123/upload-content', { 'Content-Type': 'multipart/form-data' })
    ).toBe(65000);
    expect(CLIENT_TIMEOUT_MS.AUTH).toBe(30000);
  });

  it('11. preserves valid auth cookies during transient upstream 5xx errors in /api/auth/session', async () => {
    mockCookieMap.set('em_access', 'valid-access-jwt');
    mockCookieMap.set('em_refresh', 'valid-refresh-jwt');
    mockCookieMap.set('em_company_id', 'comp-1');

    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: 'Service Unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const { GET } = await import('@/app/api/auth/session/route');
    const res = await GET(new Request('http://127.0.0.1:3000/api/auth/session'));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error.code).toBe('AUTH_UPSTREAM_UNAVAILABLE');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('12. clears cookies on true 401 unauthorized sessions and returns activeCompany from login', async () => {
    mockCookieMap.set('em_access', 'expired-jwt');
    mockCookieMap.set('em_refresh', 'revoked-refresh-jwt');
    mockCookieMap.set('em_company_id', 'comp-1');

    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Invalid token' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const { GET } = await import('@/app/api/auth/session/route');
    const sessionRes = await GET(new Request('http://127.0.0.1:3000/api/auth/session'));
    expect(sessionRes.status).toBe(200);
    const sessionBody = await sessionRes.json();
    expect(sessionBody.data.authenticated).toBe(false);
    const clearedHeader = sessionRes.headers.get('set-cookie') || '';
    expect(clearedHeader).toContain('em_access=');
    expect(clearedHeader).toContain('Max-Age=0');

    global.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).endsWith('/auth/login')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: {
                user: { _id: 'u1', email: 'user@example.com', name: 'Exporter' },
                tokens: { accessToken: 'acc-1', refreshToken: 'ref-1' },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
      if (String(url).endsWith('/auth/me')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: {
                memberships: [{ status: 'ACTIVE', companyId: { _id: 'c1', companyName: 'Apex Exports' } }],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              company: { _id: 'c1', companyName: 'Apex Exports', country: 'Germany' },
              membership: { role: 'COMPANY_OWNER', permissions: ['shipments:read'] },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    });

    const { POST } = await import('@/app/api/auth/login/route');
    const loginReq = new Request('http://127.0.0.1:3000/api/auth/login', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: 'user@example.com', password: 'Password123!' }),
    });
    const loginRes = await POST(loginReq);
    expect(loginRes.status).toBe(200);
    const loginJson = await loginRes.json();
    expect(loginJson.data.activeCompanyId).toBe('c1');
    expect(loginJson.data.activeCompany).toEqual({
      _id: 'c1',
      companyName: 'Apex Exports',
      country: 'Germany',
    });
  });
});
