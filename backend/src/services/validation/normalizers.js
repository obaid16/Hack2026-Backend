import Decimal from 'decimal.js';

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK']);
const THREE_DECIMAL_CURRENCIES = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);

const WEIGHT_FACTORS_TO_KG = Object.freeze({
  KG: new Decimal('1'),
  KGS: new Decimal('1'),
  KILOGRAM: new Decimal('1'),
  KILOGRAMS: new Decimal('1'),
  G: new Decimal('0.001'),
  GM: new Decimal('0.001'),
  GR: new Decimal('0.001'),
  GRAM: new Decimal('0.001'),
  GRAMS: new Decimal('0.001'),
  MT: new Decimal('1000'),
  TON: new Decimal('1000'),
  TONNE: new Decimal('1000'),
  TONNES: new Decimal('1000'),
  LB: new Decimal('0.45359237'),
  LBS: new Decimal('0.45359237'),
  POUND: new Decimal('0.45359237'),
  POUNDS: new Decimal('0.45359237'),
  OZ: new Decimal('0.028349523125')
});

const COUNT_UNIT_CANONICAL = Object.freeze({
  PC: 'PCS',
  PCS: 'PCS',
  PIECE: 'PCS',
  PIECES: 'PCS',
  UNIT: 'UNIT',
  UNITS: 'UNIT',
  NOS: 'NOS',
  NO: 'NOS',
  SET: 'SET',
  SETS: 'SET',
  CARTON: 'CTN',
  CARTONS: 'CTN',
  CTN: 'CTN',
  CTNS: 'CTN',
  BOX: 'BOX',
  BOXES: 'BOX',
  PALLET: 'PALLET',
  PALLETS: 'PALLET',
  DRUM: 'DRUM',
  DRUMS: 'DRUM',
  BAG: 'BAG',
  BAGS: 'BAG',
  LTR: 'L',
  L: 'L',
  LITER: 'L',
  LITRE: 'L'
});

const MONTH_MAP = Object.freeze({
  JAN: 1,
  JANUARY: 1,
  FEB: 2,
  FEBRUARY: 2,
  MAR: 3,
  MARCH: 3,
  APR: 4,
  APRIL: 4,
  MAY: 5,
  JUN: 6,
  JUNE: 6,
  JUL: 7,
  JULY: 7,
  AUG: 8,
  AUGUST: 8,
  SEP: 9,
  SEPT: 9,
  SEPTEMBER: 9,
  OCT: 10,
  OCTOBER: 10,
  NOV: 11,
  NOVEMBER: 11,
  DEC: 12,
  DECEMBER: 12
});

export function getCurrencyPrecision(currency) {
  const code = String(currency || '').trim().toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
  return 2;
}

export function normalizeText(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[.,;:'"`()\-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeReference(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim().toUpperCase().replace(/\s+/g, '');
}

export function normalizeCurrency(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim().toUpperCase();
}

export function normalizeUnit(unit) {
  if (unit === null || unit === undefined || String(unit).trim() === '') return '';
  const upper = String(unit).trim().toUpperCase();
  if (WEIGHT_FACTORS_TO_KG[upper]) {
    if (['KG', 'KGS', 'KILOGRAM', 'KILOGRAMS'].includes(upper)) return 'KG';
    if (['G', 'GM', 'GR', 'GRAM', 'GRAMS'].includes(upper)) return 'G';
    if (['MT', 'TON', 'TONNE', 'TONNES'].includes(upper)) return 'MT';
    if (['LB', 'LBS', 'POUND', 'POUNDS'].includes(upper)) return 'LB';
    return upper;
  }
  return COUNT_UNIT_CANONICAL[upper] || upper;
}

export function isWeightUnit(unit) {
  const upper = String(unit || '').trim().toUpperCase();
  return Boolean(WEIGHT_FACTORS_TO_KG[upper]);
}

export function convertWeightToKg(value, unit) {
  if (value === null || value === undefined || value === '') return null;
  const upper = String(unit || '').trim().toUpperCase();
  const factor = WEIGHT_FACTORS_TO_KG[upper];
  if (!factor) return null;
  return new Decimal(value).mul(factor);
}

/**
 * Normalizes unambiguous calendar dates to YYYY-MM-DD.
 * Never guesses ambiguous numeric formats such as 03/04/2026 (both day & month <= 12).
 */
export function normalizeDateStrict(input) {
  if (input === null || input === undefined || input === '') {
    return { status: 'MISSING', isoDate: null, raw: input };
  }

  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      return { status: 'INVALID', isoDate: null, raw: input };
    }
    return { status: 'VALID', isoDate: input.toISOString().slice(0, 10), raw: input };
  }

  const raw = String(input).trim();
  if (!raw) return { status: 'MISSING', isoDate: null, raw: input };

  // ISO format: YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss...
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return { status: 'VALID', isoDate: `${y}-${m}-${d}`, raw };
  }

  // Month name formats: "03 Apr 2026" or "April 3, 2026"
  const dmyText = raw.match(/^(\d{1,2})[\s\-./]+([A-Za-z]+)[\s,]+(\d{4})$/);
  if (dmyText) {
    const day = Number(dmyText[1]);
    const month = MONTH_MAP[dmyText[2].toUpperCase()];
    const year = Number(dmyText[3]);
    if (month && day >= 1 && day <= 31) {
      return {
        status: 'VALID',
        isoDate: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        raw
      };
    }
  }

  const mdyText = raw.match(/^([A-Za-z]+)[\s.]+(\d{1,2})[\s,]+(\d{4})$/);
  if (mdyText) {
    const month = MONTH_MAP[mdyText[1].toUpperCase()];
    const day = Number(mdyText[2]);
    const year = Number(mdyText[3]);
    if (month && day >= 1 && day <= 31) {
      return {
        status: 'VALID',
        isoDate: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        raw
      };
    }
  }

  // Slash or dash numeric: XX/YY/YYYY
  const slashMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);

    if (first <= 12 && second <= 12 && first !== second) {
      return {
        status: 'AMBIGUOUS',
        isoDate: null,
        raw,
        reason: `Date "${raw}" could mean either ${year}-${String(first).padStart(2, '0')}-${String(second).padStart(2, '0')} or ${year}-${String(second).padStart(2, '0')}-${String(first).padStart(2, '0')}`
      };
    }

    // Disambiguate when one side > 12 or first === second
    let day;
    let month;
    if (first > 12 && second <= 12) {
      day = first;
      month = second;
    } else if (second > 12 && first <= 12) {
      month = first;
      day = second;
    } else if (first === second && first <= 12) {
      month = first;
      day = second;
    } else {
      return { status: 'INVALID', isoDate: null, raw };
    }

    return {
      status: 'VALID',
      isoDate: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      raw
    };
  }

  return { status: 'INVALID', isoDate: null, raw };
}

export function getNestedValue(obj, path) {
  if (!obj || !path) return undefined;
  const segments = String(path)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);

  let current = obj;
  for (const seg of segments) {
    if (current === null || current === undefined) return undefined;
    current = current[seg];
  }
  return current;
}

export function isEmptyValue(val) {
  return val === null || val === undefined || (typeof val === 'string' && val.trim() === '');
}
