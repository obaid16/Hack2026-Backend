import Decimal from 'decimal.js';
import {
  FINDING_CATEGORIES,
  FINDING_STATUS,
  TOLERANCE_TYPES,
  VALIDATION_COMPARISON_PAIRS,
  VALIDATION_OVERALL_RESULT,
  VALIDATION_RULE_TYPES,
  VALIDATION_RUN_STATUS,
  VALIDATION_SEVERITIES
} from '../../constants/validations.js';
import {
  convertWeightToKg,
  getCurrencyPrecision,
  getNestedValue,
  isEmptyValue,
  isWeightUnit,
  normalizeCurrency,
  normalizeDateStrict,
  normalizeReference,
  normalizeText,
  normalizeUnit
} from './normalizers.js';
import { BUILTIN_VALIDATION_RULES, VALIDATION_PROFILE_DEFINITIONS } from './ruleCatalog.js';

const PAIR_ROLES = Object.freeze({
  [VALIDATION_COMPARISON_PAIRS.PO_VS_PI]: ['PURCHASE_ORDER', 'PROFORMA_INVOICE'],
  [VALIDATION_COMPARISON_PAIRS.PO_VS_CI]: ['PURCHASE_ORDER', 'COMMERCIAL_INVOICE'],
  [VALIDATION_COMPARISON_PAIRS.PI_VS_CI]: ['PROFORMA_INVOICE', 'COMMERCIAL_INVOICE'],
  [VALIDATION_COMPARISON_PAIRS.CI_VS_PL]: ['COMMERCIAL_INVOICE', 'PACKING_LIST'],
  [VALIDATION_COMPARISON_PAIRS.CI_VS_COO]: ['COMMERCIAL_INVOICE', 'CERTIFICATE_OF_ORIGIN_DRAFT'],
  [VALIDATION_COMPARISON_PAIRS.ORDER_VS_SHIPMENT]: ['ORDER', 'SHIPMENT'],
  [VALIDATION_COMPARISON_PAIRS.PL_VS_SHIPMENT]: ['PACKING_LIST', 'SHIPMENT']
});

function buildSourceRef(sourceObj, fieldPath) {
  if (!sourceObj) return {};
  const ev = sourceObj.fieldEvidence?.[fieldPath] || {};
  return {
    sourceType: sourceObj.meta.sourceType,
    label: sourceObj.meta.label,
    entityType: sourceObj.meta.entityType,
    entityId: sourceObj.meta.entityId,
    documentId: sourceObj.meta.documentId,
    documentVersionId: sourceObj.meta.documentVersionId,
    documentNumber: sourceObj.meta.documentNumber,
    approvalStatus: sourceObj.meta.approvalStatus,
    page: ev.page ?? null,
    evidenceText: ev.evidenceText || ''
  };
}

function compareDecimalWithTolerance(numA, numB, toleranceConfig = {}, currency = '') {
  const decA = new Decimal(numA);
  const decB = new Decimal(numB);
  const absDiff = decA.minus(decB).abs();

  const tolType = toleranceConfig?.type || TOLERANCE_TYPES.NONE;
  const tolVal = new Decimal(toleranceConfig?.value || 0);
  const precision =
    toleranceConfig?.roundingDecimals !== undefined
      ? toleranceConfig.roundingDecimals
      : currency
        ? getCurrencyPrecision(currency)
        : 4;

  let allowedLimit = new Decimal(0);
  if (tolType === TOLERANCE_TYPES.ABSOLUTE) {
    allowedLimit = tolVal;
  } else if (tolType === TOLERANCE_TYPES.PERCENTAGE) {
    const base = decA.abs().gt(0) ? decA.abs() : decB.abs();
    allowedLimit = base.mul(tolVal).div(100);
  }

  const withinTolerance = absDiff.lte(allowedLimit);
  const pctDiff = decA.abs().gt(0)
    ? absDiff.div(decA.abs()).mul(100).toDecimalPlaces(2).toNumber()
    : decB.abs().gt(0)
      ? 100
      : 0;

  return {
    withinTolerance,
    numericDiff: Number(absDiff.toDecimalPlaces(precision).toString()),
    percentageDiff: pctDiff,
    toleranceApplied: {
      type: tolType,
      value: tolVal.toNumber(),
      currency: toleranceConfig?.currency || currency || '',
      unit: toleranceConfig?.unit || '',
      withinTolerance
    }
  };
}

function matchLineItem(itemA, candidatesB, alreadyMatchedIndices) {
  // 1. Exact productId match
  if (itemA.productId) {
    const idx = candidatesB.findIndex(
      (b, i) => !alreadyMatchedIndices.has(i) && b.productId && String(b.productId) === String(itemA.productId)
    );
    if (idx !== -1) return { index: idx, matchMethod: 'PRODUCT_ID', uncertain: false };
  }

  // 2. Exact normalized SKU match
  const skuA = normalizeReference(itemA.sku);
  if (skuA) {
    const idx = candidatesB.findIndex(
      (b, i) => !alreadyMatchedIndices.has(i) && normalizeReference(b.sku) === skuA
    );
    if (idx !== -1) return { index: idx, matchMethod: 'SKU', uncertain: false };
  }

  // 3. Exact normalized product name match
  const nameA = normalizeText(itemA.productName);
  if (nameA) {
    const idx = candidatesB.findIndex(
      (b, i) => !alreadyMatchedIndices.has(i) && normalizeText(b.productName) === nameA
    );
    if (idx !== -1) return { index: idx, matchMethod: 'EXACT_NAME', uncertain: false };
  }

  // 4. Uncertain partial token overlap -> flag HUMAN_REVIEW_REQUIRED instead of silently pairing
  if (nameA) {
    const tokensA = new Set(nameA.split(' ').filter((t) => t.length > 2));
    for (let i = 0; i < candidatesB.length; i++) {
      if (alreadyMatchedIndices.has(i)) continue;
      const nameB = normalizeText(candidatesB[i].productName);
      if (!nameB) continue;
      const tokensB = new Set(nameB.split(' ').filter((t) => t.length > 2));
      const overlap = [...tokensA].filter((t) => tokensB.has(t));
      if (overlap.length > 0 && overlap.length >= Math.min(tokensA.size, tokensB.size) / 2) {
        return { index: i, matchMethod: 'TOKEN_OVERLAP_UNCERTAIN', uncertain: true };
      }
    }
  }

  return { index: -1, matchMethod: 'UNMATCHED', uncertain: false };
}

