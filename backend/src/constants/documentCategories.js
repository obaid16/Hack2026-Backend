/**
 * Centralized, extensible document category configuration for ExportMate AI.
 */

export const DOCUMENT_CATEGORY_GROUPS = Object.freeze({
  COMMERCIAL: 'COMMERCIAL',
  SHIPPING: 'SHIPPING',
  REGULATORY_COMPLIANCE: 'REGULATORY_COMPLIANCE',
  PRODUCT: 'PRODUCT',
  BUSINESS: 'BUSINESS'
});

export const DOCUMENT_CATEGORIES = Object.freeze({
  // Commercial Documents
  PURCHASE_ORDER: 'PURCHASE_ORDER',
  PROFORMA_INVOICE: 'PROFORMA_INVOICE',
  COMMERCIAL_INVOICE: 'COMMERCIAL_INVOICE',
  PACKING_LIST: 'PACKING_LIST',
  SALES_CONTRACT: 'SALES_CONTRACT',
  PURCHASE_CONTRACT: 'PURCHASE_CONTRACT',
  QUOTATION: 'QUOTATION',

  // Shipping Documents
  BILL_OF_LADING: 'BILL_OF_LADING',
  AIR_WAYBILL: 'AIR_WAYBILL',
  SHIPPING_INSTRUCTION: 'SHIPPING_INSTRUCTION',
  FREIGHT_BOOKING: 'FREIGHT_BOOKING',
  DELIVERY_ORDER: 'DELIVERY_ORDER',
  TRANSPORT_DOCUMENT: 'TRANSPORT_DOCUMENT',

  // Regulatory and Compliance Documents
  CERTIFICATE_OF_ORIGIN: 'CERTIFICATE_OF_ORIGIN',
  EXPORT_LICENSE: 'EXPORT_LICENSE',
  IMPORT_LICENSE: 'IMPORT_LICENSE',
  INSURANCE_CERTIFICATE: 'INSURANCE_CERTIFICATE',
  INSPECTION_CERTIFICATE: 'INSPECTION_CERTIFICATE',
  PHYTOSANITARY_CERTIFICATE: 'PHYTOSANITARY_CERTIFICATE',
  FUMIGATION_CERTIFICATE: 'FUMIGATION_CERTIFICATE',
  CUSTOMS_DOCUMENT: 'CUSTOMS_DOCUMENT',

  // Product Documents
  PRODUCT_SPECIFICATION: 'PRODUCT_SPECIFICATION',
  PRODUCT_CATALOG: 'PRODUCT_CATALOG',
  TECHNICAL_DATASHEET: 'TECHNICAL_DATASHEET',
  PRODUCT_IMAGE: 'PRODUCT_IMAGE',
  TEST_REPORT: 'TEST_REPORT',

  // Business Documents
  BUYER_DOCUMENT: 'BUYER_DOCUMENT',
  SUPPLIER_DOCUMENT: 'SUPPLIER_DOCUMENT',
  COMPANY_DOCUMENT: 'COMPANY_DOCUMENT',
  OTHER: 'OTHER'
});

