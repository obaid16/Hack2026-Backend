import { escapeHtml, formatNumber, renderBaseA4Layout } from './baseLayout.js';

export function renderCertificateOfOriginDraftHtml({
  documentNumber,
  generationVersion,
  branding,
  effectiveData
}) {
  const pkg = effectiveData.logistics?.packageDetails || {};
  const weightUnit = escapeHtml(pkg.weightUnit || 'KG');

  const rows = (effectiveData.lineItems || [])
    .map(
      (item, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>
          <strong>${escapeHtml(item.productName)}</strong>
          ${item.description ? `<br /><span>${escapeHtml(item.description)}</span>` : ''}
        </td>
        <td>${escapeHtml(item.hsCode || '—')}</td>
        <td class="num">${formatNumber(item.quantity, 4)} ${escapeHtml(item.unitOfMeasurement || '')}</td>
        <td class="num">${formatNumber(item.grossWeight ?? item.netWeight, 2)} ${(item.grossWeight ?? item.netWeight) !== null ? weightUnit : ''}</td>
      </tr>`
    )
    .join('');

  const bannerHtml = `
    <div class="draft-banner">
      DRAFT — NOT AN OFFICIALLY CERTIFIED CERTIFICATE OF ORIGIN<br />
      <span style="font-weight:400;font-size:9.5px">Prepared by ExportMate AI for review and submission to an authorized Chamber of Commerce or issuing authority.</span>
    </div>`;

  const bodyHtml = `
    <div class="grid-2">
      <div class="card">
        <div class="card-title">1. Exporter</div>
        <strong>${escapeHtml(effectiveData.exporter?.name)}</strong><br />
        ${escapeHtml(effectiveData.exporter?.address)}<br />
        Country: ${escapeHtml(effectiveData.exporter?.country)}
      </div>
      <div class="card">
        <div class="card-title">2. Consignee</div>
        <strong>${escapeHtml(effectiveData.consignee?.name || effectiveData.buyer?.name)}</strong><br />
        ${escapeHtml(effectiveData.consignee?.address || effectiveData.buyer?.address)}<br />
        Country: ${escapeHtml(effectiveData.consignee?.country || effectiveData.buyer?.country)}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">3. Origin &amp; Destination</div>
        <strong>Country of Origin:</strong> ${escapeHtml(effectiveData.logistics?.originCountry || '—')}<br />
        <strong>Country of Destination:</strong> ${escapeHtml(effectiveData.logistics?.destinationCountry || '—')}<br />
        <strong>Invoice / Order Reference:</strong> ${escapeHtml(effectiveData.references?.invoiceReference || effectiveData.references?.orderNumber || '—')}
      </div>
      <div class="card">
        <div class="card-title">4. Transport Details</div>
        <strong>Mode:</strong> ${escapeHtml(effectiveData.logistics?.transportMode || '—')}<br />
        <strong>Port of Loading:</strong> ${escapeHtml(effectiveData.logistics?.originPort || '—')}<br />
        <strong>Port of Discharge:</strong> ${escapeHtml(effectiveData.logistics?.destinationPort || '—')}<br />
        <strong>Carrier / Booking:</strong> ${escapeHtml(effectiveData.logistics?.carrierName || '—')} ${effectiveData.logistics?.bookingReference ? `(${escapeHtml(effectiveData.logistics.bookingReference)})` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:30px">#</th>
          <th>Goods Description</th>
          <th style="width:95px">HS Code (Verified)</th>
          <th class="num" style="width:110px">Quantity</th>
          <th class="num" style="width:100px">Weight</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="notes-box">
      <strong>Issuing Authority Placeholder:</strong><br />
      ${escapeHtml(effectiveData.issuingAuthorityPlaceholder || 'To be certified by authorized Chamber of Commerce / Issuing Authority.')}
    </div>

    <div class="sig-grid">
      <div class="sig-box"><strong>Exporter Declaration (Draft)</strong><br />Prepared Date: ${escapeHtml(effectiveData.documentDate)}</div>
      <div class="sig-box"><strong>Authorized Issuing Authority Certification</strong><br />(Unissued Draft — No Official Seal)</div>
    </div>`;

  return renderBaseA4Layout({
    documentTitle: 'Certificate of Origin — Draft',
    documentNumber,
    generationVersion,
    branding,
    bannerHtml,
    bodyHtml
  });
}
