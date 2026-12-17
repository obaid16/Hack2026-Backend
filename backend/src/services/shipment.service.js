import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { DOMAIN_EVENT_TYPES } from '../constants/automation.js';
import { publishDomainEvent } from '../events/domainEvents.js';
import { MILESTONE_STATUS, ORDER_STATUS, SHIPMENT_STATUS } from '../constants/statuses.js';
import { auditLogRepository } from '../repositories/auditLog.repository.js';
import { buyerRepository } from '../repositories/buyer.repository.js';
import { companyRepository } from '../repositories/company.repository.js';
import { orderRepository } from '../repositories/order.repository.js';
import { shipmentRepository } from '../repositories/shipment.repository.js';
import { shipmentMilestoneRepository } from '../repositories/shipmentMilestone.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { verifyAndEnrichProductItems, verifyBuyerInCompany } from '../utils/companyRefs.js';
import { buildSearchRegex } from '../utils/entityLookup.js';
import { generateBusinessNumber } from '../utils/numberGenerator.js';
import { parsePagination } from '../utils/pagination.js';
import { auditService } from './audit.service.js';
import { staleValidationService } from './validation/staleValidation.service.js';

const SHIPMENT_TRANSITIONS = Object.freeze({
  [SHIPMENT_STATUS.DRAFT]: [
    SHIPMENT_STATUS.DOCUMENTATION_PENDING,
    SHIPMENT_STATUS.READY_FOR_REVIEW,
    SHIPMENT_STATUS.ON_HOLD,
    SHIPMENT_STATUS.CANCELLED
  ],
  [SHIPMENT_STATUS.DOCUMENTATION_PENDING]: [
    SHIPMENT_STATUS.READY_FOR_REVIEW,
    SHIPMENT_STATUS.ON_HOLD,
    SHIPMENT_STATUS.CANCELLED
  ],
  [SHIPMENT_STATUS.READY_FOR_REVIEW]: [
    SHIPMENT_STATUS.READY_FOR_DISPATCH,
    SHIPMENT_STATUS.DOCUMENTATION_PENDING,
    SHIPMENT_STATUS.ON_HOLD,
    SHIPMENT_STATUS.CANCELLED
  ],
  [SHIPMENT_STATUS.READY_FOR_DISPATCH]: [
    SHIPMENT_STATUS.BOOKED,
    SHIPMENT_STATUS.CUSTOMS_PROCESSING,
    SHIPMENT_STATUS.DISPATCHED,
    SHIPMENT_STATUS.ON_HOLD,
    SHIPMENT_STATUS.CANCELLED
  ],
  [SHIPMENT_STATUS.BOOKED]: [
    SHIPMENT_STATUS.CUSTOMS_PROCESSING,
    SHIPMENT_STATUS.DISPATCHED,
    SHIPMENT_STATUS.ON_HOLD,
    SHIPMENT_STATUS.CANCELLED
  ],
  [SHIPMENT_STATUS.CUSTOMS_PROCESSING]: [
    SHIPMENT_STATUS.DISPATCHED,
    SHIPMENT_STATUS.ON_HOLD,
    SHIPMENT_STATUS.CANCELLED
  ],
  [SHIPMENT_STATUS.DISPATCHED]: [SHIPMENT_STATUS.IN_TRANSIT, SHIPMENT_STATUS.ON_HOLD],
  [SHIPMENT_STATUS.IN_TRANSIT]: [SHIPMENT_STATUS.ARRIVED, SHIPMENT_STATUS.ON_HOLD],
  [SHIPMENT_STATUS.ARRIVED]: [SHIPMENT_STATUS.DELIVERED, SHIPMENT_STATUS.ON_HOLD],
  [SHIPMENT_STATUS.DELIVERED]: [SHIPMENT_STATUS.COMPLETED],
  [SHIPMENT_STATUS.ON_HOLD]: [
    SHIPMENT_STATUS.DOCUMENTATION_PENDING,
    SHIPMENT_STATUS.READY_FOR_REVIEW,
    SHIPMENT_STATUS.READY_FOR_DISPATCH,
    SHIPMENT_STATUS.BOOKED,
    SHIPMENT_STATUS.CUSTOMS_PROCESSING,
    SHIPMENT_STATUS.IN_TRANSIT,
    SHIPMENT_STATUS.CANCELLED
  ],
  [SHIPMENT_STATUS.COMPLETED]: [],
  [SHIPMENT_STATUS.CANCELLED]: []
});

