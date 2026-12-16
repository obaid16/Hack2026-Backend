import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { DOMAIN_EVENT_TYPES } from '../constants/automation.js';
import { publishDomainEvent } from '../events/domainEvents.js';
import { PERMISSIONS } from '../constants/roles.js';
import { ENQUIRY_STATUS, QUOTATION_STATUS } from '../constants/statuses.js';
import { enquiryRepository } from '../repositories/enquiry.repository.js';
import { quotationRepository } from '../repositories/quotation.repository.js';
import { ApiError } from '../utils/ApiError.js';
import {
  verifyActiveMemberInCompany,
  verifyAndEnrichProductItems,
  verifyBuyerInCompany
} from '../utils/companyRefs.js';
import { buildSearchRegex } from '../utils/entityLookup.js';
import { calculateDocumentFinancials } from '../utils/money.js';
import { generateBusinessNumber } from '../utils/numberGenerator.js';
import { parsePagination } from '../utils/pagination.js';
import { runInTransaction } from '../utils/transaction.js';
import { auditService } from './audit.service.js';

const ENQUIRY_TRANSITIONS = Object.freeze({
  [ENQUIRY_STATUS.NEW]: [
    ENQUIRY_STATUS.UNDER_REVIEW,
    ENQUIRY_STATUS.NEEDS_INFORMATION,
    ENQUIRY_STATUS.READY_FOR_QUOTATION,
    ENQUIRY_STATUS.QUOTATION_CREATED,
    ENQUIRY_STATUS.ON_HOLD,
    ENQUIRY_STATUS.REJECTED,
    ENQUIRY_STATUS.CLOSED
  ],
  [ENQUIRY_STATUS.UNDER_REVIEW]: [
    ENQUIRY_STATUS.NEEDS_INFORMATION,
    ENQUIRY_STATUS.READY_FOR_QUOTATION,
    ENQUIRY_STATUS.QUOTATION_CREATED,
    ENQUIRY_STATUS.ON_HOLD,
    ENQUIRY_STATUS.REJECTED,
    ENQUIRY_STATUS.CLOSED
  ],
  [ENQUIRY_STATUS.NEEDS_INFORMATION]: [
    ENQUIRY_STATUS.UNDER_REVIEW,
    ENQUIRY_STATUS.READY_FOR_QUOTATION,
    ENQUIRY_STATUS.ON_HOLD,
    ENQUIRY_STATUS.REJECTED,
    ENQUIRY_STATUS.CLOSED
  ],
  [ENQUIRY_STATUS.READY_FOR_QUOTATION]: [
    ENQUIRY_STATUS.QUOTATION_CREATED,
    ENQUIRY_STATUS.ON_HOLD,
    ENQUIRY_STATUS.REJECTED,
    ENQUIRY_STATUS.CLOSED
  ],
  [ENQUIRY_STATUS.QUOTATION_CREATED]: [
    ENQUIRY_STATUS.CONVERTED_TO_ORDER,
    ENQUIRY_STATUS.ON_HOLD,
    ENQUIRY_STATUS.REJECTED,
    ENQUIRY_STATUS.CLOSED
  ],
  [ENQUIRY_STATUS.ON_HOLD]: [
    ENQUIRY_STATUS.UNDER_REVIEW,
    ENQUIRY_STATUS.READY_FOR_QUOTATION,
    ENQUIRY_STATUS.REJECTED,
    ENQUIRY_STATUS.CLOSED
  ],
  [ENQUIRY_STATUS.REJECTED]: [ENQUIRY_STATUS.UNDER_REVIEW],
  [ENQUIRY_STATUS.CLOSED]: [ENQUIRY_STATUS.UNDER_REVIEW],
  [ENQUIRY_STATUS.CONVERTED_TO_ORDER]: [ENQUIRY_STATUS.CLOSED]
});

const CONVERTIBLE_ENQUIRY_STATUSES = new Set([
  ENQUIRY_STATUS.NEW,
  ENQUIRY_STATUS.UNDER_REVIEW,
  ENQUIRY_STATUS.READY_FOR_QUOTATION,
  ENQUIRY_STATUS.QUOTATION_CREATED
]);

