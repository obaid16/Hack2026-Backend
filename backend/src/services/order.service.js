import Decimal from 'decimal.js';
import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { DOMAIN_EVENT_TYPES } from '../constants/automation.js';
import { publishDomainEvent } from '../events/domainEvents.js';
import { PERMISSIONS } from '../constants/roles.js';
import { ORDER_STATUS } from '../constants/statuses.js';
import { orderRepository } from '../repositories/order.repository.js';
import { quotationRepository } from '../repositories/quotation.repository.js';
import { shipmentRepository } from '../repositories/shipment.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { verifyAndEnrichProductItems, verifyBuyerInCompany } from '../utils/companyRefs.js';
import { buildSearchRegex } from '../utils/entityLookup.js';
import { calculateDocumentFinancials } from '../utils/money.js';
import { generateBusinessNumber } from '../utils/numberGenerator.js';
import { parsePagination } from '../utils/pagination.js';
import { auditService } from './audit.service.js';
import { staleValidationService } from './validation/staleValidation.service.js';

const ORDER_TRANSITIONS = Object.freeze({
  [ORDER_STATUS.DRAFT]: [
    ORDER_STATUS.PO_RECEIVED,
    ORDER_STATUS.UNDER_REVIEW,
    ORDER_STATUS.NEEDS_CLARIFICATION,
    ORDER_STATUS.CANCELLED
  ],
  [ORDER_STATUS.PO_RECEIVED]: [
    ORDER_STATUS.UNDER_REVIEW,
    ORDER_STATUS.NEEDS_CLARIFICATION,
    ORDER_STATUS.CANCELLED
  ],
  [ORDER_STATUS.UNDER_REVIEW]: [ORDER_STATUS.NEEDS_CLARIFICATION, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.NEEDS_CLARIFICATION]: [ORDER_STATUS.UNDER_REVIEW, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.CONFIRMED]: [
    ORDER_STATUS.PROCUREMENT,
    ORDER_STATUS.READY_FOR_SHIPMENT,
    ORDER_STATUS.CANCELLED
  ],
  [ORDER_STATUS.PROCUREMENT]: [ORDER_STATUS.READY_FOR_SHIPMENT, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.READY_FOR_SHIPMENT]: [
    ORDER_STATUS.PARTIALLY_SHIPPED,
    ORDER_STATUS.SHIPPED,
    ORDER_STATUS.CANCELLED
  ],
  [ORDER_STATUS.PARTIALLY_SHIPPED]: [ORDER_STATUS.SHIPPED, ORDER_STATUS.COMPLETED],
  [ORDER_STATUS.SHIPPED]: [ORDER_STATUS.COMPLETED],
  [ORDER_STATUS.COMPLETED]: [],
  [ORDER_STATUS.CANCELLED]: []
});

const CONFIRMABLE_ORDER_STATUSES = new Set([
  ORDER_STATUS.DRAFT,
  ORDER_STATUS.PO_RECEIVED,
  ORDER_STATUS.UNDER_REVIEW,
  ORDER_STATUS.NEEDS_CLARIFICATION
]);

function normalizeItemKey(item) {
  if (item.productId) return `pid:${String(item.productId)}`;
  if (item.sku) return `sku:${String(item.sku).trim().toUpperCase()}`;
  return `name:${String(item.productName || '').trim().toLowerCase()}`;
}

class OrderService {
  redactFinancialsIfUnauthorized(orderDoc, permissions) {
    const obj = typeof orderDoc.toJSON === 'function' ? orderDoc.toJSON() : { ...orderDoc };
    if (permissions?.has(PERMISSIONS.ORDERS_VIEW_FINANCIAL)) {
      return obj;
    }

    const redactedLineItems = (obj.lineItems || []).map((item) => {
      const copy = { ...item };
      delete copy.unitPrice;
      delete copy.discountValue;
      delete copy.discountAmount;
      delete copy.lineTotal;
      return copy;
    });

    delete obj.subtotal;
    delete obj.discount;
    delete obj.additionalCharges;
    delete obj.additionalChargesTotal;
    delete obj.tax;
    delete obj.totalAmount;
    obj.lineItems = redactedLineItems;
    obj.financialsRedacted = true;
    return obj;
  }

