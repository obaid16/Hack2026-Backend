import axios from 'axios';
import { extractErrorMessage } from '@/lib/format';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || '/api/proxy';

export const authClient = axios.create({
  baseURL: '/api/auth',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 25000,
});

export const apiClient = axios.create({
  baseURL: apiBase,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 45000,
});

let activeCompanyHeader = null;

export function setApiCompanyHeader(companyId) {
  activeCompanyHeader = companyId ? String(companyId) : null;
}

apiClient.interceptors.request.use((config) => {
  if (activeCompanyHeader && !config.headers['x-company-id']) {
    config.headers['x-company-id'] = activeCompanyHeader;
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
