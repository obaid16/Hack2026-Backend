import { escapeHtml, formatNumber, renderBaseA4Layout } from './baseLayout.js';

export function renderPackingListHtml({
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
          ${item.sku ? `<br /><span style="color:#6b7280">SKU: ${escapeHtml(item.sku)}</span>` : ''}
          ${item.description ? `<br /><span>${escapeHtml(item.description)}</span>` : ''}
        </td>
        <td class="num">${item.packageCount ? formatNumber(item.packageCount, 0) : '—'} ${escapeHtml(item.packageType || '')}</td>
        <td class="num">${formatNumber(item.quantity, 4)} ${escapeHtml(item.unitOfMeasurement || '')}</td>
        <td class="num">${formatNumber(item.netWeight, 2)} ${item.netWeight !== null && item.netWeight !== undefined ? weightUnit : ''}</td>
        <td class="num">${formatNumber(item.grossWeight, 2)} ${item.grossWeight !== null && item.grossWeight !== undefined ? weightUnit : ''}</td>
        <td>${escapeHtml(item.dimensions || '—')}</td>
      </tr>`
    )
    .join('');

  const bodyHtml = `
    <div class="grid-2">
      <div class="card">
        <div class="card-title">Exporter</div>
        <strong>${escapeHtml(effectiveData.exporter?.name)}</strong><br />
        ${escapeHtml(effectiveData.exporter?.address)}<br />
        Country: ${escapeHtml(effectiveData.exporter?.country)}
      </div>
      <div class="card">
        <div class="card-title">Buyer / Consignee</div>
        <strong>${escapeHtml(effectiveData.consignee?.name || effectiveData.buyer?.name)}</strong><br />
        ${escapeHtml(effectiveData.consignee?.address || effectiveData.buyer?.address)}<br />
        Country: ${escapeHtml(effectiveData.consignee?.country || effectiveData.buyer?.country)}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">Packing List References</div>
        <strong>Date:</strong> ${escapeHtml(effectiveData.documentDate)}<br />
        <strong>Invoice Ref:</strong> ${escapeHtml(effectiveData.references?.invoiceReference || '—')}<br />
        <strong>Order Ref:</strong> ${escapeHtml(effectiveData.references?.orderNumber || '—')}<br />
        <strong>Shipment Ref:</strong> ${escapeHtml(effectiveData.references?.shipmentNumber || '—')}
      </div>
      <div class="card">
        <div class="card-title">Shipping Marks &amp; Summary</div>
        <strong>Shipping Marks:</strong> ${escapeHtml(pkg.marksAndNumbers || '—')}<br />
        <strong>Total Packages:</strong> ${formatNumber(pkg.totalPackages, 0)} ${escapeHtml(pkg.packageType || '')}<br />
        <strong>Total Net Weight:</strong> ${formatNumber(pkg.totalNetWeight, 2)} ${weightUnit}<br />
        <strong>Total Gross Weight:</strong> ${formatNumber(pkg.totalGrossWeight, 2)} ${weightUnit}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:28px">#</th>
          <th>Product Description</th>
          <th class="num" style="width:95px">Packages</th>
          <th class="num" style="width:95px">Quantity</th>
          <th class="num" style="width:85px">Net Wt</th>
          <th class="num" style="width:85px">Gross Wt</th>
          <th style="width:90px">Dimensions</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="sig-grid">
      <div class="sig-box"><strong>Total Packages:</strong> ${formatNumber(pkg.totalPackages, 0)} | <strong>Net:</strong> ${formatNumber(pkg.totalNetWeight, 2)} ${weightUnit} | <strong>Gross:</strong> ${formatNumber(pkg.totalGrossWeight, 2)} ${weightUnit}</div>
      <div class="sig-box"><strong>For ${escapeHtml(effectiveData.exporter?.name)} (Authorized Signatory)</strong><br />Signature &amp; Date: _______________________</div>
    </div>`;

  return renderBaseA4Layout({
    documentTitle: 'Packing List',
    documentNumber,
    generationVersion,
    branding,
    bodyHtml
  });
}
