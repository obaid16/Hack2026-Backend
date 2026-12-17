import crypto from 'node:crypto';
import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { DOMAIN_EVENT_TYPES } from '../constants/automation.js';
import { publishDomainEvent } from '../events/domainEvents.js';
import { PERMISSIONS } from '../constants/roles.js';
import { ENQUIRY_STATUS, ORDER_STATUS, QUOTATION_STATUS } from '../constants/statuses.js';
import { orderRepository } from '../repositories/order.repository.js';
import { quotationRepository } from '../repositories/quotation.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { verifyAndEnrichProductItems, verifyBuyerInCompany } from '../utils/companyRefs.js';
import { buildSearchRegex } from '../utils/entityLookup.js';
import { calculateDocumentFinancials } from '../utils/money.js';
import { generateBusinessNumber } from '../utils/numberGenerator.js';
import { parsePagination } from '../utils/pagination.js';
import { runInTransaction } from '../utils/transaction.js';
import { auditService } from './audit.service.js';
import { enquiryRepository } from '../repositories/enquiry.repository.js';

const QUOTATION_TRANSITIONS = Object.freeze({
  [QUOTATION_STATUS.DRAFT]: [QUOTATION_STATUS.UNDER_REVIEW, QUOTATION_STATUS.EXPIRED],
  [QUOTATION_STATUS.UNDER_REVIEW]: [QUOTATION_STATUS.DRAFT, QUOTATION_STATUS.EXPIRED],
  [QUOTATION_STATUS.APPROVED]: [QUOTATION_STATUS.SENT, QUOTATION_STATUS.EXPIRED],
  [QUOTATION_STATUS.SENT]: [
    QUOTATION_STATUS.ACCEPTED,
    QUOTATION_STATUS.REJECTED,
    QUOTATION_STATUS.EXPIRED
  ],
  [QUOTATION_STATUS.ACCEPTED]: [QUOTATION_STATUS.EXPIRED],
  [QUOTATION_STATUS.REJECTED]: [],
  [QUOTATION_STATUS.EXPIRED]: [],
  [QUOTATION_STATUS.CONVERTED_TO_ORDER]: []
});

const MUTABLE_IN_PLACE_STATUSES = new Set([
  QUOTATION_STATUS.DRAFT,
  QUOTATION_STATUS.UNDER_REVIEW
]);

