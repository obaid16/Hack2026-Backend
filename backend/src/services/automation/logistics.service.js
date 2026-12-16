import crypto from 'node:crypto';
import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { DOMAIN_EVENT_TYPES } from '../../constants/automation.js';
import { MILESTONE_STATUS } from '../../constants/statuses.js';
import { publishDomainEvent } from '../../events/domainEvents.js';
import {
  fetchTrackingFromProvider,
  getAvailableLogisticsProviders
} from '../../integrations/automation/logistics.provider.js';
import { LogisticsProviderConnection } from '../../models/LogisticsProviderConnection.js';
import { ShipmentMilestone } from '../../models/ShipmentMilestone.js';
import { ShipmentTracking } from '../../models/ShipmentTracking.js';
import { TrackingEvent } from '../../models/TrackingEvent.js';
import { shipmentRepository } from '../../repositories/shipment.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { decryptSecret } from '../../utils/cryptoVault.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';

function normalizeUtcDate(rawTime) {
  if (!rawTime) return new Date();
  const parsed = new Date(rawTime);
  if (Number.isNaN(parsed.getTime())) {
    throw ApiError.unprocessable(`Invalid provider timestamp "${rawTime}"`, 'INVALID_TRACKING_TIMESTAMP');
  }
  return new Date(parsed.toISOString());
}

class LogisticsService {
  getProviders() {
    return getAvailableLogisticsProviders();
  }

  async registerTracking({ companyId, userId, payload, requestMeta = {} }) {
    const shipment = await shipmentRepository.findByIdForCompany(payload.shipmentId, companyId);
    if (!shipment) {
      throw ApiError.notFound('Shipment not found in this company', 'SHIPMENT_NOT_FOUND');
    }

    let providerConnectionId = payload.providerConnectionId || null;
    if (providerConnectionId) {
      const conn = await LogisticsProviderConnection.findOne({ _id: providerConnectionId, companyId }).exec();
      if (!conn) {
        throw ApiError.notFound('Logistics provider connection not found', 'LOGISTICS_CONNECTION_NOT_FOUND');
      }
    }

    const tracking = await ShipmentTracking.create({
      companyId,
      shipmentId: shipment._id,
      providerConnectionId,
      provider: payload.provider,
      trackingNumber: payload.trackingNumber,
      carrierName: payload.carrierName || shipment.carrierName || '',
      transportMode: payload.transportMode || shipment.transportMode || 'SEA',
      containerNumber: payload.containerNumber || shipment.containerNumber || '',
      bookingReference: payload.bookingReference || shipment.bookingReference || '',
      billOfLadingRef: payload.billOfLadingRef || '',
      airWaybillRef: payload.airWaybillRef || '',
      registeredBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.SHIPMENT_TRACKING_REGISTERED,
      resourceType: 'ShipmentTracking',
      resourceId: tracking._id,
      metadata: {
        ...requestMeta,
        shipmentId: String(shipment._id),
        provider: tracking.provider,
        trackingNumber: tracking.trackingNumber
      }
    });

    return tracking;
  }

  async getTrackingById({ companyId, trackingId }) {
    const doc = await ShipmentTracking.findOne({ _id: trackingId, companyId, deletedAt: null }).exec();
    if (!doc) throw ApiError.notFound('Shipment tracking record not found', 'SHIPMENT_TRACKING_NOT_FOUND');
    return doc;
  }