  async createOrder({ companyId, userId, payload, requestMeta = {} }) {
    await verifyBuyerInCompany(companyId, payload.buyerId);

    if (payload.quotationId) {
      const quotation = await quotationRepository.findByIdForCompany(payload.quotationId, companyId);
      if (!quotation) {
        throw ApiError.unprocessable(
          'Referenced quotation does not exist in this company',
          'INVALID_QUOTATION_REFERENCE'
        );
      }
    }

    const enrichedItems = await verifyAndEnrichProductItems(companyId, payload.lineItems);
    const financials = calculateDocumentFinancials({
      lineItems: enrichedItems,
      discount: payload.discount,
      additionalCharges: payload.additionalCharges,
      tax: payload.tax
    });

    const orderNumber =
      payload.orderNumber || (await generateBusinessNumber({ companyId, prefix: 'ORD' }));

    const initialStatus = payload.purchaseOrderNumber
      ? ORDER_STATUS.PO_RECEIVED
      : ORDER_STATUS.DRAFT;

    const order = await orderRepository.create({
      companyId,
      orderNumber,
      buyerId: payload.buyerId,
      quotationId: payload.quotationId || null,
      purchaseOrderNumber: payload.purchaseOrderNumber || '',
      purchaseOrderDate: payload.purchaseOrderDate || null,
      purchaseOrderFileId: payload.purchaseOrderFileId || null,
      products: financials.lineItems.map((li) => ({
        productId: li.productId,
        productName: li.productName,
        sku: li.sku,
        quantity: li.quantity,
        unitOfMeasurement: li.unitOfMeasurement
      })),
      ...financials,
      currency: payload.currency,
      incoterm: payload.incoterm || 'FOB',
      paymentTerms: payload.paymentTerms || '',
      deliveryTerms: payload.deliveryTerms || '',
      requestedDeliveryDate: payload.requestedDeliveryDate || null,
      orderStatus: initialStatus,
      notes: payload.notes || '',
      history: [
        {
          action: 'CREATED',
          fromStatus: null,
          toStatus: initialStatus,
          changedBy: userId,
          changedAt: new Date(),
          note: 'Order created'
        }
      ],
      createdBy: userId,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.ORDER_CREATED,
      resourceType: 'Order',
      resourceId: order._id,
      metadata: {
        ...requestMeta,
        orderNumber: order.orderNumber,
        totalAmount: order.totalAmount,
        currency: order.currency
      }
    });

    return order;
  }