class QuotationService {
  redactFinancialsIfUnauthorized(quotationDoc, permissions) {
    const obj = typeof quotationDoc.toJSON === 'function' ? quotationDoc.toJSON() : { ...quotationDoc };
    if (permissions?.has(PERMISSIONS.QUOTATIONS_VIEW_FINANCIAL)) {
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

  async createQuotation({ companyId, userId, payload, requestMeta = {} }) {
    await verifyBuyerInCompany(companyId, payload.buyerId);

    if (payload.enquiryId) {
      const enquiry = await enquiryRepository.findByIdForCompany(payload.enquiryId, companyId);
      if (!enquiry) {
        throw ApiError.unprocessable(
          'Referenced enquiry does not exist in this company',
          'INVALID_ENQUIRY_REFERENCE'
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

    const quotationNumber =
      payload.quotationNumber ||
      (await generateBusinessNumber({ companyId, prefix: 'QT' }));

    const quotation = await quotationRepository.create({
      companyId,
      quotationNumber,
      quotationGroupId: crypto.randomUUID(),
      enquiryId: payload.enquiryId || null,
      buyerId: payload.buyerId,
      quotationDate: payload.quotationDate || new Date(),
      validUntil: payload.validUntil,
      currency: payload.currency,
      products: financials.lineItems.map((li) => ({
        productId: li.productId,
        productName: li.productName,
        sku: li.sku,
        quantity: li.quantity,
        unitOfMeasurement: li.unitOfMeasurement
      })),
      ...financials,
      incoterm: payload.incoterm || 'FOB',
      paymentTerms: payload.paymentTerms || '',
      deliveryTerms: payload.deliveryTerms || '',
      shippingTerms: payload.shippingTerms || '',
      notes: payload.notes || '',
      status: QUOTATION_STATUS.DRAFT,
      version: 1,
      isLatestVersion: true,
      history: [
        {
          action: 'CREATED',
          fromStatus: null,
          toStatus: QUOTATION_STATUS.DRAFT,
          changedBy: userId,
          changedAt: new Date(),
          note: 'Quotation v1 created'
        }
      ],
      createdBy: userId,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.QUOTATION_CREATED,
      resourceType: 'Quotation',
      resourceId: quotation._id,
      metadata: {
        ...requestMeta,
        quotationNumber: quotation.quotationNumber,
        version: quotation.version,
        totalAmount: quotation.totalAmount,
        currency: quotation.currency
      }
    });

    await publishDomainEvent({
      companyId,
      eventType: DOMAIN_EVENT_TYPES.QUOTATION_CREATED,
      resourceType: 'Quotation',
      resourceId: quotation._id,
      actorId: userId,
      payload: {
        quotationNumber: quotation.quotationNumber,
        totalAmount: quotation.totalAmount,
        currency: quotation.currency
      },
      idempotencyKey: `quotation.created:${quotation._id}`
    });

    return quotation;
  }

  async listQuotations({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = {};

    if (query.status) filter.status = query.status;
    if (query.buyerId) filter.buyerId = query.buyerId;
    if (query.enquiryId) filter.enquiryId = query.enquiryId;
    if (query.latestOnly === 'true') filter.isLatestVersion = true;
    if (query.search) {
      const regex = buildSearchRegex(query.search);
      filter.$or = [
        { quotationNumber: regex },
        { incoterm: regex },
        { 'products.productName': regex }
      ];
    }

    return quotationRepository.findPaginatedForCompany(companyId, {
      filter,
      page,
      limit,
      sort: { createdAt: -1 },
      populate: [
        { path: 'buyerId', select: 'buyerName companyName country' },
        { path: 'enquiryId', select: 'enquiryNumber status' }
      ]
    });
  }

  async getQuotationById({ companyId, quotationId }) {
    const quotation = await quotationRepository.findByIdForCompany(quotationId, companyId, {
      populate: [
        { path: 'buyerId', select: 'buyerName companyName email country' },
        { path: 'enquiryId', select: 'enquiryNumber status' }
      ]
    });
    if (!quotation) {
      throw ApiError.notFound('Quotation not found', 'QUOTATION_NOT_FOUND');
    }
    return quotation;
  }

  async updateQuotation({ companyId, quotationId, userId, updates, requestMeta = {} }) {
    const existing = await quotationRepository.findByIdForCompany(quotationId, companyId);
    if (!existing) {
      throw ApiError.notFound('Quotation not found', 'QUOTATION_NOT_FOUND');
    }

    if (updates.currency && updates.currency !== existing.currency && !updates.createNewVersion) {
      throw ApiError.unprocessable(
        'Currency cannot be silently changed on an existing quotation. Create a new version to change currency.',
        'CURRENCY_CHANGE_REQUIRES_VERSION'
      );
    }

    if (updates.createNewVersion) {
      return this._createNewVersion({ existing, companyId, userId, updates, requestMeta });
    }

    const hasFinancialOrTermEdits =
      updates.lineItems !== undefined ||
      updates.discount !== undefined ||
      updates.additionalCharges !== undefined ||
      updates.tax !== undefined ||
      updates.incoterm !== undefined ||
      updates.paymentTerms !== undefined ||
      updates.deliveryTerms !== undefined ||
      updates.shippingTerms !== undefined ||
      updates.validUntil !== undefined;

    if (hasFinancialOrTermEdits && !MUTABLE_IN_PLACE_STATUSES.has(existing.status)) {
      throw ApiError.unprocessable(
        `Quotation in status ${existing.status} cannot be edited in place. Pass createNewVersion: true to create a new version.`,
        'QUOTATION_IMMUTABLE'
      );
    }

    const nextUpdates = { updatedBy: userId };
    const scalarFields = ['validUntil', 'incoterm', 'paymentTerms', 'deliveryTerms', 'shippingTerms', 'notes'];
    for (const f of scalarFields) {
      if (updates[f] !== undefined) nextUpdates[f] = updates[f];
    }

    if (
      updates.lineItems !== undefined ||
      updates.discount !== undefined ||
      updates.additionalCharges !== undefined ||
      updates.tax !== undefined
    ) {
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
    if (updates.status && updates.status !== existing.status) {
      const allowed = QUOTATION_TRANSITIONS[existing.status] || [];
      if (!allowed.includes(updates.status)) {
        throw ApiError.unprocessable(
          `Invalid quotation status transition from ${existing.status} to ${updates.status}`,
          'INVALID_STATUS_TRANSITION'
        );
      }
      nextUpdates.status = updates.status;
      if (updates.status === QUOTATION_STATUS.SENT) nextUpdates.sentAt = new Date();
      if (updates.status === QUOTATION_STATUS.ACCEPTED) nextUpdates.acceptedAt = new Date();

      history.push({
        action: 'STATUS_CHANGED',
        fromStatus: existing.status,
        toStatus: updates.status,
        changedBy: userId,
        changedAt: new Date(),
        note: updates.notes || ''
      });
    } else {
      history.push({
        action: 'UPDATED',
        fromStatus: existing.status,
        toStatus: existing.status,
        changedBy: userId,
        changedAt: new Date(),
        note: 'Quotation updated'
      });
    }
    nextUpdates.history = history;

    const updated = await quotationRepository.updateByIdForCompany(
      quotationId,
      companyId,
      nextUpdates
    );

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.QUOTATION_UPDATED,
      resourceType: 'Quotation',
      resourceId: quotationId,
      metadata: {
        ...requestMeta,
        quotationNumber: updated.quotationNumber,
        version: updated.version,
        status: updated.status
      }
    });

    return updated;
  }

  async _createNewVersion({ existing, companyId, userId, updates, requestMeta }) {
    return runInTransaction(async (session) => {
      const versions = await quotationRepository.findVersionsByGroup(
        companyId,
        existing.quotationGroupId
      );
      const maxVersion = versions.reduce((max, q) => Math.max(max, q.version), existing.version);
      const nextVersion = maxVersion + 1;

      await quotationRepository.markPreviousVersionsNotLatest(
        companyId,
        existing.quotationGroupId,
        session
      );

      const sourceItems = updates.lineItems || existing.lineItems.map((li) => li.toObject());
      const enrichedItems = await verifyAndEnrichProductItems(companyId, sourceItems, { session });
      const financials = calculateDocumentFinancials({
        lineItems: enrichedItems,
        discount: updates.discount !== undefined ? updates.discount : existing.discount,
        additionalCharges:
          updates.additionalCharges !== undefined
            ? updates.additionalCharges
            : existing.additionalCharges,
        tax: updates.tax !== undefined ? updates.tax : existing.tax
      });

      const createdVersion = await quotationRepository.create(
        {
          companyId,
          quotationNumber: existing.quotationNumber,
          quotationGroupId: existing.quotationGroupId,
          enquiryId: existing.enquiryId,
          buyerId: existing.buyerId,
          quotationDate: new Date(),
          validUntil: updates.validUntil || existing.validUntil,
          currency: updates.currency || existing.currency,
          products: financials.lineItems.map((li) => ({
            productId: li.productId,
            productName: li.productName,
            sku: li.sku,
            quantity: li.quantity,
            unitOfMeasurement: li.unitOfMeasurement
          })),
          ...financials,
          incoterm: updates.incoterm || existing.incoterm,
          paymentTerms:
            updates.paymentTerms !== undefined ? updates.paymentTerms : existing.paymentTerms,
          deliveryTerms:
            updates.deliveryTerms !== undefined ? updates.deliveryTerms : existing.deliveryTerms,
          shippingTerms:
            updates.shippingTerms !== undefined ? updates.shippingTerms : existing.shippingTerms,
          notes: updates.notes !== undefined ? updates.notes : existing.notes,
          status: QUOTATION_STATUS.DRAFT,
          version: nextVersion,
          isLatestVersion: true,
          parentQuotationId: existing._id,
          history: [
            {
              action: 'VERSION_CREATED',
              fromStatus: existing.status,
              toStatus: QUOTATION_STATUS.DRAFT,
              changedBy: userId,
              changedAt: new Date(),
              note: `Created v${nextVersion} from v${existing.version}`
            }
          ],
          createdBy: userId,
          updatedBy: userId
        },
        session
      );

      await auditService.record(
        {
          companyId,
          userId,
          action: AUDIT_ACTIONS.QUOTATION_VERSION_CREATED,
          resourceType: 'Quotation',
          resourceId: createdVersion._id,
          metadata: {
            ...requestMeta,
            quotationNumber: createdVersion.quotationNumber,
            version: createdVersion.version,
            parentQuotationId: String(existing._id)
          }
        },
        session
      );

      return createdVersion;
    });
  }

  async approveQuotation({ companyId, quotationId, userId, comment = '', requestMeta = {} }) {
    const existing = await quotationRepository.findByIdForCompany(quotationId, companyId);
    if (!existing) {
      throw ApiError.notFound('Quotation not found', 'QUOTATION_NOT_FOUND');
    }

    if (![QUOTATION_STATUS.DRAFT, QUOTATION_STATUS.UNDER_REVIEW].includes(existing.status)) {
      throw ApiError.unprocessable(
        `Quotation in status ${existing.status} cannot be approved`,
        'QUOTATION_NOT_APPROVABLE'
      );
    }

    if (existing.validUntil <= new Date()) {
      throw ApiError.unprocessable(
        'Cannot approve an expired quotation. Create a new version with an updated validUntil date.',
        'QUOTATION_EXPIRED'
      );
    }

    const updated = await quotationRepository.updateByIdForCompany(quotationId, companyId, {
      status: QUOTATION_STATUS.APPROVED,
      approvedBy: userId,
      approvedAt: new Date(),
      updatedBy: userId,
      history: [
        ...(existing.history || []),
        {
          action: 'APPROVED',
          fromStatus: existing.status,
          toStatus: QUOTATION_STATUS.APPROVED,
          changedBy: userId,
          changedAt: new Date(),
          note: comment || 'Quotation approved'
        }
      ]
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.QUOTATION_APPROVED,
      resourceType: 'Quotation',
      resourceId: quotationId,
      metadata: {
        ...requestMeta,
        quotationNumber: updated.quotationNumber,
        version: updated.version
      }
    });

    await publishDomainEvent({
      companyId,
      eventType: DOMAIN_EVENT_TYPES.QUOTATION_APPROVED,
      resourceType: 'Quotation',
      resourceId: updated._id,
      actorId: userId,
      payload: {
        quotationNumber: updated.quotationNumber,
        version: updated.version,
        totalAmount: updated.totalAmount,
        currency: updated.currency
      },
      idempotencyKey: `quotation.approved:${updated._id}:v${updated.version}`
    });

    return updated;
  }

  async rejectQuotation({ companyId, quotationId, userId, reason, requestMeta = {} }) {
    const existing = await quotationRepository.findByIdForCompany(quotationId, companyId);
    if (!existing) {
      throw ApiError.notFound('Quotation not found', 'QUOTATION_NOT_FOUND');
    }

    if (
      ![
        QUOTATION_STATUS.DRAFT,
        QUOTATION_STATUS.UNDER_REVIEW,
        QUOTATION_STATUS.SENT
      ].includes(existing.status)
    ) {
      throw ApiError.unprocessable(
        `Quotation in status ${existing.status} cannot be rejected`,
        'QUOTATION_NOT_REJECTABLE'
      );
    }

    const updated = await quotationRepository.updateByIdForCompany(quotationId, companyId, {
      status: QUOTATION_STATUS.REJECTED,
      rejectionReason: reason,
      updatedBy: userId,
      history: [
        ...(existing.history || []),
        {
          action: 'REJECTED',
          fromStatus: existing.status,
          toStatus: QUOTATION_STATUS.REJECTED,
          changedBy: userId,
          changedAt: new Date(),
          note: reason
        }
      ]
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.QUOTATION_REJECTED,
      resourceType: 'Quotation',
      resourceId: quotationId,
      metadata: {
        ...requestMeta,
        quotationNumber: updated.quotationNumber,
        version: updated.version,
        reason
      }
    });

    return updated;
  }

  async getQuotationVersions({ companyId, quotationId }) {
    const existing = await quotationRepository.findByIdForCompany(quotationId, companyId);
    if (!existing) {
      throw ApiError.notFound('Quotation not found', 'QUOTATION_NOT_FOUND');
    }
    return quotationRepository.findVersionsByGroup(companyId, existing.quotationGroupId);
  }

  /**
   * Converts an ACCEPTED (and non-expired) quotation into an Order atomically.
   * Rejects DRAFT, UNDER_REVIEW, REJECTED, EXPIRED, and already-converted quotations.
   */
  async convertToOrder({ companyId, quotationId, userId, payload = {}, requestMeta = {} }) {
    return runInTransaction(async (session) => {
      const quotation = await quotationRepository.findByIdForCompany(quotationId, companyId, {
        session
      });
      if (!quotation) {
        throw ApiError.notFound('Quotation not found', 'QUOTATION_NOT_FOUND');
      }

      if (quotation.status === QUOTATION_STATUS.REJECTED) {
        throw ApiError.unprocessable(
          'A rejected quotation cannot be converted into an order',
          'QUOTATION_REJECTED'
        );
      }

      if (quotation.status === QUOTATION_STATUS.EXPIRED || quotation.validUntil <= new Date()) {
        throw ApiError.unprocessable(
          'An expired quotation cannot be converted into an order',
          'QUOTATION_EXPIRED'
        );
      }

      if (quotation.status !== QUOTATION_STATUS.ACCEPTED) {
        throw ApiError.unprocessable(
          `Only an ACCEPTED quotation can be converted to an order (current status: ${quotation.status})`,
          'QUOTATION_NOT_ACCEPTED'
        );
      }

      const orderNumber = await generateBusinessNumber({
        companyId,
        prefix: 'ORD',
        session
      });
      const initialOrderStatus = payload.purchaseOrderNumber
        ? ORDER_STATUS.PO_RECEIVED
        : ORDER_STATUS.DRAFT;

      const order = await orderRepository.create(
        {
          companyId,
          orderNumber,
          buyerId: quotation.buyerId,
          quotationId: quotation._id,
          purchaseOrderNumber: payload.purchaseOrderNumber || '',
          purchaseOrderDate: payload.purchaseOrderDate || null,
          products: quotation.products.map((p) => p.toObject()),
          lineItems: quotation.lineItems.map((li) => li.toObject()),
          subtotal: quotation.subtotal,
          discount: quotation.discount?.toObject ? quotation.discount.toObject() : quotation.discount,
          additionalCharges: quotation.additionalCharges.map((c) => c.toObject()),
          additionalChargesTotal: quotation.additionalChargesTotal,
          tax: quotation.tax?.toObject ? quotation.tax.toObject() : quotation.tax,
          totalAmount: quotation.totalAmount,
          currency: quotation.currency,
          incoterm: quotation.incoterm,
          paymentTerms: quotation.paymentTerms,
          deliveryTerms: quotation.deliveryTerms,
          requestedDeliveryDate: payload.requestedDeliveryDate || null,
          orderStatus: initialOrderStatus,
          notes: payload.notes || quotation.notes || '',
          history: [
            {
              action: 'CREATED_FROM_QUOTATION',
              fromStatus: null,
              toStatus: initialOrderStatus,
              changedBy: userId,
              changedAt: new Date(),
              note: `Converted from quotation ${quotation.quotationNumber} v${quotation.version}`
            }
          ],
          createdBy: userId,
          updatedBy: userId
        },
        session
      );

      const updatedQuotation = await quotationRepository.updateByIdForCompany(
        quotationId,
        companyId,
        {
          status: QUOTATION_STATUS.CONVERTED_TO_ORDER,
          updatedBy: userId,
          history: [
            ...(quotation.history || []),
            {
              action: 'CONVERTED_TO_ORDER',
              fromStatus: quotation.status,
              toStatus: QUOTATION_STATUS.CONVERTED_TO_ORDER,
              changedBy: userId,
              changedAt: new Date(),
              note: `Created order ${order.orderNumber}`
            }
          ]
        },
        { session }
      );

      if (quotation.enquiryId) {
        const enquiry = await enquiryRepository.findByIdForCompany(quotation.enquiryId, companyId, {
          session
        });
        if (enquiry && enquiry.status !== ENQUIRY_STATUS.CONVERTED_TO_ORDER) {
          await enquiryRepository.updateByIdForCompany(
            enquiry._id,
            companyId,
            {
              status: ENQUIRY_STATUS.CONVERTED_TO_ORDER,
              updatedBy: userId,
              history: [
                ...(enquiry.history || []),
                {
                  action: 'CONVERTED_TO_ORDER',
                  fromStatus: enquiry.status,
                  toStatus: ENQUIRY_STATUS.CONVERTED_TO_ORDER,
                  changedBy: userId,
                  changedAt: new Date(),
                  note: `Order ${order.orderNumber} created from quotation ${quotation.quotationNumber}`
                }
              ]
            },
            { session }
          );
        }
      }

      await auditService.record(
        {
          companyId,
          userId,
          action: AUDIT_ACTIONS.QUOTATION_CONVERTED,
          resourceType: 'Quotation',
          resourceId: quotation._id,
          metadata: {
            ...requestMeta,
            quotationNumber: quotation.quotationNumber,
            orderId: String(order._id),
            orderNumber: order.orderNumber
          }
        },
        session
      );

      await auditService.record(
        {
          companyId,
          userId,
          action: AUDIT_ACTIONS.ORDER_CREATED,
          resourceType: 'Order',
          resourceId: order._id,
          metadata: {
            ...requestMeta,
            orderNumber: order.orderNumber,
            quotationId: String(quotation._id),
            totalAmount: order.totalAmount,
            currency: order.currency
          }
        },
        session
      );

      return { quotation: updatedQuotation, order };
    });
  }

  async deleteQuotation({ companyId, quotationId, userId, requestMeta = {} }) {
    const existing = await quotationRepository.findByIdForCompany(quotationId, companyId);
    if (!existing) {
      throw ApiError.notFound('Quotation not found', 'QUOTATION_NOT_FOUND');
    }

    if (existing.status === QUOTATION_STATUS.CONVERTED_TO_ORDER) {
      throw ApiError.unprocessable(
        'Cannot delete a quotation that has been converted to an order',
        'QUOTATION_CONVERTED'
      );
    }

    await quotationRepository.updateByIdForCompany(quotationId, companyId, {
      deletedAt: new Date(),
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.QUOTATION_DELETED,
      resourceType: 'Quotation',
      resourceId: quotationId,
      metadata: { ...requestMeta, quotationNumber: existing.quotationNumber }
    });
  }
}

export const quotationService = new QuotationService();
