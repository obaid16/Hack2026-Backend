import axios from 'axios';
import { extractErrorMessage } from '@/lib/format';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || '/api/proxy';

/**
 * Browser timeout budgets strictly exceed BFF proxy budgets (serverAuth.js):
 * - Auth routes:        30s client > 20s BFF
 * - Standard CRUD:      35s client > 25s BFF
 * - AI intelligence:    55s client > 45s BFF
 * - Doc/PDF/Validation: 65s client > 55s BFF (bounded by Vercel 60s function limit)
 */
export const CLIENT_TIMEOUT_MS = Object.freeze({
  AUTH: 30000,
  CRUD: 35000,
  AI: 55000,
  LONG_RUNNING: 65000,
});

export function resolveClientTimeoutMs(url = '', headers = {}, data = null) {
  const path = String(url || '').toLowerCase();
  const contentType = String(headers?.['Content-Type'] || headers?.['content-type'] || '').toLowerCase();
  const isMultipart =
    contentType.includes('multipart/form-data') ||
    (typeof FormData !== 'undefined' && data instanceof FormData);

  if (
    isMultipart ||
    path.includes('intelligence/documents/analyze') ||
    path.includes('document-generation') ||
    path.includes('/generate') ||
    path.includes('document-processing') ||
    path.includes('/process') ||
    path.includes('validation')
  ) {
    return CLIENT_TIMEOUT_MS.LONG_RUNNING;
  }

  if (path.includes('intelligence/') || path.includes('copilot')) {
    return CLIENT_TIMEOUT_MS.AI;
  }

  return CLIENT_TIMEOUT_MS.CRUD;
}

export const authClient = axios.create({
  baseURL: '/api/auth',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: CLIENT_TIMEOUT_MS.AUTH,
});

export const apiClient = axios.create({
  baseURL: apiBase,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: CLIENT_TIMEOUT_MS.CRUD,
});

let activeCompanyHeader = null;

export function setApiCompanyHeader(companyId) {
  activeCompanyHeader = companyId ? String(companyId) : null;
}

apiClient.interceptors.request.use((config) => {
  if (activeCompanyHeader && !config.headers['x-company-id']) {
    config.headers['x-company-id'] = activeCompanyHeader;
  }
  if (!config.timeout || config.timeout === CLIENT_TIMEOUT_MS.CRUD) {
    config.timeout = resolveClientTimeoutMs(config.url, config.headers, config.data);
  }
  return config;
});

function normalizeAxiosError(error) {
  const message = extractErrorMessage(error, 'Request failed');
  const normalized = new Error(message);
  normalized.status = error?.response?.status || 500;
  normalized.code = error?.response?.data?.error?.code || 'REQUEST_ERROR';
  normalized.details = error?.response?.data?.error?.details || [];
  normalized.raw = error;
  return normalized;
}

apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => Promise.reject(normalizeAxiosError(error))
);

authClient.interceptors.response.use(
  (response) => response.data,
  (error) => Promise.reject(normalizeAxiosError(error))
);

export async function downloadProxyFile(proxyUrl, filename = 'download') {
  const isSameOriginProxy = typeof proxyUrl === 'string' && proxyUrl.startsWith('/api/');
  const res = await fetch(proxyUrl, {
    method: 'GET',
    ...(isSameOriginProxy ? { credentials: 'include' } : {}),
  });
  if (!res.ok) {
    let msg = `Download failed (${res.status})`;
    try {
      const json = await res.json();
      msg = json?.error?.message || json?.message || msg;
    } catch {
      // ignore non-JSON
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
