import {
  DOCUMENT_STATUS,
  ENQUIRY_STATUS,
  HS_REVIEW_STATUS,
  ORDER_STATUS,
  QUOTATION_STATUS,
  SHIPMENT_STATUS,
} from '@/constants/statuses';
import { formatCurrency, normalizeCurrencyCode } from '@/lib/format';

export const PENDING_ORDER_STATUSES = new Set([
  ORDER_STATUS.DRAFT,
  ORDER_STATUS.PO_RECEIVED,
  ORDER_STATUS.UNDER_REVIEW,
  ORDER_STATUS.NEEDS_CLARIFICATION,
]);

export const EXECUTION_ORDER_STATUSES = new Set([
  ORDER_STATUS.CONFIRMED,
  ORDER_STATUS.PROCUREMENT,
  ORDER_STATUS.READY_FOR_SHIPMENT,
  ORDER_STATUS.PARTIALLY_SHIPPED,
  ORDER_STATUS.SHIPPED,
]);

export const TERMINAL_ORDER_STATUSES = new Set([
  ORDER_STATUS.COMPLETED,
  ORDER_STATUS.CANCELLED,
]);

export const TERMINAL_SHIPMENT_STATUSES = new Set([
  SHIPMENT_STATUS.DELIVERED,
  SHIPMENT_STATUS.COMPLETED,
  SHIPMENT_STATUS.CANCELLED,
]);

export const DELIVERED_SHIPMENT_STATUSES = new Set([
  SHIPMENT_STATUS.DELIVERED,
  SHIPMENT_STATUS.COMPLETED,
]);

export const PENDING_QUOTATION_STATUSES = new Set([
  QUOTATION_STATUS.DRAFT,
  QUOTATION_STATUS.UNDER_REVIEW,
  QUOTATION_STATUS.APPROVED,
  QUOTATION_STATUS.SENT,
]);

export const REVIEW_QUOTATION_STATUSES = new Set([
  QUOTATION_STATUS.DRAFT,
  QUOTATION_STATUS.UNDER_REVIEW,
]);

export const OUTSTANDING_ENQUIRY_STATUSES = new Set([
  ENQUIRY_STATUS.NEW,
  ENQUIRY_STATUS.UNDER_REVIEW,
  ENQUIRY_STATUS.NEEDS_INFORMATION,
  ENQUIRY_STATUS.READY_FOR_QUOTATION,
  ENQUIRY_STATUS.ON_HOLD,
]);

export const PENDING_DOCUMENT_STATUSES = new Set([
  DOCUMENT_STATUS.UPLOAD_PENDING,
  DOCUMENT_STATUS.PROCESSING,
  DOCUMENT_STATUS.UNDER_REVIEW,
  DOCUMENT_STATUS.QUARANTINED,
]);

export const VERIFIED_HS_STATUSES = new Set([
  HS_REVIEW_STATUS.REVIEWED,
  HS_REVIEW_STATUS.VERIFIED,
]);

/**
 * Parse a non-negative finite monetary value, rounded deterministically to 2 decimals.
 * Rejects booleans, empty strings, NaN, Infinity, and negative values.
 */
export function parseValidAmount(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

/**
 * Group record monetary amounts strictly by ISO currency without cross-currency mixing or conversion.
 */
export function aggregateAmountsByCurrency(
  records = [],
  { amountKey = 'totalAmount', currencyKey = 'currency', includeRecord = null } = {}
) {
  const buckets = new Map();
  let includedCount = 0;
  let redactedCount = 0;
  let missingCurrencyCount = 0;
  let invalidAmountCount = 0;

  for (const record of Array.isArray(records) ? records : []) {
    if (!record || (includeRecord && !includeRecord(record))) continue;

    if (record.financialsRedacted) {
      redactedCount += 1;
      continue;
    }

    const currency = normalizeCurrencyCode(record[currencyKey]);
    if (!currency) {
      missingCurrencyCount += 1;
      continue;
    }

    const amount = parseValidAmount(record[amountKey]);
    if (amount === null) {
      invalidAmountCount += 1;
      continue;
    }

    const cents = Math.round(amount * 100);
    const current = buckets.get(currency) || { currency, cents: 0, count: 0 };
    current.cents += cents;
    current.count += 1;
    buckets.set(currency, current);
    includedCount += 1;
  }

  const totalsByCurrency = Array.from(buckets.values())
    .sort((a, b) => b.count - a.count || a.currency.localeCompare(b.currency))
    .map((entry) => {
      const total = Number((entry.cents / 100).toFixed(2));
      return {
        currency: entry.currency,
        total,
        count: entry.count,
        formatted: formatCurrency(total, entry.currency),
      };
    });

  return {
    totalsByCurrency,
    currencies: totalsByCurrency.map((item) => item.currency),
    includedCount,
    redactedCount,
    missingCurrencyCount,
    invalidAmountCount,
  };
}

/**
 * Build currency-isolated time series buckets from non-cancelled orders.
 * Never merges different currencies into a single numerical series.
 */
export function buildOrderTrendSeriesByCurrency(orders = [], period = '6M', now = new Date()) {
  const daysCutoff = { '7D': 7, '30D': 30, '6M': 180, '1Y': 365 }[period] || 180;
  const cutoff = new Date(now.getTime() - daysCutoff * 86400 * 1000);

  const sorted = [...(Array.isArray(orders) ? orders : [])]
    .filter((o) => {
      const st = o?.orderStatus || o?.status;
      return st !== ORDER_STATUS.CANCELLED;
    })
    .sort((a, b) => new Date(a?.createdAt || 0).getTime() - new Date(b?.createdAt || 0).getTime());

  const byCurrency = new Map();
  let excludedInvalidCount = 0;

  for (const order of sorted) {
    const dt = new Date(order.createdAt);
    if (Number.isNaN(dt.getTime()) || dt < cutoff) continue;
    if (order.financialsRedacted) continue;

    const currency = normalizeCurrencyCode(order.currency);
    const amount = parseValidAmount(order.totalAmount);
    if (!currency || amount === null) {
      excludedInvalidCount += 1;
      continue;
    }

    const label =
      period === '7D' || period === '30D'
        ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        : dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });

    if (!byCurrency.has(currency)) {
      byCurrency.set(currency, new Map());
    }
    const buckets = byCurrency.get(currency);
    const current = buckets.get(label) || { label, exportCents: 0, orderCount: 0 };
    current.exportCents += Math.round(amount * 100);
    current.orderCount += 1;
    buckets.set(label, current);
  }

  const seriesByCurrency = {};
  const counts = [];
  for (const [currency, buckets] of byCurrency.entries()) {
    const points = Array.from(buckets.values()).map((b) => ({
      label: b.label,
      exportValue: Number((b.exportCents / 100).toFixed(2)),
      orderCount: b.orderCount,
    }));
    const totalCount = points.reduce((sum, p) => sum + p.orderCount, 0);
    seriesByCurrency[currency] = points;
    counts.push({ currency, totalCount });
  }

  const currencies = counts
    .sort((a, b) => b.totalCount - a.totalCount || a.currency.localeCompare(b.currency))
    .map((item) => item.currency);

  return {
    currencies,
    seriesByCurrency,
    excludedInvalidCount,
  };
}