  async listTrackings({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId, deletedAt: null };
    if (query.shipmentId) filter.shipmentId = query.shipmentId;
    if (query.provider) filter.provider = query.provider;
    if (query.trackingStatus) filter.trackingStatus = query.trackingStatus;

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      ShipmentTracking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      ShipmentTracking.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async syncTracking({ companyId, trackingId, userId, requestMeta = {} }) {
    const tracking = await this.getTrackingById({ companyId, trackingId });
    let apiEndpointUrl = '';
    let apiKey = '';

    if (tracking.providerConnectionId) {
      const conn = await LogisticsProviderConnection.findOne({
        _id: tracking.providerConnectionId,
        companyId
      }).exec();
      if (conn) {
        apiEndpointUrl = conn.apiEndpointUrl || '';
        apiKey = conn.encryptedApiKey ? decryptSecret(conn.encryptedApiKey) : '';
      }
    }

    let providerData;
    try {
      providerData = await fetchTrackingFromProvider({
        provider: tracking.provider,
        trackingNumber: tracking.trackingNumber,
        transportMode: tracking.transportMode,
        apiEndpointUrl,
        apiKey
      });
    } catch (err) {
      tracking.lastSyncStatus = 'FAILED';
      tracking.lastSyncError = err.message;
      await tracking.save();
      throw err;
    }

    if (providerData.estimatedDeparture) {
      tracking.estimatedDeparture = normalizeUtcDate(providerData.estimatedDeparture);
    }
    if (providerData.actualDeparture) {
      tracking.actualDeparture = normalizeUtcDate(providerData.actualDeparture);
    }
    if (providerData.estimatedArrival) {
      tracking.estimatedArrival = normalizeUtcDate(providerData.estimatedArrival);
    }
    if (providerData.actualArrival) {
      tracking.actualArrival = normalizeUtcDate(providerData.actualArrival);
    }
    if (providerData.status) {
      tracking.trackingStatus = String(providerData.status).toUpperCase();
    }
    tracking.isDelayed = Boolean(providerData.isDelayed);
    tracking.delayHours = Number(providerData.delayHours || 0);
    tracking.lastSyncStatus = 'SYNCED';
    tracking.lastSyncedAt = new Date();
    tracking.lastSyncError = '';
    await tracking.save();

    let newEventsCount = 0;
    let duplicateEventsSkipped = 0;

    for (const ev of providerData.events || []) {
      const eventTimeUtc = normalizeUtcDate(ev.timestamp);
      const hashInput = `${ev.eventCode || ''}|${ev.description}|${ev.location || ''}|${eventTimeUtc.toISOString()}`;
      const eventHash = crypto.createHash('sha256').update(hashInput).digest('hex');

      const existingEv = await TrackingEvent.findOne({
        companyId,
        shipmentTrackingId: tracking._id,
        eventHash
      }).exec();

      if (existingEv) {
        duplicateEventsSkipped += 1;
        continue;
      }

      const milestone = await ShipmentMilestone.create({
        companyId,
        shipmentId: tracking.shipmentId,
        milestoneType: (ev.eventCode || 'CARRIER_UPDATE').toUpperCase(),
        description: ev.description,
        actualDate: ev.isActual !== false ? eventTimeUtc : null,
        plannedDate: ev.isActual === false ? eventTimeUtc : null,
        status: ev.isActual !== false ? MILESTONE_STATUS.COMPLETED : MILESTONE_STATUS.IN_PROGRESS,
        source: 'CARRIER',
        notes: ev.location ? `Location: ${ev.location}` : '',
        createdBy: userId,
        updatedBy: userId
      });

      await TrackingEvent.create({
        companyId,
        shipmentTrackingId: tracking._id,
        shipmentId: tracking.shipmentId,
        eventHash,
        eventCode: ev.eventCode || 'CARRIER_UPDATE',
        description: ev.description,
        location: ev.location || '',
        eventTimeUtc,
        originalTimezone: ev.timezone || 'UTC',
        isActual: ev.isActual !== false,
        delayDetected: Boolean(ev.delayDetected),
        milestoneId: milestone._id,
        rawProviderPayload: ev
      });
      newEventsCount += 1;
    }

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.SHIPMENT_TRACKING_UPDATED,
      resourceType: 'ShipmentTracking',
      resourceId: tracking._id,
      metadata: {
        ...requestMeta,
        trackingStatus: tracking.trackingStatus,
        isDelayed: tracking.isDelayed,
        newEventsCount,
        duplicateEventsSkipped
      }
    });

    if (tracking.isDelayed) {
      await publishDomainEvent({
        companyId,
        eventType: DOMAIN_EVENT_TYPES.SHIPMENT_DELAYED,
        resourceType: 'Shipment',
        resourceId: tracking.shipmentId,
        actorId: userId,
        payload: { trackingId: String(tracking._id), delayHours: tracking.delayHours }
      });
    }

    if (tracking.actualArrival) {
      await publishDomainEvent({
        companyId,
        eventType: DOMAIN_EVENT_TYPES.SHIPMENT_ARRIVED,
        resourceType: 'Shipment',
        resourceId: tracking.shipmentId,
        actorId: userId,
        payload: { trackingId: String(tracking._id), actualArrival: tracking.actualArrival }
      });
    }

    return {
      tracking,
      newEventsCount,
      duplicateEventsSkipped
    };
  }

  async listEvents({ companyId, trackingId, query }) {
    await this.getTrackingById({ companyId, trackingId });
    const { page, limit } = parsePagination(query);
    const filter = { companyId, shipmentTrackingId: trackingId };
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      TrackingEvent.find(filter).sort({ eventTimeUtc: -1 }).skip(skip).limit(limit).exec(),
      TrackingEvent.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async deleteTracking({ companyId, trackingId }) {
    const tracking = await this.getTrackingById({ companyId, trackingId });
    tracking.deletedAt = new Date();
    await tracking.save();
  }
}

export const logisticsService = new LogisticsService();
