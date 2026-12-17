import Decimal from 'decimal.js';
import { ApiError } from './ApiError.js';

Decimal.set({
  precision: 20,
  rounding: Decimal.ROUND_HALF_UP
});

export function toDecimal(value, fieldName = 'amount') {
  try {
    const dec = new Decimal(value ?? 0);
    if (!dec.isFinite()) {
      throw new Error('Non-finite value');
    }
    return dec;
  } catch {
    throw ApiError.unprocessable(`Invalid numeric value for ${fieldName}`, 'INVALID_NUMERIC_VALUE');
  }
}

export function roundMoney(decimalValue) {
  return Number(toDecimal(decimalValue).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2));
}

export function roundQuantity(decimalValue) {
  return Number(toDecimal(decimalValue).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4));
}

/**
 * Deterministically calculates line items, subtotal, discount, additional charges, tax, and totalAmount.
 *
 * @param {{
 *   lineItems: Array<{
 *     productId?: string | null,
 *     productName: string,
 *     sku?: string,
 *     description?: string,
 *     hsCode?: string,
 *     unitOfMeasurement?: string,
 *     quantity: number,
 *     unitPrice: number,
 *     discountType?: 'NONE' | 'FIXED' | 'PERCENTAGE',
 *     discountValue?: number
 *   }>,
 *   discount?: { type?: 'NONE' | 'FIXED' | 'PERCENTAGE', value?: number },
 *   additionalCharges?: Array<{ label: string, amount: number }>,
 *   tax?: { rate?: number, amount?: number }
 * }} input
 */
