import { describe, expect, it } from 'vitest';
import {
  TOLERANCE_TYPES,
  VALIDATION_COMPARISON_PAIRS,
  VALIDATION_PROFILES,
  VALIDATION_SEVERITIES
} from '../../src/constants/validations.js';
import {
  convertWeightToKg,
  getCurrencyPrecision,
  normalizeDateStrict,
  normalizeText,
  normalizeUnit
} from '../../src/services/validation/normalizers.js';
import { executeValidationEngine } from '../../src/services/validation/ruleEvaluator.js';

describe('Phase 6 Unit – Normalizers & Deterministic Rule Engine', () => {
  it('normalizes whitespace/case text, strict unambiguous dates, units, and weights deterministically', () => {
    expect(normalizeText('  EuroMachinery   GmbH,  Hamburg ')).toBe('euromachinery gmbh hamburg');

    // Equivalent unambiguous calendar dates normalize cleanly
    expect(normalizeDateStrict('2026-04-03').isoDate).toBe('2026-04-03');
    expect(normalizeDateStrict('03 Apr 2026').isoDate).toBe('2026-04-03');
    expect(normalizeDateStrict('April 3, 2026').isoDate).toBe('2026-04-03');

    // Ambiguous slash date (03/04/2026) must NEVER be silently guessed
    const ambig = normalizeDateStrict('03/04/2026');
    expect(ambig.status).toBe('AMBIGUOUS');
    expect(ambig.isoDate).toBeNull();

    // Unambiguous slash date (25/04/2026) resolves safely
    expect(normalizeDateStrict('25/04/2026').isoDate).toBe('2026-04-25');

    // Controlled weight normalization & unit normalization
    expect(convertWeightToKg(1.5, 'MT').toNumber()).toBe(1500);
    expect(convertWeightToKg(500, 'G').toNumber()).toBe(0.5);
    expect(normalizeUnit('pieces')).toBe('PCS');
    expect(getCurrencyPrecision('USD')).toBe(2);
    expect(getCurrencyPrecision('JPY')).toBe(0);
    expect(getCurrencyPrecision('KWD')).toBe(3);
  });

  it('detects currency mismatch, numeric rounding tolerance, internal math mismatch, and uncertain product similarity', () => {
    const baseSourceA = {
      meta: { sourceType: 'APPROVED_EXTRACTION', label: 'PO Extraction', approvalStatus: 'APPROVED' },
      data: {
        buyer: { name: 'Nordic Imports AB' },
        seller: { name: 'Apex Exports Pvt Ltd' },
        references: { purchaseOrderNumber: 'PO-100' },
        tradeTerms: { currency: 'USD', incoterm: 'CIF', paymentTerms: 'Net 30' },
        dates: { deliveryDate: '03/04/2026' },
        logistics: { destinationCountry: 'Sweden', originCountry: 'India' },
        financials: { discountAmount: 0, additionalChargesTotal: 0, taxAmount: 0, grandTotal: 1000 },
        lineItems: [{ productName: 'Stainless Control Valve Model X', quantity: 10, unitOfMeasurement: 'PCS', unitPrice: 100, lineTotal: 1000 }]
      },
      fieldEvidence: {}
    };

    const mismatchedSourceB = {
      meta: { sourceType: 'GENERATED_DOCUMENT', label: 'Commercial Invoice', approvalStatus: 'APPROVED' },
      data: {
        buyer: { name: '  nordic imports   ab ' },
        seller: { name: 'Apex Exports Pvt Ltd' },
        references: { purchaseOrderNumber: 'PO-100' },
        tradeTerms: { currency: 'EUR', incoterm: 'FOB', paymentTerms: 'Net 30' },
        dates: { deliveryDate: '2026-04-03' },
        logistics: { destinationCountry: 'Sweden', originCountry: 'India' },
        // Stored grandTotal intentionally wrong (990 instead of 1000) to test internal arithmetic catch
        financials: { discountAmount: 0, additionalChargesTotal: 0, taxAmount: 0, grandTotal: 990 },
        lineItems: [{ productName: 'Brass Pipe Fitting Model X', quantity: 10, unitOfMeasurement: 'PCS', unitPrice: 100, lineTotal: 1000 }]
      },
      fieldEvidence: {}
    };

    const result = executeValidationEngine({
      validationProfile: VALIDATION_PROFILES.COMMERCIAL_INVOICE_REVIEW,
      dataset: {
        sourcesByRole: {
          PURCHASE_ORDER: baseSourceA,
          COMMERCIAL_INVOICE: mismatchedSourceB
        },
        unreviewedExtractions: [],
        unverifiedProductHs: []
      }
    });

    expect(result.findings.some((f) => f.ruleId === 'PO_CI_CURRENCY_MATCH' && f.severity === VALIDATION_SEVERITIES.CRITICAL)).toBe(true);
    expect(result.findings.some((f) => f.ruleId === 'PO_CI_GRAND_TOTAL')).toBe(true);
    expect(result.findings.some((f) => f.ruleId === 'PO_CI_INCOTERM_MATCH' && f.severity === VALIDATION_SEVERITIES.HIGH)).toBe(true);
    expect(result.findings.some((f) => f.ruleId === 'INTERNAL_ARITHMETIC_COMMERCIAL_INVOICE')).toBe(true);
    // Buyer with whitespace/case differences MUST match after normalization
    expect(result.findings.some((f) => f.ruleId === 'PO_CI_BUYER_MATCH')).toBe(false);

    // Check configured weight tolerance cleanly accepts 1.5 MT vs 1502 KG when tolerance is ABSOLUTE 5 KG
    const plWeightsPass = executeValidationEngine({
      validationProfile: VALIDATION_PROFILES.PACKING_LIST_REVIEW,
      dataset: {
        sourcesByRole: {
          COMMERCIAL_INVOICE: {
            meta: { sourceType: 'GENERATED_DOCUMENT', label: 'CI', approvalStatus: 'APPROVED' },
            data: {
              buyer: { name: 'Nordic Imports AB' },
              references: { invoiceNumber: 'CI-1' },
              logistics: { packageDetails: { totalPackages: 5, totalGrossWeight: 1.5, weightUnit: 'MT' } },
              lineItems: [{ productId: 'p1', productName: 'Valve', quantity: 10, unitOfMeasurement: 'PCS' }]
            },
            fieldEvidence: {}
          },
          PACKING_LIST: {
            meta: { sourceType: 'GENERATED_DOCUMENT', label: 'PL', approvalStatus: 'APPROVED' },
            data: {
              buyer: { name: 'Nordic Imports AB' },
              references: { invoiceReference: 'CI-1' },
              logistics: { packageDetails: { totalPackages: 5, totalGrossWeight: 1502, weightUnit: 'KG' } },
              lineItems: [{ productId: 'p1', productName: 'Valve', quantity: 10, unitOfMeasurement: 'PCS' }]
            },
            fieldEvidence: {}
          }
        },
        unreviewedExtractions: [],
        unverifiedProductHs: []
      },
      customRules: [
        {
          ruleId: 'CI_PL_GROSS_WEIGHT',
          comparisonPair: VALIDATION_COMPARISON_PAIRS.CI_VS_PL,
          toleranceConfig: { type: TOLERANCE_TYPES.ABSOLUTE, value: 5, unit: 'KG' },
          isEnabled: true
        }
      ]
    });

    expect(plWeightsPass.findings.some((f) => f.ruleId === 'CI_PL_GROSS_WEIGHT')).toBe(false);
    expect(plWeightsPass.overallResult).toBe('PASSED');
  });
});
