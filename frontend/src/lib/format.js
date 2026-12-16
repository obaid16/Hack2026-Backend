export function formatCurrency(amount, currency = 'USD') {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = Number(amount);
  if (Number.isNaN(num)) return `${amount} ${currency || ''}`.trim();
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency || 'USD'} ${num.toFixed(2)}`;
  }
}

export function formatNumber(value, decimals = 2) {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(num);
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
