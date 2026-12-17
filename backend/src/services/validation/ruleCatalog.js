import {
  FINDING_CATEGORIES,
  TOLERANCE_TYPES,
  VALIDATION_COMPARISON_PAIRS,
  VALIDATION_PROFILES,
  VALIDATION_RULE_TYPES,
  VALIDATION_SEVERITIES
} from '../../constants/validations.js';

/**
 * Built-in declarative rules catalog covering all 7 document comparison pairs.
 * Companies can override tolerances/severity/enabled flags safely via ValidationRule documents.
 */
export const BUILTIN_VALIDATION_RULES = [
  // ── A. PURCHASE ORDER vs PROFORMA INVOICE (PO_VS_PI) ──────────────────────
  {
    ruleId: 'PO_PI_BUYER_MATCH',
    name: 'Buyer Identity Match (PO vs Proforma Invoice)',
    description: 'Verifies buyer name matches between Purchase Order and Proforma Invoice.',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_PI,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.IDENTITY,
    fieldMappings: { fieldA: 'buyer.name', fieldB: 'buyer.name', fieldLabel: 'Buyer Name' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_PI_SELLER_MATCH',
    name: 'Seller/Exporter Identity Match (PO vs Proforma Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_PI,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.IDENTITY,
    fieldMappings: { fieldA: 'seller.name', fieldB: 'seller.name', fieldLabel: 'Seller / Exporter Name' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_PI_CURRENCY_MATCH',
    name: 'Currency Match (PO vs Proforma Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_PI,
    comparisonType: VALIDATION_RULE_TYPES.CURRENCY_MATCH,
    category: FINDING_CATEGORIES.FINANCIAL,
    fieldMappings: { fieldA: 'tradeTerms.currency', fieldB: 'tradeTerms.currency', fieldLabel: 'Currency' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_PI_GRAND_TOTAL',
    name: 'Grand Total Match (PO vs Proforma Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_PI,
    comparisonType: VALIDATION_RULE_TYPES.CURRENCY_AWARE_AMOUNT_COMPARISON,
    category: FINDING_CATEGORIES.FINANCIAL,
    fieldMappings: {
      fieldA: 'financials.grandTotal',
      fieldB: 'financials.grandTotal',
      currencyFieldA: 'tradeTerms.currency',
      currencyFieldB: 'tradeTerms.currency',
      fieldLabel: 'Grand Total'
    },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_PI_INCOTERM_MATCH',
    name: 'Incoterm Match (PO vs Proforma Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_PI,
    comparisonType: VALIDATION_RULE_TYPES.ENUM_COMPATIBILITY,
    category: FINDING_CATEGORIES.TRADE_TERMS,
    fieldMappings: { fieldA: 'tradeTerms.incoterm', fieldB: 'tradeTerms.incoterm', fieldLabel: 'Incoterm' },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_PI_PAYMENT_TERMS',
    name: 'Payment Terms Match (PO vs Proforma Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_PI,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.TRADE_TERMS,
    fieldMappings: { fieldA: 'tradeTerms.paymentTerms', fieldB: 'tradeTerms.paymentTerms', fieldLabel: 'Payment Terms' },
    defaultSeverity: VALIDATION_SEVERITIES.MEDIUM,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_PI_DESTINATION_COUNTRY',
    name: 'Destination Country Match (PO vs Proforma Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_PI,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: {
      fieldA: 'logistics.destinationCountry',
      fieldB: 'logistics.destinationCountry',
      fieldLabel: 'Destination Country'
    },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_PI_DELIVERY_DATE',
    name: 'Delivery Date Consistency (PO vs Proforma Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_PI,
    comparisonType: VALIDATION_RULE_TYPES.DATE_COMPARISON,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: { fieldA: 'dates.deliveryDate', fieldB: 'dates.deliveryDate', fieldLabel: 'Delivery Date' },
    defaultSeverity: VALIDATION_SEVERITIES.MEDIUM,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_PI_LINE_ITEMS',
    name: 'Line Items Consistency (PO vs Proforma Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_PI,
    comparisonType: VALIDATION_RULE_TYPES.CROSS_FIELD_CONSISTENCY,
    category: FINDING_CATEGORIES.PRODUCT,
    fieldMappings: { fieldA: 'lineItems', fieldB: 'lineItems', fieldLabel: 'Line Items (Product, Qty, Unit, Price, Total)' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },

  // ── B. PURCHASE ORDER vs COMMERCIAL INVOICE (PO_VS_CI) ───────────────────
  {
    ruleId: 'PO_CI_BUYER_MATCH',
    name: 'Buyer Identity Match (PO vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.IDENTITY,
    fieldMappings: { fieldA: 'buyer.name', fieldB: 'buyer.name', fieldLabel: 'Buyer Name' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_CI_SELLER_MATCH',
    name: 'Seller/Exporter Identity Match (PO vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.IDENTITY,
    fieldMappings: { fieldA: 'seller.name', fieldB: 'seller.name', fieldLabel: 'Seller / Exporter Name' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_CI_PO_REFERENCE',
    name: 'Purchase Order Reference on Commercial Invoice',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.REFERENCE_MATCH,
    category: FINDING_CATEGORIES.REFERENCE,
    fieldMappings: {
      fieldA: 'references.purchaseOrderNumber',
      fieldB: 'references.purchaseOrderNumber',
      fieldLabel: 'Purchase Order Number'
    },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_CI_CURRENCY_MATCH',
    name: 'Currency Match (PO vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.CURRENCY_MATCH,
    category: FINDING_CATEGORIES.FINANCIAL,
    fieldMappings: { fieldA: 'tradeTerms.currency', fieldB: 'tradeTerms.currency', fieldLabel: 'Currency' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_CI_GRAND_TOTAL',
    name: 'Grand Total Match (PO vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.CURRENCY_AWARE_AMOUNT_COMPARISON,
    category: FINDING_CATEGORIES.FINANCIAL,
    fieldMappings: {
      fieldA: 'financials.grandTotal',
      fieldB: 'financials.grandTotal',
      currencyFieldA: 'tradeTerms.currency',
      currencyFieldB: 'tradeTerms.currency',
      fieldLabel: 'Invoice Grand Total'
    },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_CI_INCOTERM_MATCH',
    name: 'Incoterm Match (PO vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.ENUM_COMPATIBILITY,
    category: FINDING_CATEGORIES.TRADE_TERMS,
    fieldMappings: { fieldA: 'tradeTerms.incoterm', fieldB: 'tradeTerms.incoterm', fieldLabel: 'Incoterm' },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_CI_DESTINATION_COUNTRY',
    name: 'Destination Country Match (PO vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: {
      fieldA: 'logistics.destinationCountry',
      fieldB: 'logistics.destinationCountry',
      fieldLabel: 'Destination Country'
    },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_CI_ORIGIN_COUNTRY',
    name: 'Origin Country Match (PO vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: { fieldA: 'logistics.originCountry', fieldB: 'logistics.originCountry', fieldLabel: 'Country of Origin' },
    defaultSeverity: VALIDATION_SEVERITIES.MEDIUM,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PO_CI_LINE_ITEMS',
    name: 'Line Items Consistency (PO vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.CROSS_FIELD_CONSISTENCY,
    category: FINDING_CATEGORIES.PRODUCT,
    fieldMappings: { fieldA: 'lineItems', fieldB: 'lineItems', fieldLabel: 'Line Items (Product, Qty, Unit, Price, Total)' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },

  // ── C. PROFORMA INVOICE vs COMMERCIAL INVOICE (PI_VS_CI) ──────────────────
  {
    ruleId: 'PI_CI_BUYER_MATCH',
    name: 'Buyer Identity Match (Proforma vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PI_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.IDENTITY,
    fieldMappings: { fieldA: 'buyer.name', fieldB: 'buyer.name', fieldLabel: 'Buyer Name' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PI_CI_CURRENCY_MATCH',
    name: 'Currency Match (Proforma vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PI_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.CURRENCY_MATCH,
    category: FINDING_CATEGORIES.FINANCIAL,
    fieldMappings: { fieldA: 'tradeTerms.currency', fieldB: 'tradeTerms.currency', fieldLabel: 'Currency' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PI_CI_DISCOUNT_MATCH',
    name: 'Discount Consistency (Proforma vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PI_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.CURRENCY_AWARE_AMOUNT_COMPARISON,
    category: FINDING_CATEGORIES.FINANCIAL,
    fieldMappings: {
      fieldA: 'financials.discountAmount',
      fieldB: 'financials.discountAmount',
      currencyFieldA: 'tradeTerms.currency',
      currencyFieldB: 'tradeTerms.currency',
      fieldLabel: 'Discount Amount'
    },
    defaultSeverity: VALIDATION_SEVERITIES.MEDIUM,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PI_CI_CHARGES_MATCH',
    name: 'Additional Charges Consistency (Proforma vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PI_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.CURRENCY_AWARE_AMOUNT_COMPARISON,
    category: FINDING_CATEGORIES.FINANCIAL,
    fieldMappings: {
      fieldA: 'financials.additionalChargesTotal',
      fieldB: 'financials.additionalChargesTotal',
      currencyFieldA: 'tradeTerms.currency',
      currencyFieldB: 'tradeTerms.currency',
      fieldLabel: 'Additional Charges Total'
    },
    defaultSeverity: VALIDATION_SEVERITIES.MEDIUM,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PI_CI_GRAND_TOTAL',
    name: 'Grand Total Match (Proforma vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PI_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.CURRENCY_AWARE_AMOUNT_COMPARISON,
    category: FINDING_CATEGORIES.FINANCIAL,
    fieldMappings: {
      fieldA: 'financials.grandTotal',
      fieldB: 'financials.grandTotal',
      currencyFieldA: 'tradeTerms.currency',
      currencyFieldB: 'tradeTerms.currency',
      fieldLabel: 'Grand Total'
    },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PI_CI_INCOTERM_MATCH',
    name: 'Incoterm Match (Proforma vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PI_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.ENUM_COMPATIBILITY,
    category: FINDING_CATEGORIES.TRADE_TERMS,
    fieldMappings: { fieldA: 'tradeTerms.incoterm', fieldB: 'tradeTerms.incoterm', fieldLabel: 'Incoterm' },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PI_CI_LINE_ITEMS',
    name: 'Line Items Consistency (Proforma vs Commercial Invoice)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PI_VS_CI,
    comparisonType: VALIDATION_RULE_TYPES.CROSS_FIELD_CONSISTENCY,
    category: FINDING_CATEGORIES.PRODUCT,
    fieldMappings: { fieldA: 'lineItems', fieldB: 'lineItems', fieldLabel: 'Line Items' },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },

  // ── D. COMMERCIAL INVOICE vs PACKING LIST (CI_VS_PL) ─────────────────────
  {
    ruleId: 'CI_PL_BUYER_MATCH',
    name: 'Buyer Identity Match (Commercial Invoice vs Packing List)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_PL,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.IDENTITY,
    fieldMappings: { fieldA: 'buyer.name', fieldB: 'buyer.name', fieldLabel: 'Buyer Name' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'CI_PL_INVOICE_REF',
    name: 'Invoice Reference on Packing List',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_PL,
    comparisonType: VALIDATION_RULE_TYPES.REFERENCE_MATCH,
    category: FINDING_CATEGORIES.REFERENCE,
    fieldMappings: {
      fieldA: 'references.invoiceNumber',
      fieldB: 'references.invoiceReference',
      fieldLabel: 'Invoice Number Reference'
    },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'CI_PL_LINE_ITEMS_QTY',
    name: 'Product & Quantity Consistency (Commercial Invoice vs Packing List)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_PL,
    comparisonType: VALIDATION_RULE_TYPES.CROSS_FIELD_CONSISTENCY,
    category: FINDING_CATEGORIES.QUANTITY,
    fieldMappings: { fieldA: 'lineItems', fieldB: 'lineItems', fieldLabel: 'Product Quantities & Units' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'CI_PL_PACKAGES',
    name: 'Total Package Count Match (CI vs Packing List)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_PL,
    comparisonType: VALIDATION_RULE_TYPES.NUMERIC_EQUALITY,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: {
      fieldA: 'logistics.packageDetails.totalPackages',
      fieldB: 'logistics.packageDetails.totalPackages',
      fieldLabel: 'Total Packages'
    },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'CI_PL_GROSS_WEIGHT',
    name: 'Gross Weight Consistency (CI vs Packing List)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_PL,
    comparisonType: VALIDATION_RULE_TYPES.NUMERIC_TOLERANCE,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: {
      fieldA: 'logistics.packageDetails.totalGrossWeight',
      fieldB: 'logistics.packageDetails.totalGrossWeight',
      unitFieldA: 'logistics.packageDetails.weightUnit',
      unitFieldB: 'logistics.packageDetails.weightUnit',
      fieldLabel: 'Total Gross Weight'
    },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },

  // ── E. COMMERCIAL INVOICE vs CERTIFICATE OF ORIGIN DRAFT (CI_VS_COO) ──────
  {
    ruleId: 'CI_COO_EXPORTER_MATCH',
    name: 'Exporter Identity Match (Commercial Invoice vs COO Draft)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_COO,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.IDENTITY,
    fieldMappings: { fieldA: 'seller.name', fieldB: 'seller.name', fieldLabel: 'Exporter Name' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'CI_COO_CONSIGNEE_MATCH',
    name: 'Buyer/Consignee Match (Commercial Invoice vs COO Draft)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_COO,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.IDENTITY,
    fieldMappings: { fieldA: 'consignee.name', fieldB: 'consignee.name', fieldLabel: 'Consignee Name' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'CI_COO_ORIGIN_COUNTRY',
    name: 'Country of Origin Consistency (CI vs COO Draft)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_COO,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.COMPLIANCE_COMPLETENESS,
    fieldMappings: { fieldA: 'logistics.originCountry', fieldB: 'logistics.originCountry', fieldLabel: 'Country of Origin' },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'CI_COO_DEST_COUNTRY',
    name: 'Destination Country Consistency (CI vs COO Draft)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_COO,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: {
      fieldA: 'logistics.destinationCountry',
      fieldB: 'logistics.destinationCountry',
      fieldLabel: 'Destination Country'
    },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'CI_COO_INVOICE_REF',
    name: 'Invoice Reference on COO Draft',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_COO,
    comparisonType: VALIDATION_RULE_TYPES.REFERENCE_MATCH,
    category: FINDING_CATEGORIES.REFERENCE,
    fieldMappings: {
      fieldA: 'references.invoiceNumber',
      fieldB: 'references.invoiceReference',
      fieldLabel: 'Invoice Reference'
    },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'CI_COO_LINE_ITEMS',
    name: 'Products, HS Codes & Quantities (CI vs COO Draft)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_COO,
    comparisonType: VALIDATION_RULE_TYPES.CROSS_FIELD_CONSISTENCY,
    category: FINDING_CATEGORIES.PRODUCT,
    fieldMappings: { fieldA: 'lineItems', fieldB: 'lineItems', fieldLabel: 'COO Products, HS Code & Quantities' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },

  // ── F. ORDER vs SHIPMENT (ORDER_VS_SHIPMENT) ─────────────────────────────
  {
    ruleId: 'ORD_SHP_BUYER_MATCH',
    name: 'Buyer Consistency (Order vs Shipment)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.ORDER_VS_SHIPMENT,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.IDENTITY,
    fieldMappings: { fieldA: 'buyer.name', fieldB: 'buyer.name', fieldLabel: 'Buyer Name' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'ORD_SHP_INCOTERM_MATCH',
    name: 'Incoterm Consistency (Order vs Shipment)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.ORDER_VS_SHIPMENT,
    comparisonType: VALIDATION_RULE_TYPES.ENUM_COMPATIBILITY,
    category: FINDING_CATEGORIES.TRADE_TERMS,
    fieldMappings: { fieldA: 'tradeTerms.incoterm', fieldB: 'tradeTerms.incoterm', fieldLabel: 'Incoterm' },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'ORD_SHP_LINE_ITEMS',
    name: 'Allocated Product Quantities (Order vs Shipment)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.ORDER_VS_SHIPMENT,
    comparisonType: VALIDATION_RULE_TYPES.CROSS_FIELD_CONSISTENCY,
    category: FINDING_CATEGORIES.QUANTITY,
    fieldMappings: { fieldA: 'lineItems', fieldB: 'lineItems', fieldLabel: 'Ordered vs Shipped Product Quantities' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },

  // ── G. PACKING LIST vs SHIPMENT (PL_VS_SHIPMENT) ─────────────────────────
  {
    ruleId: 'PL_SHP_PACKAGES',
    name: 'Total Package Count Match (Packing List vs Shipment)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PL_VS_SHIPMENT,
    comparisonType: VALIDATION_RULE_TYPES.NUMERIC_EQUALITY,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: {
      fieldA: 'logistics.packageDetails.totalPackages',
      fieldB: 'logistics.packageDetails.totalPackages',
      fieldLabel: 'Total Package Count'
    },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PL_SHP_GROSS_WEIGHT',
    name: 'Gross Weight Consistency (Packing List vs Shipment)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PL_VS_SHIPMENT,
    comparisonType: VALIDATION_RULE_TYPES.NUMERIC_TOLERANCE,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: {
      fieldA: 'logistics.packageDetails.totalGrossWeight',
      fieldB: 'logistics.packageDetails.totalGrossWeight',
      unitFieldA: 'logistics.packageDetails.weightUnit',
      unitFieldB: 'logistics.packageDetails.weightUnit',
      fieldLabel: 'Gross Weight'
    },
    defaultSeverity: VALIDATION_SEVERITIES.HIGH,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PL_SHP_NET_WEIGHT',
    name: 'Net Weight Consistency (Packing List vs Shipment)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PL_VS_SHIPMENT,
    comparisonType: VALIDATION_RULE_TYPES.NUMERIC_TOLERANCE,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: {
      fieldA: 'logistics.packageDetails.totalNetWeight',
      fieldB: 'logistics.packageDetails.totalNetWeight',
      unitFieldA: 'logistics.packageDetails.weightUnit',
      unitFieldB: 'logistics.packageDetails.weightUnit',
      fieldLabel: 'Net Weight'
    },
    defaultSeverity: VALIDATION_SEVERITIES.MEDIUM,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PL_SHP_LINE_ITEMS',
    name: 'Product Quantities Match (Packing List vs Shipment)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PL_VS_SHIPMENT,
    comparisonType: VALIDATION_RULE_TYPES.CROSS_FIELD_CONSISTENCY,
    category: FINDING_CATEGORIES.QUANTITY,
    fieldMappings: { fieldA: 'lineItems', fieldB: 'lineItems', fieldLabel: 'Line Item Quantities' },
    defaultSeverity: VALIDATION_SEVERITIES.CRITICAL,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: true,
    ruleVersion: '1.0.0'
  },
  {
    ruleId: 'PL_SHP_SHIPPING_MARKS',
    name: 'Shipping Marks Consistency (Packing List vs Shipment)',
    comparisonPair: VALIDATION_COMPARISON_PAIRS.PL_VS_SHIPMENT,
    comparisonType: VALIDATION_RULE_TYPES.NORMALIZED_TEXT_MATCH,
    category: FINDING_CATEGORIES.LOGISTICS,
    fieldMappings: {
      fieldA: 'logistics.packageDetails.marksAndNumbers',
      fieldB: 'logistics.packageDetails.marksAndNumbers',
      fieldLabel: 'Shipping Marks & Numbers'
    },
    defaultSeverity: VALIDATION_SEVERITIES.LOW,
    toleranceConfig: { type: TOLERANCE_TYPES.NONE, value: 0 },
    blocking: false,
    ruleVersion: '1.0.0'
  }
];

export const VALIDATION_PROFILE_DEFINITIONS = Object.freeze({
  [VALIDATION_PROFILES.PURCHASE_ORDER_REVIEW]: {
    profile: VALIDATION_PROFILES.PURCHASE_ORDER_REVIEW,
    label: 'Purchase Order Review',
    description: 'Validates Purchase Order against Proforma Invoice and Order master records.',
    comparisonPairs: [VALIDATION_COMPARISON_PAIRS.PO_VS_PI],
    requiredSources: ['PURCHASE_ORDER'],
    blockingSeverities: [VALIDATION_SEVERITIES.CRITICAL]
  },
  [VALIDATION_PROFILES.PROFORMA_INVOICE_REVIEW]: {
    profile: VALIDATION_PROFILES.PROFORMA_INVOICE_REVIEW,
    label: 'Proforma Invoice Review',
    description: 'Validates Proforma Invoice against Purchase Order and Quotation terms.',
    comparisonPairs: [VALIDATION_COMPARISON_PAIRS.PO_VS_PI],
    requiredSources: ['PROFORMA_INVOICE'],
    blockingSeverities: [VALIDATION_SEVERITIES.CRITICAL]
  },
  [VALIDATION_PROFILES.COMMERCIAL_INVOICE_REVIEW]: {
    profile: VALIDATION_PROFILES.COMMERCIAL_INVOICE_REVIEW,
    label: 'Commercial Invoice Review',
    description: 'Validates Commercial Invoice against Purchase Order, Proforma Invoice, and Packing List.',
    comparisonPairs: [
      VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
      VALIDATION_COMPARISON_PAIRS.PI_VS_CI,
      VALIDATION_COMPARISON_PAIRS.CI_VS_PL
    ],
    requiredSources: ['COMMERCIAL_INVOICE'],
    blockingSeverities: [VALIDATION_SEVERITIES.CRITICAL]
  },
  [VALIDATION_PROFILES.PACKING_LIST_REVIEW]: {
    profile: VALIDATION_PROFILES.PACKING_LIST_REVIEW,
    label: 'Packing List Review',
    description: 'Validates Packing List quantities, weights, and packages against Commercial Invoice and Shipment.',
    comparisonPairs: [
      VALIDATION_COMPARISON_PAIRS.CI_VS_PL,
      VALIDATION_COMPARISON_PAIRS.PL_VS_SHIPMENT
    ],
    requiredSources: ['PACKING_LIST'],
    blockingSeverities: [VALIDATION_SEVERITIES.CRITICAL]
  },
  [VALIDATION_PROFILES.CERTIFICATE_OF_ORIGIN_DRAFT_REVIEW]: {
    profile: VALIDATION_PROFILES.CERTIFICATE_OF_ORIGIN_DRAFT_REVIEW,
    label: 'Certificate of Origin Draft Review',
    description: 'Validates Certificate of Origin Draft against Commercial Invoice.',
    comparisonPairs: [VALIDATION_COMPARISON_PAIRS.CI_VS_COO],
    requiredSources: ['CERTIFICATE_OF_ORIGIN_DRAFT'],
    blockingSeverities: [VALIDATION_SEVERITIES.CRITICAL]
  },
  [VALIDATION_PROFILES.PRE_SHIPMENT_REVIEW]: {
    profile: VALIDATION_PROFILES.PRE_SHIPMENT_REVIEW,
    label: 'Pre-Shipment Review',
    description: 'Validates Order vs Shipment allocations along with PO, Commercial Invoice, and Packing List.',
    comparisonPairs: [
      VALIDATION_COMPARISON_PAIRS.ORDER_VS_SHIPMENT,
      VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
      VALIDATION_COMPARISON_PAIRS.CI_VS_PL,
      VALIDATION_COMPARISON_PAIRS.PL_VS_SHIPMENT
    ],
    requiredSources: ['ORDER', 'SHIPMENT'],
    blockingSeverities: [VALIDATION_SEVERITIES.CRITICAL, VALIDATION_SEVERITIES.HIGH]
  },
  [VALIDATION_PROFILES.FINAL_EXPORT_DOCUMENT_REVIEW]: {
    profile: VALIDATION_PROFILES.FINAL_EXPORT_DOCUMENT_REVIEW,
    label: 'Final Export Document Review',
    description: 'Comprehensive pre-dispatch check across PO, Proforma, Commercial Invoice, Packing List, COO Draft, Order, and Shipment.',
    comparisonPairs: Object.values(VALIDATION_COMPARISON_PAIRS),
    requiredSources: ['COMMERCIAL_INVOICE', 'PACKING_LIST'],
    blockingSeverities: [VALIDATION_SEVERITIES.CRITICAL, VALIDATION_SEVERITIES.HIGH]
  }
});
