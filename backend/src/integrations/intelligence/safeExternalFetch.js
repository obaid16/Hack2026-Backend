import net from 'node:net';
import { env } from '../../config/environment.js';
import { ApiError } from '../../utils/ApiError.js';

let fetchOverride = null;

export function setExternalFetchOverride(fn) {
  fetchOverride = fn;
}

export function resetExternalFetchOverride() {
  fetchOverride = null;
}

function isPrivateOrLoopbackHost(hostname) {
  const lower = String(hostname || '').toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local') || lower === '169.254.169.254') {
    return true;
  }
  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  } else if (ipType === 6) {
    if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

export function validateExternalUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw ApiError.badRequest('Invalid external provider URL', 'INVALID_PROVIDER_URL');
  }

  if (parsed.protocol !== 'https:' && !(env.isTest && parsed.protocol === 'http:')) {
    throw ApiError.forbidden(
      `External provider URL must use HTTPS (received ${parsed.protocol})`,
      'EXTERNAL_HTTPS_REQUIRED'
    );
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw ApiError.forbidden(
      'External provider requests to private or loopback addresses are blocked (SSRF protection)',
      'SSRF_HOST_BLOCKED'
    );
  }

  const allowedDomains = env.INTELLIGENCE_ALLOWED_DOMAINS.split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

  const hostLower = parsed.hostname.toLowerCase();
  const isAllowed = allowedDomains.some(
    (domain) => hostLower === domain || hostLower.endsWith(`.${domain}`)
  );

  if (!isAllowed) {
    throw ApiError.forbidden(
      `External host "${parsed.hostname}" is not in INTELLIGENCE_ALLOWED_DOMAINS allowlist`,
      'PROVIDER_DOMAIN_NOT_ALLOWED'
    );
  }

  return parsed.toString();
}

export async function safeExternalFetch(rawUrl, { headers = {}, timeoutMs = null, retries = 1 } = {}) {
  const safeUrl = validateExternalUrl(rawUrl);
  const effectiveTimeout = timeoutMs || env.INTELLIGENCE_HTTP_TIMEOUT_MS;

  if (fetchOverride) {
    return fetchOverride(safeUrl, { headers, timeoutMs: effectiveTimeout });
  }

  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(safeUrl, {
        method: 'GET',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          ...headers
        },
        signal: AbortSignal.timeout(effectiveTimeout)
      });

      if (!response.ok) {
        if (response.status >= 500 && attempt < retries) {
          lastErr = new Error(`Provider HTTP ${response.status}`);
          continue;
        }
        throw new ApiError(502, `External provider returned HTTP ${response.status}`, 'EXTERNAL_PROVIDER_HTTP_ERROR');
      }

      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > env.INTELLIGENCE_MAX_RESPONSE_BYTES) {
        throw new ApiError(502, 'External provider response exceeded maximum size limit', 'EXTERNAL_RESPONSE_TOO_LARGE');
      }

      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > env.INTELLIGENCE_MAX_RESPONSE_BYTES) {
        throw new ApiError(502, 'External provider payload exceeded maximum byte limit', 'EXTERNAL_RESPONSE_TOO_LARGE');
      }

      return JSON.parse(text);
    } catch (err) {
      lastErr = err;
      if (err instanceof ApiError) throw err;
    }
  }

  throw new ApiError(
    503,
    `External data provider unavailable: ${lastErr?.message || 'Request failed'}`,
    'PROVIDER_UNAVAILABLE'
  );
}