/**
 * Compact axis formatter honoring the selected currency symbol without hardcoding USD/$ for other currencies.
 */
export function formatCompactCurrencyAxis(value, currency) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  const code = normalizeCurrencyCode(currency);
  if (!code) return String(num);
  try {
    return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency: code,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(num);
  } catch {
    return `${code} ${num}`;
  }
}

export function classifyOrderPipeline(orders = []) {
  const counts = {
    pending: 0,
    inExecution: 0,
    active: 0,
    completed: 0,
    cancelled: 0,
  };
  const pendingOrders = [];
  const activeOrders = [];
  const completedOrders = [];

  for (const o of Array.isArray(orders) ? orders : []) {
    const st = o?.orderStatus || o?.status || ORDER_STATUS.DRAFT;
    if (st === ORDER_STATUS.CANCELLED) {
      counts.cancelled += 1;
      continue;
    }
    if (st === ORDER_STATUS.COMPLETED) {
      counts.completed += 1;
      completedOrders.push(o);
      continue;
    }
    counts.active += 1;
    activeOrders.push(o);
    if (PENDING_ORDER_STATUSES.has(st)) {
      counts.pending += 1;
      pendingOrders.push(o);
    } else if (EXECUTION_ORDER_STATUSES.has(st)) {
      counts.inExecution += 1;
    }
  }

  return { counts, pendingOrders, activeOrders, completedOrders };
}

export function classifyShipmentPipeline(shipments = []) {
  const counts = {
    inTransit: 0,
    atPort: 0,
    delivered: 0,
    pending: 0,
    cancelled: 0,
    active: 0,
  };
  const activeShipments = [];

  for (const s of Array.isArray(shipments) ? shipments : []) {
    const st = s?.shipmentStatus || s?.status || SHIPMENT_STATUS.DRAFT;
    if (st === SHIPMENT_STATUS.CANCELLED) {
      counts.cancelled += 1;
      continue;
    }
    if (DELIVERED_SHIPMENT_STATUSES.has(st)) {
      counts.delivered += 1;
      continue;
    }
    counts.active += 1;
    activeShipments.push(s);
    if (st === SHIPMENT_STATUS.IN_TRANSIT || st === SHIPMENT_STATUS.DISPATCHED) {
      counts.inTransit += 1;
    } else if (st === SHIPMENT_STATUS.ARRIVED || st === SHIPMENT_STATUS.CUSTOMS_PROCESSING) {
      counts.atPort += 1;
    } else {
      counts.pending += 1;
    }
  }

  return { counts, activeShipments };
}

export function classifyQuotationPipeline(quotations = []) {
  const openQuotations = [];
  const reviewQuotations = [];
  let rejectedOrExpired = 0;
  let acceptedOrConverted = 0;

  for (const q of Array.isArray(quotations) ? quotations : []) {
    const st = q?.status || QUOTATION_STATUS.DRAFT;
    if (PENDING_QUOTATION_STATUSES.has(st)) {
      openQuotations.push(q);
      if (REVIEW_QUOTATION_STATUSES.has(st)) {
        reviewQuotations.push(q);
      }
    } else if (st === QUOTATION_STATUS.REJECTED || st === QUOTATION_STATUS.EXPIRED) {
      rejectedOrExpired += 1;
    } else if (st === QUOTATION_STATUS.ACCEPTED || st === QUOTATION_STATUS.CONVERTED_TO_ORDER) {
      acceptedOrConverted += 1;
    }
  }

  return { openQuotations, reviewQuotations, rejectedOrExpired, acceptedOrConverted };
}

export function classifyEnquiryPipeline(enquiries = []) {
  const outstandingEnquiries = [];
  let resolvedOrClosed = 0;

  for (const e of Array.isArray(enquiries) ? enquiries : []) {
    const st = e?.status || ENQUIRY_STATUS.NEW;
    if (OUTSTANDING_ENQUIRY_STATUSES.has(st)) {
      outstandingEnquiries.push(e);
    } else {
      resolvedOrClosed += 1;
    }
  }

  return { outstandingEnquiries, resolvedOrClosed };
}
