import { GENERATED_DOCUMENT_TYPES } from '../../../constants/documentGeneration.js';
import { ApiError } from '../../../utils/ApiError.js';
import { renderCertificateOfOriginDraftHtml } from './certificateOfOriginDraft.template.js';
import { renderCommercialInvoiceHtml } from './commercialInvoice.template.js';
import { renderPackingListHtml } from './packingList.template.js';
import { renderProformaInvoiceHtml } from './proformaInvoice.template.js';

const TEMPLATE_REGISTRY = Object.freeze({
  [GENERATED_DOCUMENT_TYPES.PROFORMA_INVOICE]: {
    templateKey: 'SYSTEM_PROFORMA_INVOICE',
    version: '1.0.0',
    renderHtml: renderProformaInvoiceHtml
  },
  [GENERATED_DOCUMENT_TYPES.COMMERCIAL_INVOICE]: {
    templateKey: 'SYSTEM_COMMERCIAL_INVOICE',
    version: '1.0.0',
    renderHtml: renderCommercialInvoiceHtml
  },
  [GENERATED_DOCUMENT_TYPES.PACKING_LIST]: {
    templateKey: 'SYSTEM_PACKING_LIST',
    version: '1.0.0',
    renderHtml: renderPackingListHtml
  },
  [GENERATED_DOCUMENT_TYPES.CERTIFICATE_OF_ORIGIN_DRAFT]: {
    templateKey: 'SYSTEM_CERTIFICATE_OF_ORIGIN_DRAFT',
    version: '1.0.0',
    renderHtml: renderCertificateOfOriginDraftHtml
  }
});

export function getTemplateRenderer(documentType) {
  const entry = TEMPLATE_REGISTRY[documentType];
  if (!entry) {
    throw ApiError.unprocessable(
      `No template registered for documentType "${documentType}"`,
      'TEMPLATE_NOT_FOUND'
    );
  }
  return entry;
}