function evaluateScalarRule(rule, sourceA, sourceB, blockingSeverities) {
  const { fieldA, fieldB, fieldLabel, unitFieldA, unitFieldB, currencyFieldA, currencyFieldB } =
    rule.fieldMappings;
  const targetBPath = fieldB || fieldA;

  const valA = getNestedValue(sourceA.data, fieldA);
  const valB = getNestedValue(sourceB.data, targetBPath);
  const emptyA = isEmptyValue(valA);
  const emptyB = isEmptyValue(valB);

  const isBlocking = (sev) => Boolean(rule.blocking || blockingSeverities.includes(sev));
  const refA = buildSourceRef(sourceA, fieldA);
  const refB = buildSourceRef(sourceB, targetBPath);

  if (rule.comparisonType === VALIDATION_RULE_TYPES.REQUIRED_FIELD) {
    if (emptyA) {
      const sev = rule.defaultSeverity;
      return {
        passed: false,
        finding: {
          ruleId: rule.ruleId,
          ruleVersion: rule.ruleVersion,
          comparisonType: rule.comparisonType,
          comparisonPair: rule.comparisonPair,
          category: rule.category,
          fieldPath: fieldA,
          fieldLabel,
          sourceA: refA,
          sourceB: refB,
          valueA: valA ?? null,
          valueB: valB ?? null,
          normalizedValueA: null,
          normalizedValueB: null,
          severity: sev,
          blocking: isBlocking(sev),
          status: FINDING_STATUS.OPEN,
          explanation: `Required field "${fieldLabel}" is missing from ${sourceA.meta.label}.`,
          recommendedAction: `Provide ${fieldLabel} on ${sourceA.meta.label}.`
        }
      };
    }
    return { passed: true };
  }

  // If optional field is missing on both or missing on one optional metadata field (e.g. origin on PO)
  if (emptyA && emptyB) {
    return { passed: true, skippedOptional: true };
  }

  if (emptyA || emptyB) {
    // References and critical identifiers missing on one side must be flagged cleanly
    const isCriticalPresence = [
      VALIDATION_RULE_TYPES.REFERENCE_MATCH,
      VALIDATION_RULE_TYPES.CURRENCY_MATCH
    ].includes(rule.comparisonType);

    const sev = isCriticalPresence ? rule.defaultSeverity : VALIDATION_SEVERITIES.MEDIUM;
    return {
      passed: false,
      finding: {
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        comparisonType: rule.comparisonType,
        comparisonPair: rule.comparisonPair,
        category: rule.category,
        fieldPath: fieldA,
        fieldLabel,
        sourceA: refA,
        sourceB: refB,
        valueA: emptyA ? null : valA,
        valueB: emptyB ? null : valB,
        normalizedValueA: emptyA ? null : valA,
        normalizedValueB: emptyB ? null : valB,
        severity: sev,
        blocking: isBlocking(sev),
        status: FINDING_STATUS.OPEN,
        explanation: `"${fieldLabel}" is present on ${emptyA ? sourceB.meta.label : sourceA.meta.label} (${emptyA ? valB : valA}) but missing on ${emptyA ? sourceA.meta.label : sourceB.meta.label}.`,
        recommendedAction: `Verify and supply "${fieldLabel}" on ${emptyA ? sourceA.meta.label : sourceB.meta.label}.`
      }
    };
  }

  // Currency match
  if (rule.comparisonType === VALIDATION_RULE_TYPES.CURRENCY_MATCH) {
    const normA = normalizeCurrency(valA);
    const normB = normalizeCurrency(valB);
    if (normA !== normB) {
      const sev = rule.defaultSeverity;
      return {
        passed: false,
        finding: {
          ruleId: rule.ruleId,
          ruleVersion: rule.ruleVersion,
          comparisonType: rule.comparisonType,
          comparisonPair: rule.comparisonPair,
          category: rule.category,
          fieldPath: fieldA,
          fieldLabel,
          sourceA: refA,
          sourceB: refB,
          valueA: valA,
          valueB: valB,
          normalizedValueA: normA,
          normalizedValueB: normB,
          severity: sev,
          blocking: isBlocking(sev),
          status: FINDING_STATUS.OPEN,
          explanation: `Currency mismatch: ${sourceA.meta.label} specifies "${normA}" while ${sourceB.meta.label} specifies "${normB}".`,
          recommendedAction: 'Align document currencies before approving or finalizing financial documents.'
        }
      };
    }
    return { passed: true };
  }

  // Currency-aware numeric comparison
  if (rule.comparisonType === VALIDATION_RULE_TYPES.CURRENCY_AWARE_AMOUNT_COMPARISON) {
    const curA = normalizeCurrency(getNestedValue(sourceA.data, currencyFieldA || 'tradeTerms.currency'));
    const curB = normalizeCurrency(getNestedValue(sourceB.data, currencyFieldB || 'tradeTerms.currency'));

    if (curA && curB && curA !== curB) {
      return {
        passed: false,
        finding: {
          ruleId: rule.ruleId,
          ruleVersion: rule.ruleVersion,
          comparisonType: rule.comparisonType,
          comparisonPair: rule.comparisonPair,
          category: rule.category,
          fieldPath: fieldA,
          fieldLabel,
          sourceA: refA,
          sourceB: refB,
          valueA: `${valA} ${curA}`,
          valueB: `${valB} ${curB}`,
          normalizedValueA: valA,
          normalizedValueB: valB,
          severity: VALIDATION_SEVERITIES.CRITICAL,
          blocking: true,
          status: FINDING_STATUS.OPEN,
          explanation: `Cannot compare ${fieldLabel} directly across incompatible currencies (${curA} vs ${curB}) without an approved FX basis.`,
          recommendedAction: 'Resolve the currency conflict first or supply an authorized FX conversion reference.'
        }
      };
    }

    const cmp = compareDecimalWithTolerance(valA, valB, rule.toleranceConfig, curA || curB);
    if (!cmp.withinTolerance) {
      const sev = rule.defaultSeverity;
      return {
        passed: false,
        finding: {
          ruleId: rule.ruleId,
          ruleVersion: rule.ruleVersion,
          comparisonType: rule.comparisonType,
          comparisonPair: rule.comparisonPair,
          category: rule.category,
          fieldPath: fieldA,
          fieldLabel,
          sourceA: refA,
          sourceB: refB,
          valueA: valA,
          valueB: valB,
          normalizedValueA: Number(valA),
          normalizedValueB: Number(valB),
          difference: { numericDiff: cmp.numericDiff, percentageDiff: cmp.percentageDiff, currency: curA || curB },
          toleranceApplied: cmp.toleranceApplied,
          severity: sev,
          blocking: isBlocking(sev),
          status: FINDING_STATUS.OPEN,
          explanation: `${fieldLabel} mismatch: ${sourceA.meta.label} = ${valA} ${curA}, ${sourceB.meta.label} = ${valB} ${curB} (difference: ${cmp.numericDiff}, tolerance: ${cmp.toleranceApplied.type} ${cmp.toleranceApplied.value}).`,
          recommendedAction: `Reconcile ${fieldLabel} discrepancy or record an accepted difference if commercially amended.`
        }
      };
    }
    return { passed: true };
  }

  // Date comparison (never guessing ambiguous dates)
  if (rule.comparisonType === VALIDATION_RULE_TYPES.DATE_COMPARISON) {
    const parsedA = normalizeDateStrict(valA);
    const parsedB = normalizeDateStrict(valB);

    if (parsedA.status === 'AMBIGUOUS' || parsedB.status === 'AMBIGUOUS' || parsedA.status === 'INVALID' || parsedB.status === 'INVALID') {
      return {
        passed: false,
        finding: {
          ruleId: rule.ruleId,
          ruleVersion: rule.ruleVersion,
          comparisonType: rule.comparisonType,
          comparisonPair: rule.comparisonPair,
          category: rule.category,
          fieldPath: fieldA,
          fieldLabel,
          sourceA: refA,
          sourceB: refB,
          valueA: valA,
          valueB: valB,
          normalizedValueA: parsedA.isoDate || parsedA.status,
          normalizedValueB: parsedB.isoDate || parsedB.status,
          severity: VALIDATION_SEVERITIES.REVIEW_REQUIRED,
          blocking: false,
          status: FINDING_STATUS.OPEN,
          explanation:
            parsedA.reason ||
            parsedB.reason ||
            `Date format cannot be unambiguously parsed (${valA} vs ${valB}); human confirmation required.`,
          recommendedAction: 'Confirm unambiguous YYYY-MM-DD calendar date on source records.'
        }
      };
    }

    if (parsedA.isoDate !== parsedB.isoDate) {
      const sev = rule.defaultSeverity;
      return {
        passed: false,
        finding: {
          ruleId: rule.ruleId,
          ruleVersion: rule.ruleVersion,
          comparisonType: rule.comparisonType,
          comparisonPair: rule.comparisonPair,
          category: rule.category,
          fieldPath: fieldA,
          fieldLabel,
          sourceA: refA,
          sourceB: refB,
          valueA: valA,
          valueB: valB,
          normalizedValueA: parsedA.isoDate,
          normalizedValueB: parsedB.isoDate,
          severity: sev,
          blocking: isBlocking(sev),
          status: FINDING_STATUS.OPEN,
          explanation: `${fieldLabel} differs: ${parsedA.isoDate} vs ${parsedB.isoDate}.`,
          recommendedAction: 'Confirm delivery schedule alignment or accept legitimate shipment date update.'
        }
      };
    }
    return { passed: true };
  }

  // Numeric equality / numeric tolerance (supports controlled weight conversion)
  if (
    rule.comparisonType === VALIDATION_RULE_TYPES.NUMERIC_EQUALITY ||
    rule.comparisonType === VALIDATION_RULE_TYPES.NUMERIC_TOLERANCE
  ) {
    const unitA = normalizeUnit(getNestedValue(sourceA.data, unitFieldA));
    const unitB = normalizeUnit(getNestedValue(sourceB.data, unitFieldB));

    let compValA = valA;
    let compValB = valB;
    let unitNote = unitA || unitB || '';

    if ((unitFieldA || unitFieldB) && (unitA || unitB)) {
      if (!unitA || !unitB) {
        return {
          passed: false,
          finding: {
            ruleId: rule.ruleId,
            ruleVersion: rule.ruleVersion,
            comparisonType: rule.comparisonType,
            comparisonPair: rule.comparisonPair,
            category: rule.category,
            fieldPath: fieldA,
            fieldLabel,
            sourceA: refA,
            sourceB: refB,
            valueA: `${valA} ${unitA || '(no unit)'}`,
            valueB: `${valB} ${unitB || '(no unit)'}`,
            severity: VALIDATION_SEVERITIES.REVIEW_REQUIRED,
            blocking: false,
            status: FINDING_STATUS.OPEN,
            explanation: `Cannot safely compare ${fieldLabel} because measurement unit is missing on one source (${unitA || 'missing'} vs ${unitB || 'missing'}).`,
            recommendedAction: 'Specify explicit compatible measurement units on both documents.'
          }
        };
      }

      if (unitA !== unitB) {
        if (isWeightUnit(unitA) && isWeightUnit(unitB)) {
          compValA = convertWeightToKg(valA, unitA).toNumber();
          compValB = convertWeightToKg(valB, unitB).toNumber();
          unitNote = 'KG (normalized)';
        } else {
          return {
            passed: false,
            finding: {
              ruleId: rule.ruleId,
              ruleVersion: rule.ruleVersion,
              comparisonType: rule.comparisonType,
              comparisonPair: rule.comparisonPair,
              category: rule.category,
              fieldPath: fieldA,
              fieldLabel,
              sourceA: refA,
              sourceB: refB,
              valueA: `${valA} ${unitA}`,
              valueB: `${valB} ${unitB}`,
              severity: VALIDATION_SEVERITIES.HIGH,
              blocking: true,
              status: FINDING_STATUS.OPEN,
              explanation: `Incompatible units for ${fieldLabel}: "${unitA}" cannot be compared to "${unitB}".`,
              recommendedAction: 'Align units of measurement across documents before approval.'
            }
          };
        }
      }
    }

    const effectiveTol =
      rule.comparisonType === VALIDATION_RULE_TYPES.NUMERIC_EQUALITY
        ? { type: TOLERANCE_TYPES.NONE, value: 0 }
        : rule.toleranceConfig;

    const cmp = compareDecimalWithTolerance(compValA, compValB, effectiveTol);
    if (!cmp.withinTolerance) {
      const sev = rule.defaultSeverity;
      return {
        passed: false,
        finding: {
          ruleId: rule.ruleId,
          ruleVersion: rule.ruleVersion,
          comparisonType: rule.comparisonType,
          comparisonPair: rule.comparisonPair,
          category: rule.category,
          fieldPath: fieldA,
          fieldLabel,
          sourceA: refA,
          sourceB: refB,
          valueA: unitA ? `${valA} ${unitA}` : valA,
          valueB: unitB ? `${valB} ${unitB}` : valB,
          normalizedValueA: compValA,
          normalizedValueB: compValB,
          difference: { numericDiff: cmp.numericDiff, percentageDiff: cmp.percentageDiff, unit: unitNote },
          toleranceApplied: { ...cmp.toleranceApplied, unit: unitNote },
          severity: sev,
          blocking: isBlocking(sev),
          status: FINDING_STATUS.OPEN,
          explanation: `${fieldLabel} mismatch: ${valA}${unitA ? ` ${unitA}` : ''} vs ${valB}${unitB ? ` ${unitB}` : ''} (diff ${cmp.numericDiff}${unitNote ? ` ${unitNote}` : ''}, tolerance ${cmp.toleranceApplied.type} ${cmp.toleranceApplied.value}).`,
          recommendedAction: `Reconcile ${fieldLabel} between ${sourceA.meta.label} and ${sourceB.meta.label}.`
        }
      };
    }

    return { passed: true };
  }

  // Reference / Enum / Text matching
  let normA = '';
  let normB = '';
  if (rule.comparisonType === VALIDATION_RULE_TYPES.REFERENCE_MATCH) {
    normA = normalizeReference(valA);
    normB = normalizeReference(valB);
  } else if (
    rule.comparisonType === VALIDATION_RULE_TYPES.ENUM_COMPATIBILITY ||
    rule.comparisonType === VALIDATION_RULE_TYPES.EXACT_MATCH
  ) {
    normA = String(valA).trim().toUpperCase();
    normB = String(valB).trim().toUpperCase();
  } else {
    normA = normalizeText(valA);
    normB = normalizeText(valB);
  }

  if (normA !== normB) {
    const sev = rule.defaultSeverity;
    return {
      passed: false,
      finding: {
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        comparisonType: rule.comparisonType,
        comparisonPair: rule.comparisonPair,
        category: rule.category,
        fieldPath: fieldA,
        fieldLabel,
        sourceA: refA,
        sourceB: refB,
        valueA: valA,
        valueB: valB,
        normalizedValueA: normA,
        normalizedValueB: normB,
        severity: sev,
        blocking: isBlocking(sev),
        status: FINDING_STATUS.OPEN,
        explanation: `${fieldLabel} mismatch: "${valA}" vs "${valB}".`,
        recommendedAction: `Confirm and align "${fieldLabel}" across ${sourceA.meta.label} and ${sourceB.meta.label}.`
      }
    };
  }

  return { passed: true };
}

