import crypto from 'node:crypto';
import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { EMAIL_PROVIDERS } from '../../constants/automation.js';
import { env } from '../../config/environment.js';
import {
  buildOAuthAuthorizeUrl,
  exchangeOAuthCode,
  fetchProviderMessages,
  getAvailableEmailProviders,
  refreshOAuthToken
} from '../../integrations/automation/emailOAuth.provider.js';
import { getAiServiceClient } from '../../integrations/ai/aiService.client.js';
import { EmailAttachment } from '../../models/EmailAttachment.js';
import { EmailBusinessLink } from '../../models/EmailBusinessLink.js';
import { EmailConnection } from '../../models/EmailConnection.js';
import { EmailMessage } from '../../models/EmailMessage.js';
import { buyerRepository } from '../../repositories/buyer.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { verifyEntityInCompany } from '../../utils/companyRefs.js';
import { decryptSecret, encryptSecret } from '../../utils/cryptoVault.js';
import { buildSearchRegex } from '../../utils/entityLookup.js';
import { validateAndSanitizeFilename } from '../../utils/fileSecurity.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';
import { enquiryService } from '../enquiry.service.js';

function hashState(rawState) {
  return crypto.createHash('sha256').update(String(rawState)).digest('hex');
}

class EmailIntegrationService {
  getProviders() {
    return getAvailableEmailProviders();
  }

  async connectAccount({ companyId, userId, payload, requestMeta = {} }) {
    const { provider, accountEmail, scopes = [] } = payload;

    const rawState = `${companyId}:${userId}:${crypto.randomUUID()}`;
    const oauthInfo =
      provider === EMAIL_PROVIDERS.RESEND
        ? { configured: true, status: 'api_key_outbound_only', authorizeUrl: null }
        : buildOAuthAuthorizeUrl({ provider, state: rawState });

    const conn = await EmailConnection.create({
      companyId,
      ownerUserId: userId,
      provider,
      accountEmail: accountEmail.toLowerCase(),
      status: provider === EMAIL_PROVIDERS.RESEND ? 'CONNECTED' : 'OAUTH_PENDING',
      scopes,
      oauthStateHash: hashState(rawState)
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.EMAIL_CONNECTION_CREATED,
      resourceType: 'EmailConnection',
      resourceId: conn._id,
      metadata: { ...requestMeta, provider, accountEmail: conn.accountEmail, status: conn.status }
    });

    return {
      connection: conn,
      oauth: {
        ...oauthInfo,
        state: rawState
      }
    };
  }

