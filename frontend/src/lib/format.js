const CURRENCY_LOCALES = {
  INR: 'en-IN',
  GBP: 'en-GB',
  EUR: 'en-IE',
  USD: 'en-US',
};

export function normalizeCurrencyCode(currency) {
  if (typeof currency !== 'string') return null;
  const code = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return null;
  return code;
}

export function formatNumber(value, decimals = 2) {
  if (value === null || value === undefined || typeof value === 'boolean') return '—';
  if (typeof value === 'string' && value.trim() === '') return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatCurrency(amount, currency) {
  if (amount === null || amount === undefined || typeof amount === 'boolean') return '—';
  if (typeof amount === 'string' && amount.trim() === '') return '—';
  const num = Number(amount);
  if (!Number.isFinite(num)) return '—';

  const code = normalizeCurrencyCode(currency);
  if (!code) {
    const rawCur = typeof currency === 'string' ? currency.trim() : '';
    const formatted = formatNumber(num, 2);
    return rawCur ? `${formatted} (${rawCur})` : `${formatted} (Unassigned Currency)`;
  }

  const locale = CURRENCY_LOCALES[code] || 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${code} ${num.toFixed(2)}`;
  }
}

export function formatDate(value, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

export function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '—';
  const size = Number(bytes);
  if (Number.isNaN(size) || size <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1);
  return `${(size / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function resolveId(entity) {
  if (!entity) return '';
  if (typeof entity === 'string') return entity;
  return entity._id || entity.id || '';
}

export function toProxyUrl(backendRelativeOrAbsoluteUrl) {
  if (!backendRelativeOrAbsoluteUrl) return null;
  if (
    backendRelativeOrAbsoluteUrl.startsWith('http://') ||
    backendRelativeOrAbsoluteUrl.startsWith('https://')
  ) {
    // Route local/internal API storage URLs through same-origin BFF proxy; keep external S3/R2 presigned URLs direct
    const match = backendRelativeOrAbsoluteUrl.match(/\/api\/v1\/((?:documents|document-generation)\/.+)$/);
    if (match) {
      return `/api/proxy/${match[1]}`;
    }
    return backendRelativeOrAbsoluteUrl;
  }
  if (backendRelativeOrAbsoluteUrl.startsWith('/api/v1/')) {
    return `/api/proxy/${backendRelativeOrAbsoluteUrl.slice('/api/v1/'.length)}`;
  }
  if (backendRelativeOrAbsoluteUrl.startsWith('/')) {
    return `/api/proxy${backendRelativeOrAbsoluteUrl}`;
  }
  return `/api/proxy/${backendRelativeOrAbsoluteUrl}`;
}

export function safeExternalUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith('//') || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractErrorMessage(err, fallback = 'Something went wrong') {
  if (!err) return fallback;
  const payload = err?.response?.data || err?.data || err;
  if (typeof payload === 'string' && payload.trim()) return payload;
  const details = payload?.error?.details;
  if (Array.isArray(details) && details.length > 0) {
    return details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join(' | ');
  }
  return (
    payload?.error?.message ||
    payload?.message ||
    err?.message ||
    fallback
  );
}