const SHIPMENT_ELIGIBLE_ORDER_STATUSES = new Set([
  ORDER_STATUS.CONFIRMED,
  ORDER_STATUS.PROCUREMENT,
  ORDER_STATUS.READY_FOR_SHIPMENT,
  ORDER_STATUS.PARTIALLY_SHIPPED
]);

function formatAddress(addr) {
  if (!addr) return '';
  return [addr.line1, addr.line2, addr.city, addr.state, addr.postalCode, addr.country]
    .filter(Boolean)
    .join(', ');
}

class ShipmentService {
  async createShipment({ companyId, userId, payload, requestMeta = {} }) {
    let order = null;
    let resolvedBuyerId = payload.buyerId || null;

    if (payload.orderId) {
      order = await orderRepository.findByIdForCompany(payload.orderId, companyId);
      if (!order) {
        throw ApiError.unprocessable(
          'Referenced order does not exist in this company',
          'INVALID_ORDER_REFERENCE'
        );
      }

      if (!SHIPMENT_ELIGIBLE_ORDER_STATUSES.has(order.orderStatus)) {
        throw ApiError.unprocessable(
          `Order in status ${order.orderStatus} cannot be used to create a shipment. Confirm the order first.`,
          'ORDER_NOT_ELIGIBLE_FOR_SHIPMENT'
        );
      }

      if (resolvedBuyerId && String(resolvedBuyerId) !== String(order.buyerId)) {
        throw ApiError.unprocessable(
          'Shipment buyerId must match the linked order buyerId',
          'BUYER_ORDER_MISMATCH'
        );
      }
      resolvedBuyerId = order.buyerId;
    }

    if (!resolvedBuyerId) {
      throw ApiError.unprocessable(
        'buyerId is required when orderId is not provided',
        'BUYER_REQUIRED'
      );
    }

    const buyer = await verifyBuyerInCompany(companyId, resolvedBuyerId);
    const company = await companyRepository.findById(companyId);

    const rawProducts =
      payload.products && payload.products.length > 0
        ? payload.products
        : order?.lineItems?.map((li) => ({
            productId: li.productId || null,
            productName: li.productName,
            sku: li.sku || '',
            hsCode: li.hsCode || '',
            quantity: li.quantity,
            unitOfMeasurement: li.unitOfMeasurement || 'UNIT',
            unitPrice: li.unitPrice || 0
          })) || [];

    if (rawProducts.length === 0) {
      throw ApiError.unprocessable(
        'Shipment must include at least one product',
        'SHIPMENT_PRODUCTS_REQUIRED'
      );
    }

    const enrichedProducts = await verifyAndEnrichProductItems(companyId, rawProducts);
    const shipmentNumber =
      payload.shipmentNumber ||
      (await generateBusinessNumber({ companyId, prefix: 'SHP' }));

    const exporterDetails = payload.exporterDetails || {
      name: company?.companyName || '',
      companyName: company?.companyName || '',
      address: formatAddress(company?.companyAddress),
      country: company?.country || '',
      taxId: company?.businessIdentifiers?.taxId || '',
      iecCode: company?.businessIdentifiers?.iecCode || ''
    };

    const importerDetails = payload.importerDetails || {
      name: buyer.buyerName,
      companyName: buyer.companyName || buyer.buyerName,
      address: [buyer.address, buyer.city, buyer.state, buyer.postalCode, buyer.country]
        .filter(Boolean)
        .join(', '),
      country: buyer.country,
      taxId: buyer.taxIdentificationNumber || '',
      email: buyer.email || '',
      phone: buyer.phone || ''
    };

    const shipment = await shipmentRepository.create({
      companyId,
      shipmentNumber,
      orderId: order ? order._id : null,
      buyerId: buyer._id,
      exporterDetails,
      importerDetails,
      originCountry: payload.originCountry || company?.country || '',
      destinationCountry: payload.destinationCountry || buyer.country,
      originPort: payload.originPort || '',
      destinationPort: payload.destinationPort || '',
      shipmentDate: payload.shipmentDate || null,
      expectedDepartureDate: payload.expectedDepartureDate || null,
      expectedArrivalDate: payload.expectedArrivalDate || null,
      incoterm: payload.incoterm || order?.incoterm || company?.settings?.defaultIncoterm || 'FOB',
      currency: payload.currency || order?.currency || company?.settings?.defaultCurrency || 'USD',
      products: enrichedProducts,
      packageDetails: payload.packageDetails || {},
      transportMode: payload.transportMode || 'SEA',
      freightForwarder: payload.freightForwarder || '',
      carrierName: payload.carrierName || '',
      containerNumber: payload.containerNumber || '',
      bookingReference: payload.bookingReference || '',
      trackingReference: payload.trackingReference || '',
      shipmentStatus: SHIPMENT_STATUS.DRAFT,
      history: [
        {
          action: 'CREATED',
          fromStatus: null,
          toStatus: SHIPMENT_STATUS.DRAFT,
          changedBy: userId,
          changedAt: new Date(),
          note: order ? `Created from order ${order.orderNumber}` : 'Standalone shipment created'
        }
      ],
      createdBy: userId,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.SHIPMENT_CREATED,
      resourceType: 'Shipment',
      resourceId: shipment._id,
      metadata: {
        ...requestMeta,
        shipmentNumber: shipment.shipmentNumber,
        orderId: order ? String(order._id) : null,
        buyerId: String(buyer._id)
      }
    });

    return shipment;
  }