  async handleOAuthCallback({ companyId, userId, connectionId, code, state, requestMeta = {} }) {
    const conn = await EmailConnection.findOne({ _id: connectionId, companyId }).exec();
    if (!conn) {
      throw ApiError.notFound('Email connection not found', 'EMAIL_CONNECTION_NOT_FOUND');
    }

    if (!state || hashState(state) !== conn.oauthStateHash) {
      throw ApiError.forbidden('Invalid OAuth state parameter (CSRF check failed)', 'INVALID_OAUTH_STATE');
    }

    const tokenRes = await exchangeOAuthCode({ provider: conn.provider, code });
    const expiresInSec = Number(tokenRes.expires_in || 3600);

    conn.encryptedAccessToken = encryptSecret(tokenRes.access_token || '');
    if (tokenRes.refresh_token) {
      conn.encryptedRefreshToken = encryptSecret(tokenRes.refresh_token);
    }
    conn.tokenExpiresAt = new Date(Date.now() + expiresInSec * 1000);
    conn.status = 'CONNECTED';
    conn.oauthStateHash = '';
    conn.lastError = '';
    await conn.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.EMAIL_CONNECTION_CREATED,
      resourceType: 'EmailConnection',
      resourceId: conn._id,
      metadata: { ...requestMeta, provider: conn.provider, event: 'OAUTH_CONNECTED' }
    });

    return conn;
  }

  async disconnectConnection({ companyId, connectionId, userId, requestMeta = {} }) {
    const conn = await EmailConnection.findOne({ _id: connectionId, companyId }).exec();
    if (!conn) throw ApiError.notFound('Email connection not found', 'EMAIL_CONNECTION_NOT_FOUND');

    conn.status = 'DISCONNECTED';
    conn.encryptedAccessToken = '';
    conn.encryptedRefreshToken = '';
    conn.tokenExpiresAt = null;
    conn.disconnectedAt = new Date();
    await conn.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.EMAIL_CONNECTION_DISCONNECTED,
      resourceType: 'EmailConnection',
      resourceId: conn._id,
      metadata: { ...requestMeta, provider: conn.provider }
    });

    return conn;
  }

  async listConnections({ companyId }) {
    return EmailConnection.find({ companyId }).sort({ createdAt: -1 }).exec();
  }

  async _ensureFreshAccessToken(conn) {
    if (conn.status !== 'CONNECTED') {
      throw ApiError.unprocessable(
        `Email connection is in status ${conn.status}`,
        'EMAIL_CONNECTION_NOT_CONNECTED'
      );
    }

    const isExpired = conn.tokenExpiresAt && new Date(conn.tokenExpiresAt).getTime() <= Date.now() + 30000;
    if (!isExpired && conn.encryptedAccessToken) {
      return decryptSecret(conn.encryptedAccessToken);
    }

    const refresh = decryptSecret(conn.encryptedRefreshToken);
    if (!refresh) {
      conn.status = 'TOKEN_EXPIRED';
      await conn.save();
      throw ApiError.unprocessable('OAuth refresh token unavailable; reconnect email account', 'OAUTH_REFRESH_REQUIRED');
    }

    const refreshed = await refreshOAuthToken({ provider: conn.provider, refreshToken: refresh });
    conn.encryptedAccessToken = encryptSecret(refreshed.access_token || '');
    if (refreshed.refresh_token) {
      conn.encryptedRefreshToken = encryptSecret(refreshed.refresh_token);
    }
    conn.tokenExpiresAt = new Date(Date.now() + Number(refreshed.expires_in || 3600) * 1000);
    await conn.save();
    return refreshed.access_token;
  }

  async syncConnectionMessages({ companyId, connectionId, userId, query = '', requestMeta = {} }) {
    const conn = await EmailConnection.findOne({ _id: connectionId, companyId }).exec();
    if (!conn) throw ApiError.notFound('Email connection not found', 'EMAIL_CONNECTION_NOT_FOUND');

    const accessToken = await this._ensureFreshAccessToken(conn);
    const providerMessages = await fetchProviderMessages({
      provider: conn.provider,
      accessToken,
      query
    });

    const maxBytes = env.EMAIL_MAX_ATTACHMENT_SIZE_MB * 1024 * 1024;
    let importedCount = 0;
    let skippedDuplicates = 0;
    const importedMessages = [];

    for (const msg of providerMessages || []) {
      const existing = await EmailMessage.findOne({
        companyId,
        connectionId: conn._id,
        providerMessageId: msg.providerMessageId
      }).exec();

      if (existing) {
        skippedDuplicates += 1;
        continue;
      }

      // Classify untrusted email body/subject safely
      const aiRes = await getAiServiceClient().classifyEmail({
        subject: msg.subject || '',
        fromAddress: msg.fromAddress || '',
        bodyText: msg.bodyText || ''
      });

      const createdMsg = await EmailMessage.create({
        companyId,
        connectionId: conn._id,
        providerMessageId: msg.providerMessageId,
        threadId: msg.threadId || '',
        direction: msg.direction || 'INBOUND',
        fromAddress: msg.fromAddress,
        fromName: msg.fromName || '',
        toAddresses: msg.toAddresses || [conn.accountEmail],
        ccAddresses: msg.ccAddresses || [],
        subject: msg.subject || '',
        snippet: (msg.bodyText || '').slice(0, 300),
        bodyText: msg.bodyText || '',
        receivedAt: msg.receivedAt ? new Date(msg.receivedAt) : new Date(),
        hasAttachments: Array.isArray(msg.attachments) && msg.attachments.length > 0,
        aiClassification: aiRes.available && aiRes.data
          ? {
              intent: aiRes.data.intent || 'UNCLASSIFIED',
              confidence: aiRes.data.confidence ?? null,
              extractedDestination: aiRes.data.extractedDestination || '',
              suggestedResponseType: aiRes.data.suggestedResponseType || '',
              isSuggestionOnly: true
            }
          : {
              intent: /quote|enquiry|inquiry|rfq/i.test(`${msg.subject || ''} ${msg.bodyText || ''}`)
                ? 'POTENTIAL_ENQUIRY'
                : 'GENERAL_COMMUNICATION',
              confidence: 0.65,
              isSuggestionOnly: true
            }
      });

      for (const att of msg.attachments || []) {
        let validationStatus = 'VALID';
        let rejectionReason = '';

        if ((att.fileSize || 0) > maxBytes) {
          validationStatus = 'REJECTED_SIZE';
          rejectionReason = `Exceeds ${env.EMAIL_MAX_ATTACHMENT_SIZE_MB} MB limit`;
        } else {
          try {
            validateAndSanitizeFilename(att.fileName || 'attachment.pdf', att.mimeType || 'application/pdf');
          } catch (err) {
            validationStatus = 'REJECTED_TYPE';
            rejectionReason = err.message;
          }
        }

        await EmailAttachment.create({
          companyId,
          emailMessageId: createdMsg._id,
          providerAttachmentId: att.providerAttachmentId || crypto.randomUUID(),
          fileName: att.fileName || 'attachment',
          mimeType: att.mimeType || 'application/octet-stream',
          fileSize: att.fileSize || 0,
          validationStatus,
          rejectionReason
        });
      }

      importedCount += 1;
      importedMessages.push(createdMsg);

      await auditService.record({
        companyId,
        userId,
        action: AUDIT_ACTIONS.EMAIL_MESSAGE_IMPORTED,
        resourceType: 'EmailMessage',
        resourceId: createdMsg._id,
        metadata: { ...requestMeta, providerMessageId: msg.providerMessageId, intent: createdMsg.aiClassification.intent }
      });
    }

    conn.lastSyncedAt = new Date();
    await conn.save();

    return {
      connectionId: String(conn._id),
      importedCount,
      skippedDuplicates,
      messages: importedMessages
    };
  }

  async listMessages({ companyId, connectionId, query }) {
    const conn = await EmailConnection.findOne({ _id: connectionId, companyId }).exec();
    if (!conn) throw ApiError.notFound('Email connection not found', 'EMAIL_CONNECTION_NOT_FOUND');

    const { page, limit } = parsePagination(query);
    const filter = { companyId, connectionId };
    if (query.search) {
      const regex = buildSearchRegex(query.search);
      if (regex) {
        filter.$or = [{ subject: regex }, { fromAddress: regex }, { snippet: regex }];
      }
    }

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      EmailMessage.find(filter).sort({ receivedAt: -1 }).skip(skip).limit(limit).exec(),
      EmailMessage.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async getMessageById({ companyId, connectionId, messageId }) {
    const msg = await EmailMessage.findOne({ _id: messageId, companyId, connectionId }).exec();
    if (!msg) throw ApiError.notFound('Email message not found', 'EMAIL_MESSAGE_NOT_FOUND');
    const [attachments, links] = await Promise.all([
      EmailAttachment.find({ companyId, emailMessageId: msg._id }).exec(),
      EmailBusinessLink.find({ companyId, emailMessageId: msg._id }).exec()
    ]);
    return { message: msg, attachments, links };
  }

  async linkMessage({ companyId, messageId, userId, payload, requestMeta = {} }) {
    const msg = await EmailMessage.findOne({ _id: messageId, companyId }).exec();
    if (!msg) throw ApiError.notFound('Email message not found', 'EMAIL_MESSAGE_NOT_FOUND');

    await verifyEntityInCompany(companyId, payload.entityType, payload.entityId);

    const link = await EmailBusinessLink.findOneAndUpdate(
      { companyId, emailMessageId: msg._id, entityType: payload.entityType, entityId: payload.entityId },
      { $setOnInsert: { linkedBy: userId } },
      { upsert: true, new: true }
    ).exec();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.EMAIL_MESSAGE_LINKED,
      resourceType: 'EmailBusinessLink',
      resourceId: link._id,
      metadata: { ...requestMeta, entityType: payload.entityType, entityId: String(payload.entityId) }
    });

    return link;
  }

  async createEnquiryDraftFromMessage({ companyId, messageId, userId, payload = {}, requestMeta = {} }) {
    const msg = await EmailMessage.findOne({ _id: messageId, companyId }).exec();
    if (!msg) throw ApiError.notFound('Email message not found', 'EMAIL_MESSAGE_NOT_FOUND');

    // Resolve or match Buyer in companyId
    let buyerId = payload.buyerId;
    if (!buyerId) {
      const buyer = await buyerRepository.findOneForCompany(companyId, { email: msg.fromAddress });
      if (!buyer) {
        throw ApiError.unprocessable(
          `No Buyer with email "${msg.fromAddress}" exists in this company; supply buyerId explicitly`,
          'BUYER_MATCH_REQUIRED'
        );
      }
      buyerId = buyer._id;
    }

    const products =
      payload.products?.length > 0
        ? payload.products
        : [
            {
              productName: msg.subject || 'Email Requested Product (Verify Specifications)',
              requestedQuantity: 1,
              unitOfMeasurement: 'UNIT',
              specifications: msg.snippet || ''
            }
          ];

    const enquiry = await enquiryService.createEnquiry({
      companyId,
      userId,
      payload: {
        buyerId,
        enquirySource: 'EMAIL',
        destinationCountry: payload.destinationCountry || msg.aiClassification?.extractedDestination || 'PENDING_CONFIRMATION',
        products,
        description: `Drafted from email (${msg.fromAddress}): ${msg.subject}\n${msg.snippet}`,
        notes: 'Created as draft from email intake; verify specifications before quoting.'
      },
      requestMeta
    });

    msg.enquiryDraftId = enquiry._id;
    await msg.save();

    await EmailBusinessLink.findOneAndUpdate(
      { companyId, emailMessageId: msg._id, entityType: 'ENQUIRY', entityId: enquiry._id },
      { $setOnInsert: { linkedBy: userId } },
      { upsert: true }
    ).exec();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.ENQUIRY_DRAFT_CREATED_FROM_EMAIL,
      resourceType: 'Enquiry',
      resourceId: enquiry._id,
      metadata: { ...requestMeta, emailMessageId: String(msg._id), enquiryNumber: enquiry.enquiryNumber }
    });

    return enquiry;
  }
}

export const emailIntegrationService = new EmailIntegrationService();
