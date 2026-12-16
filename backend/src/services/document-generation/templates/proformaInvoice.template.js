import { escapeHtml, formatMoney, formatNumber, renderBaseA4Layout } from './baseLayout.js';

export function renderProformaInvoiceHtml({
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
        <div class="card-title">Exporter / Seller</div>
        <strong>${escapeHtml(effectiveData.exporter?.name)}</strong><br />
        ${escapeHtml(effectiveData.exporter?.address)}<br />
        Country: ${escapeHtml(effectiveData.exporter?.country)}
        ${effectiveData.exporter?.taxId ? `<br />Tax ID: ${escapeHtml(effectiveData.exporter.taxId)}` : ''}
      </div>
      <div class="card">
        <div class="card-title">Buyer / Importer</div>
        <strong>${escapeHtml(effectiveData.buyer?.name)}</strong><br />
        ${escapeHtml(effectiveData.buyer?.address)}<br />
        Country: ${escapeHtml(effectiveData.buyer?.country)}
        ${effectiveData.buyer?.email ? `<br />Email: ${escapeHtml(effectiveData.buyer.email)}` : ''}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">Document &amp; References</div>
        <strong>Invoice Date:</strong> ${escapeHtml(effectiveData.documentDate)}<br />
        <strong>Valid Until:</strong> ${escapeHtml(effectiveData.validityDate || '—')}<br />
        <strong>Quotation Ref:</strong> ${escapeHtml(effectiveData.references?.quotationNumber || '—')}<br />
        <strong>Order / PO Ref:</strong> ${escapeHtml(effectiveData.references?.purchaseOrderNumber || effectiveData.references?.orderNumber || '—')}
      </div>
      <div class="card">
        <div class="card-title">Trade &amp; Delivery Terms</div>
        <strong>Currency:</strong> ${escapeHtml(currency)}<br />
        <strong>Incoterm:</strong> ${escapeHtml(effectiveData.tradeTerms?.incoterm || '—')}<br />
        <strong>Payment Terms:</strong> ${escapeHtml(effectiveData.tradeTerms?.paymentTerms || '—')}<br />
        <strong>Delivery Terms:</strong> ${escapeHtml(effectiveData.tradeTerms?.deliveryTerms || '—')}<br />
        <strong>Origin / Destination:</strong> ${escapeHtml(effectiveData.logistics?.originCountry || '—')} &rarr; ${escapeHtml(effectiveData.logistics?.destinationCountry || '—')}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:32px">#</th>
          <th>Product Description &amp; Code</th>
          <th class="num" style="width:110px">Quantity</th>
          <th class="num" style="width:105px">Unit Price</th>
          <th class="num" style="width:115px">Line Total</th>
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
        <tr class="grand"><td>Grand Total</td><td class="num">${formatMoney(financialSnapshot?.grandTotal, currency)}</td></tr>
      </table>
    </div>

    ${effectiveData.notes ? `<div class="notes-box"><strong>Notes:</strong> ${escapeHtml(effectiveData.notes)}</div>` : ''}

    <div class="sig-grid">
      <div class="sig-box"><strong>Buyer Confirmation</strong><br />Name &amp; Date: _______________________</div>
      <div class="sig-box"><strong>For ${escapeHtml(effectiveData.exporter?.name)} (Authorized Signatory)</strong><br />Signature &amp; Date: _______________________</div>
    </div>`;

  return renderBaseA4Layout({
    documentTitle: 'Proforma Invoice',
    documentNumber,
    generationVersion,
    branding,
    bodyHtml
  });
}
