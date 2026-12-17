export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatMoney(amount, currency = 'USD') {
  const num = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num);
  } catch {
    return `${currency || 'USD'} ${num.toFixed(2)}`;
  }
}

export function formatNumber(val, decimals = 2) {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (!Number.isFinite(num)) return escapeHtml(val);
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals
  });
}

function safeLogoHtml(branding) {
  if (!branding?.logo) return '';
  const logo = String(branding.logo).trim();
  // Only allow safe inline data URIs for images; avoid external SSRF fetches inside headless Chromium
  if (!logo.startsWith('data:image/')) {
    return '';
  }
  return `<img src="${escapeHtml(logo)}" alt="Company Logo" style="max-height:46px;max-width:150px;object-fit:contain;margin-bottom:6px;" />`;
}

export function renderBaseA4Layout({
  documentTitle,
  documentNumber,
  generationVersion,
  branding = {},
  bannerHtml = '',
  bodyHtml
}) {
  const primary = escapeHtml(branding.primaryColor || '#0F2A4A');
  const accent = escapeHtml(branding.accentColor || '#1E6091');

  const contactBits = [branding.contactEmail, branding.contactPhone, branding.website]
    .filter(Boolean)
    .map(escapeHtml)
    .join(' | ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(documentTitle)} - ${escapeHtml(documentNumber)}</title>
  <style>
    @page {
      size: A4;
      margin: 18mm 14mm 18mm 14mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
      font-size: 10.5px;
      line-height: 1.45;
      color: #1f2937;
      margin: 0;
      padding: 0;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid ${primary};
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .company-block h1 {
      margin: 0 0 4px 0;
      font-size: 16px;
      color: ${primary};
    }
    .company-meta {
      font-size: 9.5px;
      color: #4b5563;
      max-width: 340px;
    }
    .doc-badge {
      text-align: right;
    }
    .doc-badge .title {
      font-size: 16px;
      font-weight: 700;
      color: ${accent};
      letter-spacing: 0.4px;
      text-transform: uppercase;
    }
    .doc-badge .meta {
      font-size: 9.5px;
      color: #374151;
      margin-top: 3px;
    }
    .draft-banner {
      border: 2px solid #b91c1c;
      background-color: #fef2f2;
      color: #991b1b;
      padding: 8px 12px;
      font-weight: 700;
      text-align: center;
      font-size: 11px;
      letter-spacing: 0.5px;
      margin-bottom: 14px;
      border-radius: 4px;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 14px;
    }
    .card {
      border: 1px solid #d1d5db;
      border-radius: 4px;
      padding: 8px 10px;
      background: #fafafa;
      break-inside: avoid;
    }
    .card-title {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      color: ${primary};
      border-bottom: 1px solid #e5e7eb;
      padding-bottom: 3px;
      margin-bottom: 5px;
      letter-spacing: 0.4px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
    }
    thead {
      display: table-header-group;
    }
    tr {
      break-inside: avoid;
    }
    th {
      background-color: ${primary};
      color: #ffffff;
      font-size: 9.5px;
      font-weight: 600;
      text-align: left;
      padding: 6px 7px;
      border: 1px solid ${primary};
    }
    td {
      padding: 6px 7px;
      border: 1px solid #d1d5db;
      vertical-align: top;
      font-size: 9.8px;
    }
    .num { text-align: right; white-space: nowrap; }
    .totals-wrap {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 14px;
      break-inside: avoid;
    }
    .totals-table {
      width: 280px;
      margin-bottom: 0;
    }
    .totals-table td {
      padding: 5px 8px;
    }
    .totals-table tr.grand td {
      font-weight: 700;
      font-size: 11px;
      background-color: #f3f4f6;
      color: ${primary};
      border-top: 2px solid ${primary};
    }
    .notes-box {
      border: 1px solid #d1d5db;
      padding: 8px 10px;
      border-radius: 4px;
      margin-bottom: 16px;
      break-inside: avoid;
      font-size: 9.5px;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
      margin-top: 18px;
      break-inside: avoid;
    }
    .sig-box {
      border-top: 1px solid #6b7280;
      padding-top: 6px;
      font-size: 9.5px;
      color: #374151;
      min-height: 42px;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="company-block">
      ${safeLogoHtml(branding)}
      <h1>${escapeHtml(branding.companyName || '')}</h1>
      <div class="company-meta">
        ${escapeHtml(branding.address || '')}<br />
        ${contactBits}
      </div>
    </div>
    <div class="doc-badge">
      <div class="title">${escapeHtml(documentTitle)}</div>
      <div class="meta">
        <strong>No:</strong> ${escapeHtml(documentNumber)}<br />
        <strong>Version:</strong> v${escapeHtml(generationVersion)}
      </div>
    </div>
  </div>
  ${bannerHtml}
  ${bodyHtml}
</body>
</html>`;
}
