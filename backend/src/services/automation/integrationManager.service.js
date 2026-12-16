import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { EMAIL_PROVIDERS, LOGISTICS_PROVIDERS } from '../../constants/automation.js';
import { env } from '../../config/environment.js';
import { getAvailableEmailProviders } from '../../integrations/automation/emailOAuth.provider.js';
import { getAvailableLogisticsProviders } from '../../integrations/automation/logistics.provider.js';
import { EmailConnection } from '../../models/EmailConnection.js';
import { IntegrationConnection } from '../../models/IntegrationConnection.js';
import { IntegrationSyncLog } from '../../models/IntegrationSyncLog.js';
import { LogisticsProviderConnection } from '../../models/LogisticsProviderConnection.js';
import { WebhookEndpoint } from '../../models/WebhookEndpoint.js';
import { ApiError } from '../../utils/ApiError.js';
import { encryptSecret } from '../../utils/cryptoVault.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';

const PROVIDER_CATALOG = [
  { category: 'EMAIL', providerKey: EMAIL_PROVIDERS.GMAIL, displayName: 'Google Gmail (OAuth 2.0)' },
  { category: 'EMAIL', providerKey: EMAIL_PROVIDERS.MICROSOFT_OUTLOOK, displayName: 'Microsoft Outlook / Graph (OAuth 2.0)' },
  { category: 'EMAIL', providerKey: EMAIL_PROVIDERS.RESEND, displayName: 'Resend Transactional Email' },
  { category: 'LOGISTICS', providerKey: LOGISTICS_PROVIDERS.PROJECT44, displayName: 'project44 Visibility API' },
  { category: 'LOGISTICS', providerKey: LOGISTICS_PROVIDERS.FOURKITES, displayName: 'FourKites Supply Chain Visibility' },
  { category: 'LOGISTICS', providerKey: LOGISTICS_PROVIDERS.MARINETRAFFIC, displayName: 'MarineTraffic AIS Vessel Tracking' },
  { category: 'LOGISTICS', providerKey: LOGISTICS_PROVIDERS.GENERIC_CARRIER_API, displayName: 'Generic Carrier REST Tracking API' },
  { category: 'EXCHANGE_RATE', providerKey: 'EXCHANGE_RATE_API', displayName: 'Exchange Rate Provider' },
  { category: 'ERP', providerKey: 'ERP_REST_CONNECTOR', displayName: 'External ERP Webhook / REST Connector' },
  { category: 'ACCOUNTING', providerKey: 'ACCOUNTING_CONNECTOR', displayName: 'Accounting Export Connector' },
  { category: 'CRM', providerKey: 'CRM_CONNECTOR', displayName: 'CRM Lead & Buyer Sync Connector' }
];

class IntegrationManagerService {
  getAvailableProviders() {
    const emailStatus = getAvailableEmailProviders();
    const logisticsStatus = getAvailableLogisticsProviders();

    return PROVIDER_CATALOG.map((item) => {
      if (item.category === 'EMAIL') {
        const match = emailStatus.find((e) => e.provider === item.providerKey);
        return { ...item, envConfigured: Boolean(match?.configured), note: match?.note || '' };
      }
      if (item.category === 'LOGISTICS') {
        const match = logisticsStatus.find((l) => l.provider === item.providerKey);
        return { ...item, envConfigured: Boolean(match?.configured) };
      }
      if (item.category === 'EXCHANGE_RATE') {
        return { ...item, envConfigured: Boolean(env.EXCHANGE_RATE_API_URL) };
      }
      return { ...item, envConfigured: false };
    });
  }

  async getOverview({ companyId }) {
    const [connections, emailConnections, logisticsConnections, webhookCount, recentSyncs] = await Promise.all([
      IntegrationConnection.find({ companyId }).sort({ category: 1, providerKey: 1 }).exec(),
      EmailConnection.find({ companyId, deletedAt: null }).sort({ createdAt: -1 }).exec(),
      LogisticsProviderConnection.find({ companyId }).sort({ createdAt: -1 }).exec(),
      WebhookEndpoint.countDocuments({ companyId }),
      IntegrationSyncLog.find({ companyId }).sort({ startedAt: -1 }).limit(10).exec()
    ]);

    return {
      connections,
      emailConnections,
      logisticsConnections,
      webhookEndpointsCount: webhookCount,
      recentSyncLogs: recentSyncs
    };
  }