function evaluateLineItemCrossChecks(rule, sourceA, sourceB, blockingSeverities) {
  const itemsA = sourceA.data.lineItems || [];
  const itemsB = sourceB.data.lineItems || [];
  const findings = [];
  let checksCount = 0;
  let passedCount = 0;

  const isBlocking = (sev) => Boolean(rule.blocking || blockingSeverities.includes(sev));
  const checkFinancialPrices = [
    VALIDATION_COMPARISON_PAIRS.PO_VS_PI,
    VALIDATION_COMPARISON_PAIRS.PO_VS_CI,
    VALIDATION_COMPARISON_PAIRS.PI_VS_CI
  ].includes(rule.comparisonPair);

  const curA = normalizeCurrency(sourceA.data.tradeTerms?.currency);
  const curB = normalizeCurrency(sourceB.data.tradeTerms?.currency);
  const currenciesCompatible = !curA || !curB || curA === curB;

  const matchedB = new Set();

  itemsA.forEach((itemA, idxA) => {
    const match = matchLineItem(itemA, itemsB, matchedB);
    checksCount += 1;

    if (match.index === -1) {
      findings.push({
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        comparisonType: rule.comparisonType,
        comparisonPair: rule.comparisonPair,
        category: FINDING_CATEGORIES.PRODUCT,
        fieldPath: `lineItems[${idxA}]`,
        fieldLabel: `Line Item "${itemA.productName}"`,
        sourceA: buildSourceRef(sourceA, `lineItems[${idxA}].productName`),
        sourceB: buildSourceRef(sourceB, 'lineItems'),
        valueA: `${itemA.productName} (Qty: ${itemA.quantity})`,
        valueB: null,
        severity: VALIDATION_SEVERITIES.CRITICAL,
        blocking: isBlocking(VALIDATION_SEVERITIES.CRITICAL),
        status: FINDING_STATUS.OPEN,
        explanation: `Product "${itemA.productName}" (SKU: ${itemA.sku || 'N/A'}) present on ${sourceA.meta.label} was not found on ${sourceB.meta.label}.`,
        recommendedAction: 'Confirm whether product was omitted, split, or renamed between documents.'
      });
      return;
    }

    matchedB.add(match.index);
    const itemB = itemsB[match.index];

    if (match.uncertain) {
      findings.push({
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        comparisonType: VALIDATION_RULE_TYPES.HUMAN_REVIEW_REQUIRED,
        comparisonPair: rule.comparisonPair,
        category: FINDING_CATEGORIES.PRODUCT,
        fieldPath: `lineItems[${idxA}].productName`,
        fieldLabel: `Product Identity "${itemA.productName}"`,
        sourceA: buildSourceRef(sourceA, `lineItems[${idxA}].productName`),
        sourceB: buildSourceRef(sourceB, `lineItems[${match.index}].productName`),
        valueA: itemA.productName,
        valueB: itemB.productName,
        severity: VALIDATION_SEVERITIES.REVIEW_REQUIRED,
        blocking: false,
        status: FINDING_STATUS.OPEN,
        explanation: `Product descriptions partially overlap ("${itemA.productName}" vs "${itemB.productName}") without matching SKU or Product ID; automatic equivalence is not assumed.`,
        recommendedAction: 'Verify SKU/Product identity equivalence manually.'
      });
    } else {
      passedCount += 1;
    }

    // Compare quantity
    checksCount += 1;
    const qtyCmp = compareDecimalWithTolerance(
      itemA.quantity || 0,
      itemB.quantity || 0,
      rule.toleranceConfig
    );
    if (!qtyCmp.withinTolerance) {
      findings.push({
        ruleId: `${rule.ruleId}_QTY`,
        ruleVersion: rule.ruleVersion,
        comparisonType: VALIDATION_RULE_TYPES.NUMERIC_TOLERANCE,
        comparisonPair: rule.comparisonPair,
        category: FINDING_CATEGORIES.QUANTITY,
        fieldPath: `lineItems[${idxA}].quantity`,
        fieldLabel: `Quantity for "${itemA.productName}"`,
        sourceA: buildSourceRef(sourceA, `lineItems[${idxA}].quantity`),
        sourceB: buildSourceRef(sourceB, `lineItems[${match.index}].quantity`),
        valueA: itemA.quantity,
        valueB: itemB.quantity,
        normalizedValueA: Number(itemA.quantity),
        normalizedValueB: Number(itemB.quantity),
        difference: { numericDiff: qtyCmp.numericDiff, percentageDiff: qtyCmp.percentageDiff },
        toleranceApplied: qtyCmp.toleranceApplied,
        severity: VALIDATION_SEVERITIES.CRITICAL,
        blocking: isBlocking(VALIDATION_SEVERITIES.CRITICAL),
        status: FINDING_STATUS.OPEN,
        explanation: `Quantity mismatch for "${itemA.productName}": ${sourceA.meta.label} = ${itemA.quantity}, ${sourceB.meta.label} = ${itemB.quantity} (diff: ${qtyCmp.numericDiff}).`,
        recommendedAction: 'Verify packed/invoiced quantity against confirmed order or record partial-shipment explanation.'
      });
    } else {
      passedCount += 1;
    }

    // Compare unit of measurement if provided on both
    const uomA = normalizeUnit(itemA.unitOfMeasurement);
    const uomB = normalizeUnit(itemB.unitOfMeasurement);
    if (uomA && uomB && uomA !== uomB) {
      checksCount += 1;
      findings.push({
        ruleId: `${rule.ruleId}_UOM`,
        ruleVersion: rule.ruleVersion,
        comparisonType: VALIDATION_RULE_TYPES.ENUM_COMPATIBILITY,
        comparisonPair: rule.comparisonPair,
        category: FINDING_CATEGORIES.QUANTITY,
        fieldPath: `lineItems[${idxA}].unitOfMeasurement`,
        fieldLabel: `Unit of Measurement for "${itemA.productName}"`,
        sourceA: buildSourceRef(sourceA, `lineItems[${idxA}].unitOfMeasurement`),
        sourceB: buildSourceRef(sourceB, `lineItems[${match.index}].unitOfMeasurement`),
        valueA: itemA.unitOfMeasurement,
        valueB: itemB.unitOfMeasurement,
        normalizedValueA: uomA,
        normalizedValueB: uomB,
        severity: VALIDATION_SEVERITIES.HIGH,
        blocking: isBlocking(VALIDATION_SEVERITIES.HIGH),
        status: FINDING_STATUS.OPEN,
        explanation: `Unit of measurement mismatch for "${itemA.productName}": "${itemA.unitOfMeasurement}" vs "${itemB.unitOfMeasurement}".`,
        recommendedAction: 'Align units of measurement before document finalization.'
      });
    }

    // Compare unit price & line total for commercial pairs when currency matches
    if (
      checkFinancialPrices &&
      currenciesCompatible &&
      itemA.unitPrice !== null &&
      itemA.unitPrice !== undefined &&
      itemB.unitPrice !== null &&
      itemB.unitPrice !== undefined
    ) {
      checksCount += 1;
      const priceCmp = compareDecimalWithTolerance(
        itemA.unitPrice,
        itemB.unitPrice,
        rule.toleranceConfig,
        curA || curB
      );
      if (!priceCmp.withinTolerance) {
        findings.push({
          ruleId: `${rule.ruleId}_PRICE`,
          ruleVersion: rule.ruleVersion,
          comparisonType: VALIDATION_RULE_TYPES.CURRENCY_AWARE_AMOUNT_COMPARISON,
          comparisonPair: rule.comparisonPair,
          category: FINDING_CATEGORIES.FINANCIAL,
          fieldPath: `lineItems[${idxA}].unitPrice`,
          fieldLabel: `Unit Price for "${itemA.productName}"`,
          sourceA: buildSourceRef(sourceA, `lineItems[${idxA}].unitPrice`),
          sourceB: buildSourceRef(sourceB, `lineItems[${match.index}].unitPrice`),
          valueA: itemA.unitPrice,
          valueB: itemB.unitPrice,
          difference: { numericDiff: priceCmp.numericDiff, percentageDiff: priceCmp.percentageDiff, currency: curA || curB },
          toleranceApplied: priceCmp.toleranceApplied,
          severity: VALIDATION_SEVERITIES.CRITICAL,
          blocking: isBlocking(VALIDATION_SEVERITIES.CRITICAL),
          status: FINDING_STATUS.OPEN,
          explanation: `Unit price mismatch for "${itemA.productName}": ${itemA.unitPrice} vs ${itemB.unitPrice} ${curA || curB}.`,
          recommendedAction: 'Verify pricing amendment or correct invoice/PO line item price.'
        });
      } else {
        passedCount += 1;
      }
    }

    // HS code comparison on CI vs COO when both explicitly specify HS codes
    if (
      rule.comparisonPair === VALIDATION_COMPARISON_PAIRS.CI_VS_COO &&
      itemA.hsCode &&
      itemB.hsCode &&
      normalizeReference(itemA.hsCode) !== normalizeReference(itemB.hsCode)
    ) {
      checksCount += 1;
      findings.push({
        ruleId: `${rule.ruleId}_HS`,
        ruleVersion: rule.ruleVersion,
        comparisonType: VALIDATION_RULE_TYPES.EXACT_MATCH,
        comparisonPair: rule.comparisonPair,
        category: FINDING_CATEGORIES.COMPLIANCE_COMPLETENESS,
        fieldPath: `lineItems[${idxA}].hsCode`,
        fieldLabel: `HS Code for "${itemA.productName}"`,
        sourceA: buildSourceRef(sourceA, `lineItems[${idxA}].hsCode`),
        sourceB: buildSourceRef(sourceB, `lineItems[${match.index}].hsCode`),
        valueA: itemA.hsCode,
        valueB: itemB.hsCode,
        severity: VALIDATION_SEVERITIES.HIGH,
        blocking: isBlocking(VALIDATION_SEVERITIES.HIGH),
        status: FINDING_STATUS.OPEN,
        explanation: `HS code mismatch for "${itemA.productName}": ${itemA.hsCode} vs ${itemB.hsCode}.`,
        recommendedAction: 'Verify verified Product HS classification and align Commercial Invoice & COO.'
      });
    }
  });

  // Extra unmatched items in B
  itemsB.forEach((itemB, idxB) => {
    if (!matchedB.has(idxB)) {
      checksCount += 1;
      findings.push({
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        comparisonType: rule.comparisonType,
        comparisonPair: rule.comparisonPair,
        category: FINDING_CATEGORIES.PRODUCT,
        fieldPath: `lineItems[${idxB}]`,
        fieldLabel: `Extra Line Item "${itemB.productName}"`,
        sourceA: buildSourceRef(sourceA, 'lineItems'),
        sourceB: buildSourceRef(sourceB, `lineItems[${idxB}].productName`),
        valueA: null,
        valueB: `${itemB.productName} (Qty: ${itemB.quantity})`,
        severity: VALIDATION_SEVERITIES.CRITICAL,
        blocking: isBlocking(VALIDATION_SEVERITIES.CRITICAL),
        status: FINDING_STATUS.OPEN,
        explanation: `Product "${itemB.productName}" on ${sourceB.meta.label} has no matching item on ${sourceA.meta.label}.`,
        recommendedAction: 'Confirm whether extra item was added without PO/Order amendment.'
      });
    }
  });

  return { checksCount, passedCount, findings };
}