  async listOrders({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = {};

    if (query.orderStatus) filter.orderStatus = query.orderStatus;
    if (query.buyerId) filter.buyerId = query.buyerId;
    if (query.quotationId) filter.quotationId = query.quotationId;
    if (query.search) {
      const regex = buildSearchRegex(query.search);
      filter.$or = [
        { orderNumber: regex },
        { purchaseOrderNumber: regex },
        { 'products.productName': regex }
      ];
    }

    return orderRepository.findPaginatedForCompany(companyId, {
      filter,
      page,
      limit,
      sort: { createdAt: -1 },
      populate: [
        { path: 'buyerId', select: 'buyerName companyName country' },
        { path: 'quotationId', select: 'quotationNumber version status' }
      ]
    });
  }

  async getOrderById({ companyId, orderId }) {
    const order = await orderRepository.findByIdForCompany(orderId, companyId, {
      populate: [
        { path: 'buyerId', select: 'buyerName companyName email country' },
        { path: 'quotationId', select: 'quotationNumber version status totalAmount currency' }
      ]
    });
    if (!order) {
      throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
    }
    return order;
  }

  async updateOrder({ companyId, orderId, userId, updates, requestMeta = {} }) {
    const existing = await orderRepository.findByIdForCompany(orderId, companyId);
    if (!existing) {
      throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
    }

    const nextUpdates = { updatedBy: userId };
    const scalarFields = [
      'purchaseOrderNumber',
      'purchaseOrderDate',
      'purchaseOrderFileId',
      'incoterm',
      'paymentTerms',
      'deliveryTerms',
      'requestedDeliveryDate',
      'notes'
    ];
    for (const f of scalarFields) {
      if (updates[f] !== undefined) nextUpdates[f] = updates[f];
    }

    if (updates.currency && updates.currency !== existing.currency) {
      throw ApiError.unprocessable(
        'Order currency cannot be changed after creation',
        'CURRENCY_IMMUTABLE'
      );
    }

    if (
      updates.lineItems !== undefined ||
      updates.discount !== undefined ||
      updates.additionalCharges !== undefined ||
      updates.tax !== undefined
    ) {
      if ([ORDER_STATUS.CONFIRMED, ORDER_STATUS.SHIPPED, ORDER_STATUS.COMPLETED].includes(existing.orderStatus)) {
        throw ApiError.unprocessable(
          `Cannot modify financial line items when order is ${existing.orderStatus}`,
          'ORDER_LOCKED'
        );
      }
      const sourceItems = updates.lineItems || existing.lineItems.map((li) => li.toObject());
      const enrichedItems = await verifyAndEnrichProductItems(companyId, sourceItems);
      const financials = calculateDocumentFinancials({
        lineItems: enrichedItems,
        discount: updates.discount !== undefined ? updates.discount : existing.discount,
        additionalCharges:
          updates.additionalCharges !== undefined
            ? updates.additionalCharges
            : existing.additionalCharges,
        tax: updates.tax !== undefined ? updates.tax : existing.tax
      });
      Object.assign(nextUpdates, financials);
      nextUpdates.products = financials.lineItems.map((li) => ({
        productId: li.productId,
        productName: li.productName,
        sku: li.sku,
        quantity: li.quantity,
        unitOfMeasurement: li.unitOfMeasurement
      }));
    }

    const history = [...(existing.history || [])];
    if (updates.orderStatus && updates.orderStatus !== existing.orderStatus) {
      if (updates.orderStatus === ORDER_STATUS.CONFIRMED) {
        throw ApiError.unprocessable(
          'Use POST /api/v1/orders/:id/confirm to confirm an order',
          'USE_CONFIRM_ENDPOINT'
        );
      }
      const allowed = ORDER_TRANSITIONS[existing.orderStatus] || [];
      if (!allowed.includes(updates.orderStatus)) {
        throw ApiError.unprocessable(
          `Invalid order status transition from ${existing.orderStatus} to ${updates.orderStatus}`,
          'INVALID_STATUS_TRANSITION'
        );
      }
      nextUpdates.orderStatus = updates.orderStatus;
      history.push({
        action: 'STATUS_CHANGED',
        fromStatus: existing.orderStatus,
        toStatus: updates.orderStatus,
        changedBy: userId,
        changedAt: new Date(),
        note: updates.notes || ''
      });
    } else {
      history.push({
        action: 'UPDATED',
        fromStatus: existing.orderStatus,
        toStatus: existing.orderStatus,
        changedBy: userId,
        changedAt: new Date(),
        note: `Updated fields: ${Object.keys(updates).join(', ')}`
      });
    }
    nextUpdates.history = history;

    const updated = await orderRepository.updateByIdForCompany(orderId, companyId, nextUpdates);

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.ORDER_UPDATED,
      resourceType: 'Order',
      resourceId: orderId,
      metadata: {
        ...requestMeta,
        orderNumber: updated.orderNumber,
        orderStatus: updated.orderStatus,
        updatedFields: Object.keys(updates)
      }
    });