class EnquiryService {
  _computeRequestedQuantity(products = [], explicitTotal = null) {
    if (explicitTotal !== null && explicitTotal !== undefined) {
      return explicitTotal;
    }
    const sum = products.reduce(
      (acc, p) => acc.plus(new Decimal(p.requestedQuantity || 0)),
      new Decimal(0)
    );
    return Number(sum.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4));
  }

  async createEnquiry({ companyId, userId, permissions, payload, requestMeta = {} }) {
    await verifyBuyerInCompany(companyId, payload.buyerId);

    if (payload.assignedTo) {
      if (!permissions.has(PERMISSIONS.ENQUIRIES_ASSIGN)) {
        throw ApiError.forbidden(
          'You do not have permission to assign enquiries',
          'ASSIGN_PERMISSION_REQUIRED'
        );
      }
      await verifyActiveMemberInCompany(companyId, payload.assignedTo);
    }

    const enrichedProducts = await verifyAndEnrichProductItems(companyId, payload.products);
    const enquiryNumber =
      payload.enquiryNumber ||
      (await generateBusinessNumber({ companyId, prefix: 'ENQ' }));

    const requestedQuantity = this._computeRequestedQuantity(
      enrichedProducts,
      payload.requestedQuantity
    );

    const enquiry = await enquiryRepository.create({
      ...payload,
      enquiryNumber,
      products: enrichedProducts,
      requestedQuantity,
      companyId,
      status: ENQUIRY_STATUS.NEW,
      history: [
        {
          action: 'CREATED',
          fromStatus: null,
          toStatus: ENQUIRY_STATUS.NEW,
          changedBy: userId,
          changedAt: new Date(),
          note: 'Enquiry created'
        }
      ],
      createdBy: userId,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.ENQUIRY_CREATED,
      resourceType: 'Enquiry',
      resourceId: enquiry._id,
      metadata: {
        ...requestMeta,
        enquiryNumber: enquiry.enquiryNumber,
        buyerId: String(enquiry.buyerId)
      }
    });

    await publishDomainEvent({
      companyId,
      eventType: DOMAIN_EVENT_TYPES.ENQUIRY_CREATED,
      resourceType: 'Enquiry',
      resourceId: enquiry._id,
      actorId: userId,
      payload: {
        enquiryNumber: enquiry.enquiryNumber,
        buyerId: String(enquiry.buyerId),
        destinationCountry: enquiry.destinationCountry,
        currency: enquiry.currency,
        requestedQuantity: enquiry.requestedQuantity,
        requestedIncoterm: enquiry.requestedIncoterm,
        priority: enquiry.priority,
        status: enquiry.status,
        assignedTo: enquiry.assignedTo ? String(enquiry.assignedTo) : null
      },
      idempotencyKey: `enquiry.created:${enquiry._id}`
    });

    return enquiry;
  }

  async listEnquiries({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = {};

    if (query.status) filter.status = query.status;
    if (query.priority) filter.priority = query.priority;
    if (query.buyerId) filter.buyerId = query.buyerId;
    if (query.assignedTo) filter.assignedTo = query.assignedTo;
    if (query.destinationCountry) {
      filter.destinationCountry = buildSearchRegex(query.destinationCountry);
    }
    if (query.search) {
      const regex = buildSearchRegex(query.search);
      filter.$or = [
        { enquiryNumber: regex },
        { destinationCountry: regex },
        { description: regex },
        { 'products.productName': regex }
      ];
    }

    return enquiryRepository.findPaginatedForCompany(companyId, {
      filter,
      page,
      limit,
      sort: { createdAt: -1 },
      populate: [
        { path: 'buyerId', select: 'buyerName companyName country' },
        { path: 'assignedTo', select: 'name email' }
      ]
    });
  }

  async getEnquiryById({ companyId, enquiryId }) {
    const enquiry = await enquiryRepository.findByIdForCompany(enquiryId, companyId, {
      populate: [
        { path: 'buyerId', select: 'buyerName companyName email country' },
        { path: 'assignedTo', select: 'name email' }
      ]
    });
    if (!enquiry) {
      throw ApiError.notFound('Enquiry not found', 'ENQUIRY_NOT_FOUND');
    }
    return enquiry;
  }

  async updateEnquiry({ companyId, enquiryId, userId, permissions, updates, requestMeta = {} }) {
    const existing = await enquiryRepository.findByIdForCompany(enquiryId, companyId);
    if (!existing) {
      throw ApiError.notFound('Enquiry not found', 'ENQUIRY_NOT_FOUND');
    }

    const nextUpdates = { ...updates, updatedBy: userId };

    if (updates.buyerId && String(updates.buyerId) !== String(existing.buyerId)) {
      await verifyBuyerInCompany(companyId, updates.buyerId);
    }

    if (updates.assignedTo !== undefined) {
      if (!permissions.has(PERMISSIONS.ENQUIRIES_ASSIGN)) {
        throw ApiError.forbidden(
          'You do not have permission to assign enquiries',
          'ASSIGN_PERMISSION_REQUIRED'
        );
      }
      if (updates.assignedTo) {
        await verifyActiveMemberInCompany(companyId, updates.assignedTo);
      }
    }

    if (updates.products) {
      nextUpdates.products = await verifyAndEnrichProductItems(companyId, updates.products);
      if (updates.requestedQuantity === undefined) {
        nextUpdates.requestedQuantity = this._computeRequestedQuantity(nextUpdates.products);
      }
    }

    const historyEntries = [...(existing.history || [])];
    if (updates.status && updates.status !== existing.status) {
      const allowedNext = ENQUIRY_TRANSITIONS[existing.status] || [];
      if (!allowedNext.includes(updates.status)) {
        throw ApiError.unprocessable(
          `Invalid enquiry status transition from ${existing.status} to ${updates.status}`,
          'INVALID_STATUS_TRANSITION'
        );
      }
      historyEntries.push({
        action: 'STATUS_CHANGED',
        fromStatus: existing.status,
        toStatus: updates.status,
        changedBy: userId,
        changedAt: new Date(),
        note: updates.notes || ''
      });
    } else {
      historyEntries.push({
        action: 'UPDATED',
        fromStatus: existing.status,
        toStatus: existing.status,
        changedBy: userId,
        changedAt: new Date(),
        note: `Updated fields: ${Object.keys(updates).join(', ')}`
      });
    }
    nextUpdates.history = historyEntries;

    const updated = await enquiryRepository.updateByIdForCompany(
      enquiryId,
      companyId,
      nextUpdates
    );

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.ENQUIRY_UPDATED,
      resourceType: 'Enquiry',
      resourceId: enquiryId,
      metadata: {
        ...requestMeta,
        updatedFields: Object.keys(updates),
        status: updated.status
      }
    });

    if (updates.assignedTo && String(updates.assignedTo) !== String(existing.assignedTo || '')) {
      await publishDomainEvent({
        companyId,
        eventType: DOMAIN_EVENT_TYPES.ENQUIRY_ASSIGNED,
        resourceType: 'Enquiry',
        resourceId: updated._id,
        actorId: userId,
        payload: {
          enquiryNumber: updated.enquiryNumber,
          assignedTo: String(updated.assignedTo)
        }
      });
    }

    return updated;
  }

  async deleteEnquiry({ companyId, enquiryId, userId, requestMeta = {} }) {
    const existing = await enquiryRepository.findByIdForCompany(enquiryId, companyId);
    if (!existing) {
      throw ApiError.notFound('Enquiry not found', 'ENQUIRY_NOT_FOUND');
    }

    await enquiryRepository.updateByIdForCompany(enquiryId, companyId, {
      deletedAt: new Date(),
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.ENQUIRY_DELETED,
      resourceType: 'Enquiry',
      resourceId: enquiryId,
      metadata: { ...requestMeta, enquiryNumber: existing.enquiryNumber }
    });
  }

  /**
   * Converts an eligible enquiry into a DRAFT quotation while preserving the original enquiry and history.
   */
  async convertToQuotation({ companyId, enquiryId, userId, payload = {}, requestMeta = {} }) {
    return runInTransaction(async (session) => {
      const enquiry = await enquiryRepository.findByIdForCompany(enquiryId, companyId, { session });
      if (!enquiry) {
        throw ApiError.notFound('Enquiry not found', 'ENQUIRY_NOT_FOUND');
      }

      if (!CONVERTIBLE_ENQUIRY_STATUSES.has(enquiry.status)) {
        throw ApiError.unprocessable(
          `Enquiry with status ${enquiry.status} cannot be converted to a quotation`,
          'ENQUIRY_NOT_CONVERTIBLE'
        );
      }

      const rawLineItems =
        payload.lineItems && payload.lineItems.length > 0
          ? payload.lineItems
          : enquiry.products.map((p) => ({
              productId: p.productId || null,
              productName: p.productName,
              sku: p.sku || '',
              description: p.specifications || '',
              unitOfMeasurement: p.unitOfMeasurement || 'UNIT',
              quantity: p.requestedQuantity,
              unitPrice: p.targetPrice ?? 0
            }));

      const enrichedItems = await verifyAndEnrichProductItems(companyId, rawLineItems, { session });

      const financials = calculateDocumentFinancials({
        lineItems: enrichedItems,
        discount: payload.discount,
        additionalCharges: payload.additionalCharges,
        tax: payload.tax
      });

      const quotationNumber = await generateBusinessNumber({
        companyId,
        prefix: 'QT',
        session
      });
      const validUntil =
        payload.validUntil || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      const quotation = await quotationRepository.create(
        {
          companyId,
          quotationNumber,
          quotationGroupId: crypto.randomUUID(),
          enquiryId: enquiry._id,
          buyerId: enquiry.buyerId,
          quotationDate: new Date(),
          validUntil,
          currency: payload.currency || enquiry.currency || 'USD',
          products: financials.lineItems.map((li) => ({
            productId: li.productId,
            productName: li.productName,
            sku: li.sku,
            quantity: li.quantity,
            unitOfMeasurement: li.unitOfMeasurement
          })),
          ...financials,
          incoterm: payload.incoterm || enquiry.requestedIncoterm || 'FOB',
          paymentTerms: payload.paymentTerms || enquiry.paymentTerms || '',
          deliveryTerms: payload.deliveryTerms || '',
          shippingTerms: payload.shippingTerms || '',
          notes: payload.notes || enquiry.notes || '',
          status: QUOTATION_STATUS.DRAFT,
          version: 1,
          isLatestVersion: true,
          history: [
            {
              action: 'CREATED_FROM_ENQUIRY',
              fromStatus: null,
              toStatus: QUOTATION_STATUS.DRAFT,
              changedBy: userId,
              changedAt: new Date(),
              note: `Converted from enquiry ${enquiry.enquiryNumber}`
            }
          ],
          createdBy: userId,
          updatedBy: userId
        },
        session
      );

      const updatedHistory = [
        ...(enquiry.history || []),
        {
          action: 'CONVERTED_TO_QUOTATION',
          fromStatus: enquiry.status,
          toStatus: ENQUIRY_STATUS.QUOTATION_CREATED,
          changedBy: userId,
          changedAt: new Date(),
          note: `Created quotation ${quotation.quotationNumber}`
        }
      ];

      const updatedEnquiry = await enquiryRepository.updateByIdForCompany(
        enquiryId,
        companyId,
        {
          status: ENQUIRY_STATUS.QUOTATION_CREATED,
          history: updatedHistory,
          updatedBy: userId
        },
        { session }
      );

      await auditService.record(
        {
          companyId,
          userId,
          action: AUDIT_ACTIONS.ENQUIRY_CONVERTED,
          resourceType: 'Enquiry',
          resourceId: enquiry._id,
          metadata: {
            ...requestMeta,
            enquiryNumber: enquiry.enquiryNumber,
            quotationId: String(quotation._id),
            quotationNumber: quotation.quotationNumber
          }
        },
        session
      );

      await auditService.record(
        {
          companyId,
          userId,
          action: AUDIT_ACTIONS.QUOTATION_CREATED,
          resourceType: 'Quotation',
          resourceId: quotation._id,
          metadata: {
            ...requestMeta,
            quotationNumber: quotation.quotationNumber,
            enquiryId: String(enquiry._id),
            totalAmount: quotation.totalAmount,
            currency: quotation.currency
          }
        },
        session
      );

      return { enquiry: updatedEnquiry, quotation };
    });
  }
}

export const enquiryService = new EnquiryService();