/**
 * Resolves effective declarative rules for a company and executes deterministic comparisons.
 */
export function executeValidationEngine({
  validationProfile,
  dataset,
  customRules = []
}) {
  const profileDef = VALIDATION_PROFILE_DEFINITIONS[validationProfile];
  if (!profileDef) {
    throw new Error(`Unknown validation profile: ${validationProfile}`);
  }

  // Merge builtin rules + DB overrides/custom rules (company overrides take precedence over global)
  const mergedMap = new Map();
  for (const r of BUILTIN_VALIDATION_RULES) {
    mergedMap.set(r.ruleId, { ...r, isEnabled: true });
  }
  for (const r of customRules) {
    const plain = r.toObject ? r.toObject() : r;
    const prev = mergedMap.get(plain.ruleId);
    mergedMap.set(plain.ruleId, prev ? { ...prev, ...plain } : plain);
  }

  const effectiveRules = [...mergedMap.values()].filter(
    (r) => r.isEnabled !== false && profileDef.comparisonPairs.includes(r.comparisonPair)
  );

  const findings = [];
  let totalChecks = 0;
  let passedChecks = 0;
  const evaluatedPairs = [];
  const skippedPairs = [];

  // Check missing required source roles for the selected profile
  for (const reqRole of profileDef.requiredSources) {
    totalChecks += 1;
    if (!dataset.sourcesByRole[reqRole]) {
      findings.push({
        ruleId: `PROFILE_REQUIRED_${reqRole}`,
        ruleVersion: '1.0.0',
        comparisonType: VALIDATION_RULE_TYPES.REQUIRED_FIELD,
        comparisonPair: profileDef.comparisonPairs[0],
        category: FINDING_CATEGORIES.COMPLIANCE_COMPLETENESS,
        fieldPath: reqRole,
        fieldLabel: `Required Document/Record (${reqRole})`,
        valueA: null,
        valueB: reqRole,
        severity: VALIDATION_SEVERITIES.HIGH,
        blocking: profileDef.blockingSeverities.includes(VALIDATION_SEVERITIES.HIGH),
        status: FINDING_STATUS.OPEN,
        explanation: `${reqRole} is required by validation profile "${profileDef.label}" but no verified/generated record was found.`,
        recommendedAction: `Upload/approve or generate ${reqRole} before final approval.`
      });
    } else {
      passedChecks += 1;
    }
  }

  // Flag unreviewed AI extractions (never auto-trusted)
  for (const unrev of dataset.unreviewedExtractions || []) {
    totalChecks += 1;
    findings.push({
      ruleId: 'AI_EXTRACTION_REVIEW_REQUIRED',
      ruleVersion: '1.0.0',
      comparisonType: VALIDATION_RULE_TYPES.HUMAN_REVIEW_REQUIRED,
      comparisonPair: profileDef.comparisonPairs[0],
      category: FINDING_CATEGORIES.COMPLIANCE_COMPLETENESS,
      fieldPath: 'documentProcessing.reviewDecision',
      fieldLabel: `Unreviewed AI Extraction (${unrev.processingNumber})`,
      sourceA: {
        sourceType: 'UNREVIEWED_AI_EXTRACTION',
        label: `AI Processing ${unrev.processingNumber} (${unrev.detectedCategory})`,
        entityType: 'DOCUMENT_PROCESSING',
        entityId: unrev.processingId,
        documentId: unrev.documentId,
        documentVersionId: unrev.documentVersionId,
        documentNumber: unrev.processingNumber,
        approvalStatus: unrev.reviewDecision
      },
      valueA: unrev.reviewDecision,
      valueB: 'APPROVED',
      severity: VALIDATION_SEVERITIES.REVIEW_REQUIRED,
      blocking: false,
      status: FINDING_STATUS.OPEN,
      explanation: `AI extraction ${unrev.processingNumber} (${unrev.detectedCategory}) is in reviewDecision "${unrev.reviewDecision}" and cannot be treated as verified trade data.`,
      recommendedAction: 'Complete human extraction review and approve verified fields before relying on extracted values.'
    });
  }

  // Flag unverified product HS codes
  for (const hsProd of dataset.unverifiedProductHs || []) {
    totalChecks += 1;
    findings.push({
      ruleId: 'PRODUCT_HS_VERIFICATION_REQUIRED',
      ruleVersion: '1.0.0',
      comparisonType: VALIDATION_RULE_TYPES.HUMAN_REVIEW_REQUIRED,
      comparisonPair: profileDef.comparisonPairs[0],
      category: FINDING_CATEGORIES.COMPLIANCE_COMPLETENESS,
      fieldPath: 'product.hsCodeReviewStatus',
      fieldLabel: `Unverified HS Code (${hsProd.productName})`,
      sourceA: {
        sourceType: 'BUSINESS_RECORD',
        label: `Product ${hsProd.productName}`,
        entityType: 'PRODUCT',
        entityId: hsProd.productId,
        documentNumber: hsProd.sku,
        approvalStatus: hsProd.hsCodeReviewStatus
      },
      valueA: hsProd.hsCodeReviewStatus,
      valueB: 'VERIFIED',
      severity: VALIDATION_SEVERITIES.REVIEW_REQUIRED,
      blocking: false,
      status: FINDING_STATUS.OPEN,
      explanation: `Product "${hsProd.productName}" has HS candidates/classification in status "${hsProd.hsCodeReviewStatus}" rather than VERIFIED.`,
      recommendedAction: 'Review and explicitly verify the product HS code in the Product catalog.'
    });
  }

  // Evaluate each comparison pair in the selected profile
  for (const pair of profileDef.comparisonPairs) {
    const [roleA, roleB] = PAIR_ROLES[pair];
    const sourceA = dataset.sourcesByRole[roleA];
    const sourceB = dataset.sourcesByRole[roleB];

    if (!sourceA || !sourceB) {
      skippedPairs.push({
        comparisonPair: pair,
        reason: `Missing ${!sourceA ? roleA : ''}${!sourceA && !sourceB ? ' and ' : ''}${!sourceB ? roleB : ''}`
      });
      continue;
    }

    evaluatedPairs.push(pair);
    const pairRules = effectiveRules.filter((r) => r.comparisonPair === pair);

    for (const rule of pairRules) {
      if (
        rule.comparisonType === VALIDATION_RULE_TYPES.CROSS_FIELD_CONSISTENCY &&
        rule.fieldMappings.fieldA === 'lineItems'
      ) {
        const res = evaluateLineItemCrossChecks(rule, sourceA, sourceB, profileDef.blockingSeverities);
        totalChecks += res.checksCount;
        passedChecks += res.passedCount;
        findings.push(...res.findings);
      } else {
        const res = evaluateScalarRule(rule, sourceA, sourceB, profileDef.blockingSeverities);
        if (!res.skippedOptional) {
          totalChecks += 1;
          if (res.passed) {
            passedChecks += 1;
          } else if (res.finding) {
            findings.push(res.finding);
          }
        }
      }
    }
  }

  // Deterministic internal arithmetic self-check on financial sources
  for (const [role, src] of Object.entries(dataset.sourcesByRole || {})) {
    const items = src.data?.lineItems || [];
    const fin = src.data?.financials || {};
    if (
      items.length > 0 &&
      fin.grandTotal !== null &&
      fin.grandTotal !== undefined &&
      items.every((li) => li.quantity !== null && li.unitPrice !== null && li.unitPrice !== undefined)
    ) {
      totalChecks += 1;
      let calcSubtotal = new Decimal(0);
      for (const li of items) {
        const lineExpected =
          li.lineTotal !== null && li.lineTotal !== undefined
            ? new Decimal(li.lineTotal)
            : new Decimal(li.quantity || 0).mul(new Decimal(li.unitPrice || 0));
        calcSubtotal = calcSubtotal.plus(lineExpected);
      }

      const expectedGrand = calcSubtotal
        .minus(new Decimal(fin.discountAmount || 0))
        .plus(new Decimal(fin.additionalChargesTotal || 0))
        .plus(new Decimal(fin.taxAmount || 0));

      const precision = getCurrencyPrecision(src.data?.tradeTerms?.currency);
      const roundedExpected = expectedGrand.toDecimalPlaces(precision);
      const actualGrand = new Decimal(fin.grandTotal).toDecimalPlaces(precision);

      if (!roundedExpected.equals(actualGrand)) {
        findings.push({
          ruleId: `INTERNAL_ARITHMETIC_${role}`,
          ruleVersion: '1.0.0',
          comparisonType: VALIDATION_RULE_TYPES.CROSS_FIELD_CONSISTENCY,
          comparisonPair: profileDef.comparisonPairs[0],
          category: FINDING_CATEGORIES.FINANCIAL,
          fieldPath: 'financials.grandTotal',
          fieldLabel: `Internal Financial Arithmetic (${src.meta.label})`,
          sourceA: buildSourceRef(src, 'lineItems'),
          sourceB: buildSourceRef(src, 'financials.grandTotal'),
          valueA: Number(roundedExpected.toString()),
          valueB: Number(actualGrand.toString()),
          difference: {
            numericDiff: Number(roundedExpected.minus(actualGrand).abs().toString()),
            currency: src.data?.tradeTerms?.currency || ''
          },
          severity: VALIDATION_SEVERITIES.CRITICAL,
          blocking: profileDef.blockingSeverities.includes(VALIDATION_SEVERITIES.CRITICAL),
          status: FINDING_STATUS.OPEN,
          explanation: `Internal total calculation mismatch on ${src.meta.label}: line items - discount + charges + tax = ${roundedExpected.toString()}, stored grand total = ${actualGrand.toString()}.`,
          recommendedAction: 'Recalculate financial totals using deterministic decimal arithmetic.'
        });
      } else {
        passedChecks += 1;
      }
    }
  }

  const summary = {
    criticalCount: 0,
    highCount: 0,
    mediumCount: 0,
    lowCount: 0,
    infoCount: 0,
    reviewRequiredCount: 0,
    acceptedDifferenceCount: 0,
    waivedCount: 0,
    correctedCount: 0
  };

  let blockingIssueCount = 0;
  let warningChecks = 0;
  let failedChecks = 0;

  for (const f of findings) {
    if (f.severity === VALIDATION_SEVERITIES.CRITICAL) summary.criticalCount += 1;
    else if (f.severity === VALIDATION_SEVERITIES.HIGH) summary.highCount += 1;
    else if (f.severity === VALIDATION_SEVERITIES.MEDIUM) summary.mediumCount += 1;
    else if (f.severity === VALIDATION_SEVERITIES.LOW) summary.lowCount += 1;
    else if (f.severity === VALIDATION_SEVERITIES.INFO) summary.infoCount += 1;
    else if (f.severity === VALIDATION_SEVERITIES.REVIEW_REQUIRED) summary.reviewRequiredCount += 1;

    if (f.blocking) {
      blockingIssueCount += 1;
    }
    if ([VALIDATION_SEVERITIES.CRITICAL, VALIDATION_SEVERITIES.HIGH].includes(f.severity)) {
      failedChecks += 1;
    } else {
      warningChecks += 1;
    }
  }

  let overallResult = VALIDATION_OVERALL_RESULT.PASSED;
  if (blockingIssueCount > 0 || summary.criticalCount > 0) {
    overallResult = VALIDATION_OVERALL_RESULT.FAILED_BLOCKING;
  } else if (summary.reviewRequiredCount > 0) {
    overallResult = VALIDATION_OVERALL_RESULT.REVIEW_REQUIRED;
  } else if (findings.length > 0) {
    overallResult = VALIDATION_OVERALL_RESULT.PASSED_WITH_WARNINGS;
  }

  const status =
    findings.length > 0
      ? VALIDATION_RUN_STATUS.COMPLETED_WITH_ISSUES
      : VALIDATION_RUN_STATUS.COMPLETED;

  return {
    findings,
    totalChecks,
    passedChecks,
    failedChecks,
    warningChecks,
    unresolvedChecks: findings.length,
    blockingIssueCount,
    summary,
    overallResult,
    status,
    comparisonCoverage: {
      evaluatedPairs,
      skippedPairs
    }
  };
}
