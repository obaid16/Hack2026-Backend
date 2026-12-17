export const DATA_QUALITY_STATUS = Object.freeze({
  VERIFIED_SOURCE: 'VERIFIED_SOURCE',
  UNVERIFIED_SOURCE: 'UNVERIFIED_SOURCE',
  STALE: 'STALE',
  EXPIRED: 'EXPIRED',
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
  DATA_NOT_AVAILABLE: 'DATA_NOT_AVAILABLE'
});

export const COMPLIANCE_CATEGORIES = Object.freeze([
  'EXPORT_DOCUMENTATION',
  'IMPORT_DOCUMENTATION',
  'PRODUCT_CERTIFICATION',
  'INSPECTION',
  'LICENSING',
  'COUNTRY_RESTRICTION',
  'PRODUCT_RESTRICTION',
  'LABELLING_AND_PACKAGING',
  'ORIGIN_DOCUMENTATION',
  'CUSTOMS_AND_DECLARATION'
]);

export const COMPLIANCE_STATUS = Object.freeze({
  APPLICABLE: 'APPLICABLE',
  POTENTIALLY_APPLICABLE: 'POTENTIALLY_APPLICABLE',
  NOT_APPLICABLE: 'NOT_APPLICABLE',
  REQUIRES_REVIEW: 'REQUIRES_REVIEW',
  SOURCE_UNAVAILABLE: 'SOURCE_UNAVAILABLE',
  OUTDATED_INFORMATION: 'OUTDATED_INFORMATION'
});

export const HS_CANDIDATE_REVIEW_STATUS = Object.freeze({
  PENDING_REVIEW: 'PENDING_REVIEW',
  SELECTED_APPROVED: 'SELECTED_APPROVED',
  REJECTED: 'REJECTED',
  INSUFFICIENT_DETAILS: 'INSUFFICIENT_DETAILS'
});

export const EXCHANGE_RATE_TYPES = Object.freeze({
  INDICATIVE: 'INDICATIVE',
  TRANSACTION_MANUAL: 'TRANSACTION_MANUAL'
});

export const INCOTERMS_EDITION = 'Incoterms 2020';

export const INCOTERM_COST_RULES = Object.freeze({
  EXW: {
    edition: INCOTERMS_EDITION,
    exporterPays: ['productCost', 'packagingCost', 'labellingCost'],
    importerPays: [
      'inlandTransportation',
      'warehouseHandling',
      'customsBrokerFees',
      'inspectionFees',
      'documentationFees',
      'portHandling',
      'freightCharges',
      'insuranceCharges',
      'importDuties',
      'importTaxes',
      'destinationHandling',
      'customsClearanceFees',
      'inlandDelivery'
    ]
  },
  FCA: {
    edition: INCOTERMS_EDITION,
    exporterPays: ['productCost', 'packagingCost', 'labellingCost', 'inlandTransportation', 'warehouseHandling', 'customsBrokerFees', 'documentationFees'],
    importerPays: ['inspectionFees', 'portHandling', 'freightCharges', 'insuranceCharges', 'importDuties', 'importTaxes', 'destinationHandling', 'customsClearanceFees', 'inlandDelivery']
  },
  FOB: {
    edition: INCOTERMS_EDITION,
    exporterPays: ['productCost', 'packagingCost', 'labellingCost', 'inlandTransportation', 'warehouseHandling', 'customsBrokerFees', 'inspectionFees', 'documentationFees', 'portHandling'],
    importerPays: ['freightCharges', 'insuranceCharges', 'importDuties', 'importTaxes', 'destinationHandling', 'customsClearanceFees', 'inlandDelivery']
  },
  CFR: {
    edition: INCOTERMS_EDITION,
    exporterPays: ['productCost', 'packagingCost', 'labellingCost', 'inlandTransportation', 'warehouseHandling', 'customsBrokerFees', 'inspectionFees', 'documentationFees', 'portHandling', 'freightCharges'],
    importerPays: ['insuranceCharges', 'importDuties', 'importTaxes', 'destinationHandling', 'customsClearanceFees', 'inlandDelivery']
  },
  CIF: {
    edition: INCOTERMS_EDITION,
    exporterPays: ['productCost', 'packagingCost', 'labellingCost', 'inlandTransportation', 'warehouseHandling', 'customsBrokerFees', 'inspectionFees', 'documentationFees', 'portHandling', 'freightCharges', 'insuranceCharges'],
    importerPays: ['importDuties', 'importTaxes', 'destinationHandling', 'customsClearanceFees', 'inlandDelivery']
  },
  DAP: {
    edition: INCOTERMS_EDITION,
    exporterPays: ['productCost', 'packagingCost', 'labellingCost', 'inlandTransportation', 'warehouseHandling', 'customsBrokerFees', 'inspectionFees', 'documentationFees', 'portHandling', 'freightCharges', 'insuranceCharges', 'destinationHandling'],
    importerPays: ['importDuties', 'importTaxes', 'customsClearanceFees', 'inlandDelivery']
  },
  DDP: {
    edition: INCOTERMS_EDITION,
    exporterPays: [
      'productCost',
      'packagingCost',
      'labellingCost',
      'inlandTransportation',
      'warehouseHandling',
      'customsBrokerFees',
      'inspectionFees',
      'documentationFees',
      'portHandling',
      'freightCharges',
      'insuranceCharges',
      'importDuties',
      'importTaxes',
      'destinationHandling',
      'customsClearanceFees',
      'inlandDelivery'
    ],
    importerPays: []
  }
});

export const RISK_CATEGORIES = Object.freeze([
  'DOCUMENTATION_RISK',
  'PRODUCT_CLASSIFICATION_RISK',
  'COMPLIANCE_INFORMATION_RISK',
  'COUNTRY_RESTRICTION_RISK',
  'SHIPMENT_RISK',
  'FINANCIAL_RISK',
  'BUYER_INFORMATION_RISK',
  'SUPPLIER_INFORMATION_RISK',
  'CURRENCY_RISK',
  'DATA_FRESHNESS_RISK'
]);

export const RISK_SEVERITIES = Object.freeze({
  CRITICAL: 'CRITICAL',
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  INFORMATIONAL: 'INFORMATIONAL'
});

export const RISK_FINDING_STATUS = Object.freeze({
  OPEN: 'OPEN',
  UNDER_REVIEW: 'UNDER_REVIEW',
  RESOLVED: 'RESOLVED',
  ACCEPTED_RISK: 'ACCEPTED_RISK',
  REOPENED: 'REOPENED'
});
