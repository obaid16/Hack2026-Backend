import { GENERATED_DOCUMENT_TYPES } from '../../../constants/documentGeneration.js';

/**
 * Performs deterministic pre-generation validation for export documents.
 * Returns structured errors, warnings, missingFields, conflictingValues, and requiredActions.
 */
export function validateBeforeGeneration({
  documentType,
  effectiveData,
  financialSnapshot = null,
  conflicts = [],
  unverifiedHsWarnings = [],
  validationRules = {}
}) {
  const errors = [];
  const warnings = [...unverifiedHsWarnings];
  const missingFields = [];
  const requiredActions = [];

  const requireField = (condition, fieldKey, fieldLabel, actionMsg) => {
    if (!condition) {
      missingFields.push({ fieldKey, fieldLabel, severity: 'ERROR' });
      errors.push({ fieldKey, fieldLabel, message: `${fieldLabel} is required` });
      requiredActions.push(actionMsg || `Provide ${fieldLabel}`);
    }
  };

  const warnIfMissing = (condition, fieldKey, fieldLabel, actionMsg) => {
    if (!condition) {
      missingFields.push({ fieldKey, fieldLabel, severity: 'WARNING' });
      warnings.push(`${fieldLabel} is missing; review before finalizing.`);
      requiredActions.push(actionMsg || `Consider providing ${fieldLabel}`);
    }
  };

  // Common Exporter & Line Items check
  requireField(
    Boolean(effectiveData.exporter?.name && effectiveData.exporter?.address),
    'exporter',
    'Exporter Name and Address',
    'Ensure Company name and address are configured'
  );

  requireField(
    Array.isArray(effectiveData.lineItems) && effectiveData.lineItems.length > 0,
    'lineItems',
    'Product Line Items',
    'Add at least one valid product line item'
  );

  // Validate line items
  (effectiveData.lineItems || []).forEach((item, idx) => {
    requireField(
      Boolean(item.productName && String(item.productName).trim()),
      `lineItems[${idx}].productName`,
      `Line Item ${idx + 1} Description`
    );
    requireField(
      typeof item.quantity === 'number' && item.quantity > 0,
      `lineItems[${idx}].quantity`,
      `Line Item ${idx + 1} Quantity`
    );
  });

  if (
    documentType === GENERATED_DOCUMENT_TYPES.PROFORMA_INVOICE ||
    documentType === GENERATED_DOCUMENT_TYPES.COMMERCIAL_INVOICE
  ) {
    requireField(
      Boolean(effectiveData.buyer?.name && effectiveData.buyer?.address),
      'buyer',
      'Buyer Name and Address'
    );
    requireField(Boolean(effectiveData.documentDate), 'documentDate', 'Invoice Date');
    requireField(
      Boolean(effectiveData.tradeTerms?.currency && effectiveData.tradeTerms.currency.length === 3),
      'tradeTerms.currency',
      'Currency (3-letter ISO code)'
    );

    (effectiveData.lineItems || []).forEach((item, idx) => {
      requireField(
        typeof item.unitPrice === 'number' && item.unitPrice >= 0,
        `lineItems[${idx}].unitPrice`,
        `Line Item ${idx + 1} Unit Price`
      );
    });

    if (validationRules.requireIncoterm) {
      requireField(
        Boolean(effectiveData.tradeTerms?.incoterm),
        'tradeTerms.incoterm',
        'Incoterm'
      );
    } else {
      warnIfMissing(Boolean(effectiveData.tradeTerms?.incoterm), 'tradeTerms.incoterm', 'Incoterm');
    }

    if (validationRules.requirePaymentTerms) {
      requireField(
        Boolean(effectiveData.tradeTerms?.paymentTerms),
        'tradeTerms.paymentTerms',
        'Payment Terms'
      );
    } else {
      warnIfMissing(
        Boolean(effectiveData.tradeTerms?.paymentTerms),
        'tradeTerms.paymentTerms',
        'Payment Terms'
      );
    }

    if (documentType === GENERATED_DOCUMENT_TYPES.PROFORMA_INVOICE) {
      warnIfMissing(Boolean(effectiveData.validityDate), 'validityDate', 'Validity Date');
      warnIfMissing(
        Boolean(effectiveData.tradeTerms?.deliveryTerms),
        'tradeTerms.deliveryTerms',
        'Delivery Terms'
      );
    } else {
      warnIfMissing(
        Boolean(effectiveData.logistics?.originCountry),
        'logistics.originCountry',
        'Country of Origin'
      );
      warnIfMissing(
        Boolean(effectiveData.logistics?.destinationCountry),
        'logistics.destinationCountry',
        'Destination Country'
      );
    }

    if (financialSnapshot && financialSnapshot.grandTotal < 0) {
      errors.push({
        fieldKey: 'financialSnapshot.grandTotal',
        fieldLabel: 'Grand Total',
        message: 'Grand total cannot be negative'
      });
    }
  } else if (documentType === GENERATED_DOCUMENT_TYPES.PACKING_LIST) {
    requireField(
      Boolean(
        (effectiveData.buyer?.name && effectiveData.buyer?.address) ||
          (effectiveData.consignee?.name && effectiveData.consignee?.address)
      ),
      'buyerOrConsignee',
      'Buyer or Consignee Name and Address'
    );

    const pkg = effectiveData.logistics?.packageDetails || {};
    const hasPackages = Boolean(
      (pkg.totalPackages && pkg.totalPackages > 0) ||
        (effectiveData.lineItems || []).some((li) => li.packageCount && li.packageCount > 0)
    );
    warnIfMissing(hasPackages, 'logistics.packageDetails.totalPackages', 'Package Count');

    const hasWeights = Boolean(
      (pkg.totalNetWeight && pkg.totalNetWeight > 0) ||
        (pkg.totalGrossWeight && pkg.totalGrossWeight > 0) ||
        (effectiveData.lineItems || []).some((li) => li.netWeight || li.grossWeight)
    );
    if (validationRules.requireWeights) {
      requireField(hasWeights, 'logistics.packageDetails.weights', 'Net / Gross Weight');
    } else {
      warnIfMissing(hasWeights, 'logistics.packageDetails.weights', 'Net / Gross Weight');
    }
  } else if (documentType === GENERATED_DOCUMENT_TYPES.CERTIFICATE_OF_ORIGIN_DRAFT) {
    requireField(
      Boolean(effectiveData.consignee?.name && effectiveData.consignee?.address),
      'consignee',
      'Consignee Name and Address'
    );
    requireField(
      Boolean(effectiveData.logistics?.originCountry),
      'logistics.originCountry',
      'Country of Origin'
    );
    requireField(
      Boolean(effectiveData.logistics?.destinationCountry),
      'logistics.destinationCountry',
      'Country of Destination'
    );
    warnIfMissing(
      Boolean(effectiveData.references?.invoiceReference || effectiveData.references?.orderNumber),
      'references.invoiceReference',
      'Invoice / Order Reference'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings: [...new Set(warnings)],
    missingFields,
    conflictingValues: conflicts,
    requiredActions: [...new Set(requiredActions)]
  };
}