export function calculateDocumentFinancials(input) {
  if (!Array.isArray(input.lineItems) || input.lineItems.length === 0) {
    throw ApiError.unprocessable(
      'At least one line item is required for financial calculation',
      'LINE_ITEMS_REQUIRED'
    );
  }

  let subtotalDec = new Decimal(0);

  const normalizedLineItems = input.lineItems.map((item, idx) => {
    const qtyDec = toDecimal(item.quantity, `lineItems[${idx}].quantity`);
    const unitPriceDec = toDecimal(item.unitPrice, `lineItems[${idx}].unitPrice`);

    if (qtyDec.lte(0)) {
      throw ApiError.unprocessable(
        `lineItems[${idx}].quantity must be greater than zero`,
        'INVALID_QUANTITY'
      );
    }
    if (unitPriceDec.lt(0)) {
      throw ApiError.unprocessable(
        `lineItems[${idx}].unitPrice cannot be negative`,
        'INVALID_PRICE'
      );
    }

    const grossLineDec = qtyDec.times(unitPriceDec);
    const lineDiscountType = item.discountType || 'NONE';
    const lineDiscountVal = toDecimal(
      item.discountValue ?? 0,
      `lineItems[${idx}].discountValue`
    );

    if (lineDiscountVal.lt(0)) {
      throw ApiError.unprocessable(
        `lineItems[${idx}].discountValue cannot be negative`,
        'INVALID_DISCOUNT'
      );
    }

    let lineDiscountAmountDec = new Decimal(0);
    if (lineDiscountType === 'PERCENTAGE') {
      if (lineDiscountVal.gt(100)) {
        throw ApiError.unprocessable(
          `lineItems[${idx}] percentage discount cannot exceed 100%`,
          'INVALID_DISCOUNT'
        );
      }
      lineDiscountAmountDec = grossLineDec.times(lineDiscountVal).dividedBy(100);
    } else if (lineDiscountType === 'FIXED') {
      if (lineDiscountVal.gt(grossLineDec)) {
        throw ApiError.unprocessable(
          `lineItems[${idx}] fixed discount cannot exceed line gross amount`,
          'INVALID_DISCOUNT'
        );
      }
      lineDiscountAmountDec = lineDiscountVal;
    }

    const lineTotalDec = grossLineDec.minus(lineDiscountAmountDec).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    subtotalDec = subtotalDec.plus(lineTotalDec);

    return {
      productId: item.productId || null,
      productName: item.productName,
      sku: item.sku || '',
      description: item.description || '',
      hsCode: item.hsCode || '',
      unitOfMeasurement: item.unitOfMeasurement || 'UNIT',
      quantity: roundQuantity(qtyDec),
      unitPrice: Number(unitPriceDec.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)),
      discountType: lineDiscountType,
      discountValue: roundMoney(lineDiscountVal),
      discountAmount: roundMoney(lineDiscountAmountDec),
      lineTotal: roundMoney(lineTotalDec)
    };
  });

  // Document-level discount
  const docDiscountType = input.discount?.type || 'NONE';
  const docDiscountVal = toDecimal(input.discount?.value ?? 0, 'discount.value');
  if (docDiscountVal.lt(0)) {
    throw ApiError.unprocessable('Discount value cannot be negative', 'INVALID_DISCOUNT');
  }

  let docDiscountAmountDec = new Decimal(0);
  if (docDiscountType === 'PERCENTAGE') {
    if (docDiscountVal.gt(100)) {
      throw ApiError.unprocessable('Discount percentage cannot exceed 100%', 'INVALID_DISCOUNT');
    }
    docDiscountAmountDec = subtotalDec.times(docDiscountVal).dividedBy(100);
  } else if (docDiscountType === 'FIXED') {
    if (docDiscountVal.gt(subtotalDec)) {
      throw ApiError.unprocessable('Discount cannot exceed subtotal', 'INVALID_DISCOUNT');
    }
    docDiscountAmountDec = docDiscountVal;
  }
  docDiscountAmountDec = docDiscountAmountDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  // Additional charges
  let chargesTotalDec = new Decimal(0);
  const normalizedCharges = (input.additionalCharges || []).map((charge, idx) => {
    const amountDec = toDecimal(charge.amount, `additionalCharges[${idx}].amount`);
    if (amountDec.lt(0)) {
      throw ApiError.unprocessable(
        `additionalCharges[${idx}].amount cannot be negative`,
        'INVALID_CHARGE'
      );
    }
    const rounded = amountDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    chargesTotalDec = chargesTotalDec.plus(rounded);
    return {
      label: charge.label,
      amount: roundMoney(rounded)
    };
  });

  const taxableBaseDec = subtotalDec.minus(docDiscountAmountDec).plus(chargesTotalDec);

  // Tax calculation (either rate % or explicit amount)
  const taxRateDec = toDecimal(input.tax?.rate ?? 0, 'tax.rate');
  if (taxRateDec.lt(0) || taxRateDec.gt(100)) {
    throw ApiError.unprocessable('Tax rate must be between 0 and 100', 'INVALID_TAX');
  }

  let taxAmountDec;
  if (input.tax?.amount !== undefined && input.tax?.amount !== null && taxRateDec.eq(0)) {
    taxAmountDec = toDecimal(input.tax.amount, 'tax.amount');
    if (taxAmountDec.lt(0)) {
      throw ApiError.unprocessable('Tax amount cannot be negative', 'INVALID_TAX');
    }
    taxAmountDec = taxAmountDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } else {
    taxAmountDec = taxableBaseDec.times(taxRateDec).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  }

  const totalAmountDec = taxableBaseDec.plus(taxAmountDec).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    lineItems: normalizedLineItems,
    subtotal: roundMoney(subtotalDec),
    discount: {
      type: docDiscountType,
      value: roundMoney(docDiscountVal),
      amount: roundMoney(docDiscountAmountDec)
    },
    additionalCharges: normalizedCharges,
    additionalChargesTotal: roundMoney(chargesTotalDec),
    tax: {
      rate: Number(taxRateDec.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)),
      amount: roundMoney(taxAmountDec)
    },
    totalAmount: roundMoney(totalAmountDec)
  };
}