export const CATEGORY_METADATA = Object.freeze({
  PURCHASE_ORDER: { group: DOCUMENT_CATEGORY_GROUPS.COMMERCIAL, label: 'Purchase Order', officialDraftWarning: false },
  PROFORMA_INVOICE: { group: DOCUMENT_CATEGORY_GROUPS.COMMERCIAL, label: 'Proforma Invoice', officialDraftWarning: false },
  COMMERCIAL_INVOICE: { group: DOCUMENT_CATEGORY_GROUPS.COMMERCIAL, label: 'Commercial Invoice', officialDraftWarning: false },
  PACKING_LIST: { group: DOCUMENT_CATEGORY_GROUPS.COMMERCIAL, label: 'Packing List', officialDraftWarning: false },
  SALES_CONTRACT: { group: DOCUMENT_CATEGORY_GROUPS.COMMERCIAL, label: 'Sales Contract', officialDraftWarning: false },
  PURCHASE_CONTRACT: { group: DOCUMENT_CATEGORY_GROUPS.COMMERCIAL, label: 'Purchase Contract', officialDraftWarning: false },
  QUOTATION: { group: DOCUMENT_CATEGORY_GROUPS.COMMERCIAL, label: 'Quotation', officialDraftWarning: false },

  BILL_OF_LADING: { group: DOCUMENT_CATEGORY_GROUPS.SHIPPING, label: 'Bill of Lading', officialDraftWarning: false },
  AIR_WAYBILL: { group: DOCUMENT_CATEGORY_GROUPS.SHIPPING, label: 'Air Waybill', officialDraftWarning: false },
  SHIPPING_INSTRUCTION: { group: DOCUMENT_CATEGORY_GROUPS.SHIPPING, label: 'Shipping Instruction', officialDraftWarning: false },
  FREIGHT_BOOKING: { group: DOCUMENT_CATEGORY_GROUPS.SHIPPING, label: 'Freight Booking', officialDraftWarning: false },
  DELIVERY_ORDER: { group: DOCUMENT_CATEGORY_GROUPS.SHIPPING, label: 'Delivery Order', officialDraftWarning: false },
  TRANSPORT_DOCUMENT: { group: DOCUMENT_CATEGORY_GROUPS.SHIPPING, label: 'Transport Document', officialDraftWarning: false },

  CERTIFICATE_OF_ORIGIN: {
    group: DOCUMENT_CATEGORY_GROUPS.REGULATORY_COMPLIANCE,
    label: 'Certificate of Origin',
    officialDraftWarning: true
  },
  EXPORT_LICENSE: {
    group: DOCUMENT_CATEGORY_GROUPS.REGULATORY_COMPLIANCE,
    label: 'Export License',
    officialDraftWarning: true
  },
  IMPORT_LICENSE: {
    group: DOCUMENT_CATEGORY_GROUPS.REGULATORY_COMPLIANCE,
    label: 'Import License',
    officialDraftWarning: true
  },
  INSURANCE_CERTIFICATE: {
    group: DOCUMENT_CATEGORY_GROUPS.REGULATORY_COMPLIANCE,
    label: 'Insurance Certificate',
    officialDraftWarning: true
  },
  INSPECTION_CERTIFICATE: {
    group: DOCUMENT_CATEGORY_GROUPS.REGULATORY_COMPLIANCE,
    label: 'Inspection Certificate',
    officialDraftWarning: true
  },
  PHYTOSANITARY_CERTIFICATE: {
    group: DOCUMENT_CATEGORY_GROUPS.REGULATORY_COMPLIANCE,
    label: 'Phytosanitary Certificate',
    officialDraftWarning: true
  },
  FUMIGATION_CERTIFICATE: {
    group: DOCUMENT_CATEGORY_GROUPS.REGULATORY_COMPLIANCE,
    label: 'Fumigation Certificate',
    officialDraftWarning: true
  },
  CUSTOMS_DOCUMENT: {
    group: DOCUMENT_CATEGORY_GROUPS.REGULATORY_COMPLIANCE,
    label: 'Customs Document',
    officialDraftWarning: true
  },

  PRODUCT_SPECIFICATION: { group: DOCUMENT_CATEGORY_GROUPS.PRODUCT, label: 'Product Specification', officialDraftWarning: false },
  PRODUCT_CATALOG: { group: DOCUMENT_CATEGORY_GROUPS.PRODUCT, label: 'Product Catalog', officialDraftWarning: false },
  TECHNICAL_DATASHEET: { group: DOCUMENT_CATEGORY_GROUPS.PRODUCT, label: 'Technical Datasheet', officialDraftWarning: false },
  PRODUCT_IMAGE: { group: DOCUMENT_CATEGORY_GROUPS.PRODUCT, label: 'Product Image', officialDraftWarning: false },
  TEST_REPORT: { group: DOCUMENT_CATEGORY_GROUPS.PRODUCT, label: 'Test Report', officialDraftWarning: false },

  BUYER_DOCUMENT: { group: DOCUMENT_CATEGORY_GROUPS.BUSINESS, label: 'Buyer Document', officialDraftWarning: false },
  SUPPLIER_DOCUMENT: { group: DOCUMENT_CATEGORY_GROUPS.BUSINESS, label: 'Supplier Document', officialDraftWarning: false },
  COMPANY_DOCUMENT: { group: DOCUMENT_CATEGORY_GROUPS.BUSINESS, label: 'Company Document', officialDraftWarning: false },
  OTHER: { group: DOCUMENT_CATEGORY_GROUPS.BUSINESS, label: 'Other Document', officialDraftWarning: false }
});

export const DOCUMENT_ENTITY_TYPES = Object.freeze({
  BUYER: 'BUYER',
  SUPPLIER: 'SUPPLIER',
  PRODUCT: 'PRODUCT',
  ENQUIRY: 'ENQUIRY',
  QUOTATION: 'QUOTATION',
  ORDER: 'ORDER',
  SHIPMENT: 'SHIPMENT',
  COMPANY: 'COMPANY'
});

export function getCategoryMetadata(category) {
  return CATEGORY_METADATA[category] || CATEGORY_METADATA.OTHER;
}