    await staleValidationService.markStaleForEntity({
      companyId,
      entityType: 'ORDER',
      entityId: orderId,
      reason: `Order ${updated.orderNumber} updated`
    });

    return updated;
  }

  /**
   * Deterministically compares buyer PO data against the linked Quotation without
   * overwriting the accepted quotation or order's quotation snapshot.
   */
  async comparePurchaseOrder({ companyId, orderId, userId, poPayload = {}, requestMeta = {} }) {
    const order = await orderRepository.findByIdForCompany(orderId, companyId);
    if (!order) {
      throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
    }

    if (!order.quotationId) {
      throw ApiError.unprocessable(
        'Order must be linked to a quotation to perform PO vs Quotation comparison',
        'QUOTATION_LINK_REQUIRED'
      );
    }

    const quotation = await quotationRepository.findByIdForCompany(order.quotationId, companyId);
    if (!quotation) {
      throw ApiError.notFound('Linked quotation not found', 'QUOTATION_NOT_FOUND');
    }

    const discrepancies = [];

    const poCurrency = (poPayload.currency || order.currency).toUpperCase();
    if (poCurrency !== quotation.currency) {
      discrepancies.push({
        field: 'currency',
        category: 'CURRENCY',
        severity: 'ERROR',
        quotationValue: quotation.currency,
        purchaseOrderValue: poCurrency,
        message: `Currency mismatch: quotation specifies ${quotation.currency}, PO specifies ${poCurrency}`
      });
    }

    const poIncoterm = (poPayload.incoterm || order.incoterm || '').toUpperCase();
    if (poIncoterm && quotation.incoterm && poIncoterm !== quotation.incoterm) {
      discrepancies.push({
        field: 'incoterm',
        category: 'INCOTERM',
        severity: 'ERROR',
        quotationValue: quotation.incoterm,
        purchaseOrderValue: poIncoterm,
        message: `Incoterm mismatch: quotation specifies ${quotation.incoterm}, PO specifies ${poIncoterm}`
      });
    }

    const poDeliveryDate = poPayload.requestedDeliveryDate || order.requestedDeliveryDate;
    if (poDeliveryDate && quotation.validUntil && new Date(poDeliveryDate) < new Date(quotation.quotationDate)) {
      discrepancies.push({
        field: 'requestedDeliveryDate',
        category: 'DELIVERY_DATE',
        severity: 'WARNING',
        quotationValue: quotation.quotationDate,
        purchaseOrderValue: poDeliveryDate,
        message: 'PO requested delivery date precedes quotation issue date'
      });
    }

    if (
      poPayload.expectedDeliveryReferenceDate &&
      poDeliveryDate &&
      new Date(poDeliveryDate).toISOString().slice(0, 10) !==
        new Date(poPayload.expectedDeliveryReferenceDate).toISOString().slice(0, 10)
    ) {
      discrepancies.push({
        field: 'requestedDeliveryDate',
        category: 'DELIVERY_DATE',
        severity: 'WARNING',
        quotationValue: poPayload.expectedDeliveryReferenceDate,
        purchaseOrderValue: poDeliveryDate,
        message: 'PO delivery date differs from agreed delivery reference date'
      });
    }

    // Compare line items deterministically
    const quoteItems = quotation.lineItems || [];
    const poItems = poPayload.lineItems && poPayload.lineItems.length > 0
      ? poPayload.lineItems
      : order.lineItems.map((li) => li.toObject());

    const quoteMap = new Map(quoteItems.map((qi) => [normalizeItemKey(qi), qi]));
    const poMap = new Map(poItems.map((pi) => [normalizeItemKey(pi), pi]));

    for (const [key, qItem] of quoteMap.entries()) {
      const pItem = poMap.get(key);
      if (!pItem) {
        discrepancies.push({
          field: `lineItems[${qItem.productName}]`,
          category: 'PRODUCT',
          severity: 'ERROR',
          quotationValue: qItem.productName,
          purchaseOrderValue: null,
          message: `Product "${qItem.productName}" from quotation is missing in PO`
        });
        continue;
      }

      const qQty = new Decimal(qItem.quantity);
      const pQty = new Decimal(pItem.quantity);
      if (!qQty.eq(pQty)) {
        discrepancies.push({
          field: `lineItems[${qItem.productName}].quantity`,
          category: 'QUANTITY',
          severity: 'ERROR',
          quotationValue: qItem.quantity,
          purchaseOrderValue: pItem.quantity,
          message: `Quantity mismatch for "${qItem.productName}": quotation=${qItem.quantity}, PO=${pItem.quantity}`
        });
      }

      const qPrice = new Decimal(qItem.unitPrice);
      const pPrice = new Decimal(pItem.unitPrice);
      if (!qPrice.eq(pPrice)) {
        discrepancies.push({
          field: `lineItems[${qItem.productName}].unitPrice`,
          category: 'PRICE',
          severity: 'ERROR',
          quotationValue: qItem.unitPrice,
          purchaseOrderValue: pItem.unitPrice,
          message: `Unit price mismatch for "${qItem.productName}": quotation=${qItem.unitPrice}, PO=${pItem.unitPrice}`
        });
      }
    }

    for (const [key, pItem] of poMap.entries()) {
      if (!quoteMap.has(key)) {
        discrepancies.push({
          field: `lineItems[${pItem.productName}]`,
          category: 'PRODUCT',
          severity: 'ERROR',
          quotationValue: null,
          purchaseOrderValue: pItem.productName,
          message: `Product "${pItem.productName}" in PO is not present in linked quotation`
        });
      }
    }

    // Compare total amount
    const poTotalDec =
      poPayload.totalAmount !== undefined
        ? new Decimal(poPayload.totalAmount)
        : poItems.reduce(
            (acc, item) => acc.plus(new Decimal(item.quantity).times(new Decimal(item.unitPrice))),
            new Decimal(0)
          );
    const quoteTotalDec = new Decimal(quotation.totalAmount);

    if (!poPayload.lineItems && poPayload.totalAmount === undefined) {
      if (!new Decimal(order.totalAmount).eq(quoteTotalDec)) {
        discrepancies.push({
          field: 'totalAmount',
          category: 'PRICE',
          severity: 'ERROR',
          quotationValue: quotation.totalAmount,
          purchaseOrderValue: order.totalAmount,
          message: `Total amount mismatch: quotation=${quotation.totalAmount}, PO=${order.totalAmount}`
        });
      }
    } else if (!poTotalDec.toDecimalPlaces(2).eq(quoteTotalDec.toDecimalPlaces(2))) {
      discrepancies.push({
        field: 'totalAmount',
        category: 'PRICE',
        severity: 'ERROR',
        quotationValue: quotation.totalAmount,
        purchaseOrderValue: Number(poTotalDec.toDecimalPlaces(2).toFixed(2)),
        message: `Total amount mismatch: quotation=${quotation.totalAmount}, PO=${poTotalDec.toDecimalPlaces(2).toFixed(2)}`
      });
    }

    const matched = discrepancies.filter((d) => d.severity === 'ERROR').length === 0;
    const summary = matched
      ? 'PO matches linked quotation with no blocking discrepancies'
      : `Found ${discrepancies.length} discrepancy item(s) between PO and quotation`;

    const comparisonResult = {
      comparedAt: new Date(),
      comparedBy: userId,
      matched,
      summary,
      discrepancies
    };

    const nextStatus =
      !matched &&
      [ORDER_STATUS.DRAFT, ORDER_STATUS.PO_RECEIVED, ORDER_STATUS.UNDER_REVIEW].includes(
        order.orderStatus
      )
        ? ORDER_STATUS.NEEDS_CLARIFICATION
        : order.orderStatus;

    const updatedOrder = await orderRepository.updateByIdForCompany(orderId, companyId, {
      purchaseOrderNumber: poPayload.purchaseOrderNumber || order.purchaseOrderNumber,
      purchaseOrderDate: poPayload.purchaseOrderDate || order.purchaseOrderDate,
      poComparisonResult: comparisonResult,
      orderStatus: nextStatus,
      updatedBy: userId,
      history: [
        ...(order.history || []),
        {
          action: 'PO_COMPARISON_COMPLETED',
          fromStatus: order.orderStatus,
          toStatus: nextStatus,
          changedBy: userId,
          changedAt: new Date(),
          note: summary
        }
      ]
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.PO_COMPARISON_COMPLETED,
      resourceType: 'Order',
      resourceId: orderId,
      metadata: {
        ...requestMeta,
        orderNumber: order.orderNumber,
        quotationId: String(quotation._id),
        matched,
        discrepancyCount: discrepancies.length
      }
    });

    return {
      order: updatedOrder,
      comparisonResult
    };
  }

  async confirmOrder({ companyId, orderId, userId, note = '', requestMeta = {} }) {
    const order = await orderRepository.findByIdForCompany(orderId, companyId);
    if (!order) {
      throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
    }

    if (!CONFIRMABLE_ORDER_STATUSES.has(order.orderStatus)) {
      throw ApiError.unprocessable(
        `Order in status ${order.orderStatus} cannot be confirmed`,
        'ORDER_NOT_CONFIRMABLE'
      );
    }

    const updated = await orderRepository.updateByIdForCompany(orderId, companyId, {
      orderStatus: ORDER_STATUS.CONFIRMED,
      confirmedDate: new Date(),
      updatedBy: userId,
      history: [
        ...(order.history || []),
        {
          action: 'ORDER_CONFIRMED',
          fromStatus: order.orderStatus,
          toStatus: ORDER_STATUS.CONFIRMED,
          changedBy: userId,
          changedAt: new Date(),
          note: note || 'Order confirmed'
        }
      ]
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.ORDER_CONFIRMED,
      resourceType: 'Order',
      resourceId: orderId,
      metadata: {
        ...requestMeta,
        orderNumber: updated.orderNumber
      }
    });

    await staleValidationService.markStaleForEntity({
      companyId,
      entityType: 'ORDER',
      entityId: orderId,
      reason: `Order ${updated.orderNumber} confirmed`
    });

    await publishDomainEvent({
      companyId,
      eventType: DOMAIN_EVENT_TYPES.ORDER_CONFIRMED,
      resourceType: 'Order',
      resourceId: updated._id,
      actorId: userId,
      payload: {
        orderNumber: updated.orderNumber,
        totalAmount: updated.totalAmount,
        currency: updated.currency,
        buyerId: String(updated.buyerId)
      },
      idempotencyKey: `order.confirmed:${updated._id}`
    });

    return updated;
  }

  async getOrderShipments({ companyId, orderId, query = {} }) {
    await this.getOrderById({ companyId, orderId });
    const { page, limit } = parsePagination(query);

    return shipmentRepository.findPaginatedForCompany(companyId, {
      filter: { orderId },
      page,
      limit,
      sort: { createdAt: -1 }
    });
  }

  async deleteOrder({ companyId, orderId, userId, requestMeta = {} }) {
    const order = await orderRepository.findByIdForCompany(orderId, companyId);
    if (!order) {
      throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
    }

    if ([ORDER_STATUS.SHIPPED, ORDER_STATUS.COMPLETED].includes(order.orderStatus)) {
      throw ApiError.unprocessable(
        `Cannot delete an order in status ${order.orderStatus}`,
        'ORDER_NOT_DELETABLE'
      );
    }

    await orderRepository.updateByIdForCompany(orderId, companyId, {
      deletedAt: new Date(),
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.ORDER_DELETED,
      resourceType: 'Order',
      resourceId: orderId,
      metadata: { ...requestMeta, orderNumber: order.orderNumber }
    });
  }
}

export const orderService = new OrderService();