  async listShipments({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = {};

    if (query.shipmentStatus) filter.shipmentStatus = query.shipmentStatus;
    if (query.buyerId) filter.buyerId = query.buyerId;
    if (query.orderId) filter.orderId = query.orderId;
    if (query.transportMode) filter.transportMode = query.transportMode;
    if (query.destinationCountry) {
      filter.destinationCountry = buildSearchRegex(query.destinationCountry);
    }
    if (query.search) {
      const regex = buildSearchRegex(query.search);
      filter.$or = [
        { shipmentNumber: regex },
        { bookingReference: regex },
        { trackingReference: regex },
        { containerNumber: regex },
        { 'products.productName': regex }
      ];
    }

    return shipmentRepository.findPaginatedForCompany(companyId, {
      filter,
      page,
      limit,
      sort: { createdAt: -1 },
      populate: [
        { path: 'buyerId', select: 'buyerName companyName country' },
        { path: 'orderId', select: 'orderNumber purchaseOrderNumber orderStatus' }
      ]
    });
  }

  async getShipmentById({ companyId, shipmentId }) {
    const shipment = await shipmentRepository.findByIdForCompany(shipmentId, companyId, {
      populate: [
        { path: 'buyerId', select: 'buyerName companyName email country' },
        { path: 'orderId', select: 'orderNumber purchaseOrderNumber orderStatus totalAmount currency' }
      ]
    });
    if (!shipment) {
      throw ApiError.notFound('Shipment not found', 'SHIPMENT_NOT_FOUND');
    }
    return shipment;
  }

  async updateShipment({ companyId, shipmentId, userId, updates, requestMeta = {} }) {
    const existing = await shipmentRepository.findByIdForCompany(shipmentId, companyId);
    if (!existing) {
      throw ApiError.notFound('Shipment not found', 'SHIPMENT_NOT_FOUND');
    }

    const nextUpdates = { ...updates, updatedBy: userId };

    if (updates.products) {
      nextUpdates.products = await verifyAndEnrichProductItems(companyId, updates.products);
    }

    if (updates.packageDetails && existing.packageDetails) {
      nextUpdates.packageDetails = {
        ...existing.packageDetails.toObject(),
        ...updates.packageDetails
      };
    }

    const history = [...(existing.history || [])];
    let statusChanged = false;

    if (updates.shipmentStatus && updates.shipmentStatus !== existing.shipmentStatus) {
      const allowed = SHIPMENT_TRANSITIONS[existing.shipmentStatus] || [];
      if (!allowed.includes(updates.shipmentStatus)) {
        throw ApiError.unprocessable(
          `Invalid shipment status transition from ${existing.shipmentStatus} to ${updates.shipmentStatus}`,
          'INVALID_STATUS_TRANSITION'
        );
      }
      statusChanged = true;
      history.push({
        action: 'STATUS_CHANGED',
        fromStatus: existing.shipmentStatus,
        toStatus: updates.shipmentStatus,
        changedBy: userId,
        changedAt: new Date(),
        note: `Status updated to ${updates.shipmentStatus}`
      });
    } else {
      history.push({
        action: 'UPDATED',
        fromStatus: existing.shipmentStatus,
        toStatus: existing.shipmentStatus,
        changedBy: userId,
        changedAt: new Date(),
        note: `Updated fields: ${Object.keys(updates).join(', ')}`
      });
    }
    nextUpdates.history = history;

    const updated = await shipmentRepository.updateByIdForCompany(
      shipmentId,
      companyId,
      nextUpdates
    );

    await auditService.record({
      companyId,
      userId,
      action: statusChanged
        ? AUDIT_ACTIONS.SHIPMENT_STATUS_CHANGED
        : AUDIT_ACTIONS.SHIPMENT_UPDATED,
      resourceType: 'Shipment',
      resourceId: shipmentId,
      metadata: {
        ...requestMeta,
        shipmentNumber: updated.shipmentNumber,
        shipmentStatus: updated.shipmentStatus,
        updatedFields: Object.keys(updates)
      }
    });

    await staleValidationService.markStaleForEntity({
      companyId,
      entityType: 'SHIPMENT',
      entityId: shipmentId,
      reason: `Shipment ${updated.shipmentNumber} updated`
    });

    if (statusChanged && updated.shipmentStatus === SHIPMENT_STATUS.DISPATCHED) {
      await publishDomainEvent({
        companyId,
        eventType: DOMAIN_EVENT_TYPES.SHIPMENT_DISPATCHED,
        resourceType: 'Shipment',
        resourceId: updated._id,
        actorId: userId,
        payload: {
          shipmentNumber: updated.shipmentNumber,
          originCountry: updated.originCountry,
          destinationCountry: updated.destinationCountry,
          incoterm: updated.incoterm,
          transportMode: updated.transportMode,
          currency: updated.currency
        },
        idempotencyKey: `shipment.dispatched:${updated._id}`
      });
    } else if (statusChanged && updated.shipmentStatus === SHIPMENT_STATUS.ARRIVED) {
      await publishDomainEvent({
        companyId,
        eventType: DOMAIN_EVENT_TYPES.SHIPMENT_ARRIVED,
        resourceType: 'Shipment',
        resourceId: updated._id,
        actorId: userId,
        payload: {
          shipmentNumber: updated.shipmentNumber,
          originCountry: updated.originCountry,
          destinationCountry: updated.destinationCountry,
          incoterm: updated.incoterm,
          transportMode: updated.transportMode,
          currency: updated.currency
        },
        idempotencyKey: `shipment.arrived:${updated._id}`
      });
    }

    return updated;
  }

  async deleteShipment({ companyId, shipmentId, userId, requestMeta = {} }) {
    const existing = await shipmentRepository.findByIdForCompany(shipmentId, companyId);
    if (!existing) {
      throw ApiError.notFound('Shipment not found', 'SHIPMENT_NOT_FOUND');
    }

    if (
      [
        SHIPMENT_STATUS.DISPATCHED,
        SHIPMENT_STATUS.IN_TRANSIT,
        SHIPMENT_STATUS.ARRIVED,
        SHIPMENT_STATUS.DELIVERED,
        SHIPMENT_STATUS.COMPLETED
      ].includes(existing.shipmentStatus)
    ) {
      throw ApiError.unprocessable(
        `Cannot delete a shipment in status ${existing.shipmentStatus}`,
        'SHIPMENT_NOT_DELETABLE'
      );
    }

    await shipmentRepository.updateByIdForCompany(shipmentId, companyId, {
      deletedAt: new Date(),
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.SHIPMENT_DELETED,
      resourceType: 'Shipment',
      resourceId: shipmentId,
      metadata: { ...requestMeta, shipmentNumber: existing.shipmentNumber }
    });
  }

  async addMilestone({ companyId, shipmentId, userId, payload, requestMeta = {} }) {
    const shipment = await shipmentRepository.findByIdForCompany(shipmentId, companyId);
    if (!shipment) {
      throw ApiError.notFound('Shipment not found', 'SHIPMENT_NOT_FOUND');
    }

    const milestone = await shipmentMilestoneRepository.create({
      companyId,
      shipmentId,
      milestoneType: payload.milestoneType,
      description: payload.description || '',
      plannedDate: payload.plannedDate || null,
      actualDate: payload.actualDate || null,
      status: payload.status || MILESTONE_STATUS.PENDING,
      source: payload.source || 'MANUAL',
      notes: payload.notes || '',
      createdBy: userId,
      updatedBy: userId
    });

    await shipmentRepository.updateByIdForCompany(shipmentId, companyId, {
      updatedBy: userId,
      $push: {
        history: {
          action: 'MILESTONE_ADDED',
          fromStatus: shipment.shipmentStatus,
          toStatus: shipment.shipmentStatus,
          changedBy: userId,
          changedAt: new Date(),
          note: `Added milestone ${milestone.milestoneType}`
        }
      }
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.SHIPMENT_MILESTONE_CREATED,
      resourceType: 'ShipmentMilestone',
      resourceId: milestone._id,
      metadata: {
        ...requestMeta,
        shipmentId: String(shipmentId),
        milestoneType: milestone.milestoneType,
        status: milestone.status
      }
    });

    return milestone;
  }

  async listMilestones({ companyId, shipmentId }) {
    const shipment = await shipmentRepository.findByIdForCompany(shipmentId, companyId);
    if (!shipment) {
      throw ApiError.notFound('Shipment not found', 'SHIPMENT_NOT_FOUND');
    }
    return shipmentMilestoneRepository.findByShipmentForCompany(companyId, shipmentId);
  }

  async updateMilestone({ companyId, shipmentId, milestoneId, userId, updates, requestMeta = {} }) {
    const shipment = await shipmentRepository.findByIdForCompany(shipmentId, companyId);
    if (!shipment) {
      throw ApiError.notFound('Shipment not found', 'SHIPMENT_NOT_FOUND');
    }

    const existing = await shipmentMilestoneRepository.findOneForCompany(companyId, {
      _id: milestoneId,
      shipmentId
    });
    if (!existing) {
      throw ApiError.notFound('Shipment milestone not found', 'MILESTONE_NOT_FOUND');
    }

    const nextUpdates = { ...updates, updatedBy: userId };
    if (updates.status === MILESTONE_STATUS.COMPLETED && !updates.actualDate && !existing.actualDate) {
      nextUpdates.actualDate = new Date();
    }

    const updated = await shipmentMilestoneRepository.updateByIdForCompany(
      milestoneId,
      companyId,
      nextUpdates
    );

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.SHIPMENT_MILESTONE_UPDATED,
      resourceType: 'ShipmentMilestone',
      resourceId: milestoneId,
      metadata: {
        ...requestMeta,
        shipmentId: String(shipmentId),
        milestoneType: updated.milestoneType,
        status: updated.status
      }
    });

    return updated;
  }

  async getShipmentActivities({ companyId, shipmentId, query = {} }) {
    const shipment = await this.getShipmentById({ companyId, shipmentId });
    const { page, limit } = parsePagination(query);

    const [milestones, auditLogs] = await Promise.all([
      shipmentMilestoneRepository.findByShipmentForCompany(companyId, shipmentId),
      auditLogRepository.findPaginated({
        filter: {
          companyId,
          $or: [
            { resourceType: 'Shipment', resourceId: String(shipmentId) },
            { resourceType: 'ShipmentMilestone', 'metadata.shipmentId': String(shipmentId) }
          ]
        },
        page,
        limit,
        sort: { timestamp: -1 }
      })
    ]);

    return {
      shipment,
      milestones,
      history: shipment.history || [],
      auditLogs: auditLogs.items,
      auditMeta: auditLogs.meta
    };
  }
}

export const shipmentService = new ShipmentService();