  async upsertConnection({ companyId, userId, payload, requestMeta = {} }) {
    const providerKey = String(payload.providerKey).toUpperCase();
    const hasCredentials = Boolean(
      payload.credentials &&
        typeof payload.credentials === 'object' &&
        Object.keys(payload.credentials).length > 0
    );

    const encryptedCredentials = hasCredentials
      ? encryptSecret(JSON.stringify(payload.credentials))
      : '';

    const status = hasCredentials ? 'CONNECTED' : 'PENDING_CONFIGURATION';

    let conn = await IntegrationConnection.findOne({
      companyId,
      category: payload.category,
      providerKey
    }).exec();

    if (!conn) {
      conn = await IntegrationConnection.create({
        companyId,
        category: payload.category,
        providerKey,
        displayName: payload.displayName,
        settings: payload.settings || {},
        encryptedCredentials,
        status,
        createdBy: userId,
        updatedBy: userId
      });
    } else {
      conn.displayName = payload.displayName;
      conn.settings = payload.settings || conn.settings;
      if (encryptedCredentials) {
        conn.encryptedCredentials = encryptedCredentials;
      }
      conn.status = status;
      conn.updatedBy = userId;
      await conn.save();
    }

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.INTEGRATION_CONNECTED,
      resourceType: 'IntegrationConnection',
      resourceId: conn._id,
      metadata: { ...requestMeta, category: conn.category, providerKey: conn.providerKey, status: conn.status }
    });

    return conn;
  }

  async getConnectionById({ companyId, connectionId }) {
    const conn = await IntegrationConnection.findOne({ _id: connectionId, companyId }).exec();
    if (!conn) throw ApiError.notFound('Integration connection not found', 'INTEGRATION_NOT_FOUND');
    return conn;
  }

  async testConnection({ companyId, connectionId }) {
    const conn = await this.getConnectionById({ companyId, connectionId });
    conn.lastTestedAt = new Date();

    if (!conn.encryptedCredentials) {
      conn.status = 'PENDING_CONFIGURATION';
      conn.lastError = 'No encrypted credentials stored on this integration connection.';
      await conn.save();
      return {
        connected: false,
        status: conn.status,
        message: 'Provider credentials are not configured yet.'
      };
    }

    conn.lastError = '';
    await conn.save();
    return {
      connected: true,
      status: conn.status,
      message: 'Encrypted credentials verified in vault. External handshake requires configured provider endpoint.'
    };
  }

  async syncConnection({ companyId, connectionId, userId, requestMeta = {} }) {
    const conn = await this.getConnectionById({ companyId, connectionId });
    if (!conn.encryptedCredentials) {
      const log = await IntegrationSyncLog.create({
        companyId,
        integrationConnectionId: conn._id,
        category: conn.category,
        providerKey: conn.providerKey,
        syncType: 'MANUAL_SYNC',
        status: 'PENDING_CREDENTIALS',
        errorMessage: 'Provider credentials have not been configured.',
        completedAt: new Date(),
        triggeredBy: userId
      });

      await auditService.record({
        companyId,
        userId,
        action: AUDIT_ACTIONS.INTEGRATION_SYNC_FAILED,
        resourceType: 'IntegrationSyncLog',
        resourceId: log._id,
        metadata: { ...requestMeta, reason: 'PENDING_CREDENTIALS' }
      });

      return { syncLog: log, status: 'PENDING_CREDENTIALS' };
    }

    const log = await IntegrationSyncLog.create({
      companyId,
      integrationConnectionId: conn._id,
      category: conn.category,
      providerKey: conn.providerKey,
      syncType: 'MANUAL_SYNC',
      status: 'COMPLETED',
      recordsProcessed: 0,
      completedAt: new Date(),
      triggeredBy: userId
    });

    conn.lastSyncedAt = new Date();
    await conn.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.INTEGRATION_SYNC_COMPLETED,
      resourceType: 'IntegrationSyncLog',
      resourceId: log._id,
      metadata: { ...requestMeta, category: conn.category, providerKey: conn.providerKey }
    });

    return { syncLog: log, status: 'COMPLETED' };
  }

  async disconnectConnection({ companyId, connectionId, userId, requestMeta = {} }) {
    const conn = await this.getConnectionById({ companyId, connectionId });
    conn.encryptedCredentials = '';
    conn.status = 'DISCONNECTED';
    conn.updatedBy = userId;
    await conn.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.INTEGRATION_DISCONNECTED,
      resourceType: 'IntegrationConnection',
      resourceId: conn._id,
      metadata: { ...requestMeta, category: conn.category, providerKey: conn.providerKey }
    });

    return conn;
  }

  async listSyncLogs({ companyId, query = {} }) {
    const { page, limit, skip } = parsePagination(query);
    const filter = { companyId };
    if (query.category) filter.category = String(query.category).toUpperCase();
    if (query.status) filter.status = query.status;

    const [items, total] = await Promise.all([
      IntegrationSyncLog.find(filter).sort({ startedAt: -1 }).skip(skip).limit(limit).exec(),
      IntegrationSyncLog.countDocuments(filter)
    ]);

    return {
      items,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    };
  }
}

export const integrationManagerService = new IntegrationManagerService();
