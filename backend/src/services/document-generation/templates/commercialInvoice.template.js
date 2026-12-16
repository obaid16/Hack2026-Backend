import { escapeHtml, formatMoney, formatNumber, renderBaseA4Layout } from './baseLayout.js';

export function renderCommercialInvoiceHtml({
  documentNumber,
  generationVersion,
  branding,
  effectiveData,
  financialSnapshot
}) {
  const currency = financialSnapshot?.currency || effectiveData.tradeTerms?.currency || 'USD';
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
        <td>${escapeHtml(item.hsCode || '—')}</td>
        <td class="num">${formatNumber(item.quantity, 4)} ${escapeHtml(item.unitOfMeasurement || '')}</td>
        <td class="num">${formatMoney(item.unitPrice, currency)}</td>
        <td class="num">${formatMoney(item.lineTotal, currency)}</td>
      </tr>`
    )
    .join('');

  const chargeRows = (financialSnapshot?.additionalCharges || [])
    .map(
      (c) => `<tr><td>${escapeHtml(c.label)}</td><td class="num">${formatMoney(c.amount, currency)}</td></tr>`
    )
    .join('');

  const bodyHtml = `
    <div class="grid-2">
      <div class="card">
        <div class="card-title">Exporter</div>
        <strong>${escapeHtml(effectiveData.exporter?.name)}</strong><br />
        ${escapeHtml(effectiveData.exporter?.address)}<br />
        Country: ${escapeHtml(effectiveData.exporter?.country)}
        ${effectiveData.exporter?.iecCode ? `<br />IEC: ${escapeHtml(effectiveData.exporter.iecCode)}` : ''}
        ${effectiveData.exporter?.taxId ? `<br />Tax ID: ${escapeHtml(effectiveData.exporter.taxId)}` : ''}
      </div>
      <div class="card">
        <div class="card-title">Buyer / Importer</div>
        <strong>${escapeHtml(effectiveData.buyer?.name)}</strong><br />
        ${escapeHtml(effectiveData.buyer?.address)}<br />
        Country: ${escapeHtml(effectiveData.buyer?.country)}
        ${effectiveData.buyer?.taxId ? `<br />Tax ID: ${escapeHtml(effectiveData.buyer.taxId)}` : ''}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">Consignee &amp; Notify Party</div>
        <strong>Consignee:</strong> ${escapeHtml(effectiveData.consignee?.name || effectiveData.buyer?.name)}<br />
        ${escapeHtml(effectiveData.consignee?.address || effectiveData.buyer?.address)}
        ${effectiveData.notifyParty ? `<br /><strong>Notify Party:</strong> ${escapeHtml(effectiveData.notifyParty)}` : ''}
      </div>
      <div class="card">
        <div class="card-title">Invoice &amp; Shipment References</div>
        <strong>Invoice Date:</strong> ${escapeHtml(effectiveData.documentDate)}<br />
        <strong>Order Ref:</strong> ${escapeHtml(effectiveData.references?.orderNumber || '—')}<br />
        <strong>Buyer PO Ref:</strong> ${escapeHtml(effectiveData.references?.purchaseOrderNumber || '—')}<br />
        <strong>Incoterm / Payment:</strong> ${escapeHtml(effectiveData.tradeTerms?.incoterm || '—')} / ${escapeHtml(effectiveData.tradeTerms?.paymentTerms || '—')}<br />
        <strong>Origin &rarr; Destination:</strong> ${escapeHtml(effectiveData.logistics?.originCountry || '—')} &rarr; ${escapeHtml(effectiveData.logistics?.destinationCountry || '—')}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:30px">#</th>
          <th>Product Description</th>
          <th style="width:85px">HS Code</th>
          <th class="num" style="width:105px">Quantity</th>
          <th class="num" style="width:95px">Unit Price</th>
          <th class="num" style="width:110px">Line Total</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="totals-wrap">
      <table class="totals-table">
        <tr><td>Subtotal</td><td class="num">${formatMoney(financialSnapshot?.subtotal, currency)}</td></tr>
        ${
          financialSnapshot?.discount?.amount > 0
            ? `<tr><td>Discount</td><td class="num">-${formatMoney(financialSnapshot.discount.amount, currency)}</td></tr>`
            : ''
        }
        ${chargeRows}
        ${
          financialSnapshot?.tax?.amount > 0
            ? `<tr><td>Tax (${formatNumber(financialSnapshot.tax.rate, 2)}%)</td><td class="num">${formatMoney(financialSnapshot.tax.amount, currency)}</td></tr>`
            : ''
        }
        <tr class="grand"><td>Invoice Total (${escapeHtml(currency)})</td><td class="num">${formatMoney(financialSnapshot?.grandTotal, currency)}</td></tr>
      </table>
    </div>

    <div class="notes-box">
      <strong>Declaration:</strong> ${escapeHtml(effectiveData.declarationText || '')}
    </div>

    <div class="sig-grid">
      <div class="sig-box"><strong>Exporter Reference</strong><br />Date: ${escapeHtml(effectiveData.documentDate)}</div>
      <div class="sig-box"><strong>For ${escapeHtml(effectiveData.exporter?.name)} (Authorized Signatory)</strong><br />Signature: _______________________</div>
    </div>`;

  return renderBaseA4Layout({
    documentTitle: 'Commercial Invoice',
    documentNumber,
    generationVersion,
    branding,
    bodyHtml
  });
}
