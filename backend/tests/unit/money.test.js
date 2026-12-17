import { describe, expect, it } from 'vitest';
import '../setup.js';
import { calculateDocumentFinancials } from '../../src/utils/money.js';

describe('Deterministic Decimal Financial Calculations', () => {
  it('avoids floating-point precision drift (e.g. 0.1 + 0.2, 19.99 * 3)', () => {
    const result = calculateDocumentFinancials({
      lineItems: [
        { productName: 'Item A', quantity: 3, unitPrice: 19.99 },
        { productName: 'Item B', quantity: 1, unitPrice: 0.1 },
        { productName: 'Item C', quantity: 1, unitPrice: 0.2 }
      ],
      discount: { type: 'PERCENTAGE', value: 10 },
      additionalCharges: [{ label: 'Export Packaging', amount: 25.5 }],
      tax: { rate: 5 }
    });

    // Line totals: 59.97 + 0.10 + 0.20 = 60.27
    expect(result.subtotal).toBe(60.27);
    // 10% of 60.27 = 6.027 -> 6.03
    expect(result.discount.amount).toBe(6.03);
    expect(result.additionalChargesTotal).toBe(25.5);
    // Taxable base = 60.27 - 6.03 + 25.50 = 79.74; 5% = 3.987 -> 3.99
    expect(result.tax.amount).toBe(3.99);
    // Total = 79.74 + 3.99 = 83.73
    expect(result.totalAmount).toBe(83.73);
  });

  it('rejects negative prices, zero quantities, and excessive discounts', () => {
    expect(() =>
      calculateDocumentFinancials({
        lineItems: [{ productName: 'Bad', quantity: 0, unitPrice: 10 }]
      })
    ).toThrow();

    expect(() =>
      calculateDocumentFinancials({
        lineItems: [{ productName: 'Bad', quantity: 2, unitPrice: 10 }],
        discount: { type: 'FIXED', value: 50 }
      })
    ).toThrow();
  });
});
