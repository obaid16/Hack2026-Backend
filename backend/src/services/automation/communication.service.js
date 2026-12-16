import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { GENERATION_STATUS } from '../../constants/documentGeneration.js';
import { QUOTATION_STATUS } from '../../constants/statuses.js';
import { ResendEmailProvider } from '../../integrations/email/resend.provider.js';
import { CommunicationLog } from '../../models/CommunicationLog.js';
import { CommunicationTemplate } from '../../models/CommunicationTemplate.js';
import { companyRepository } from '../../repositories/company.repository.js';
import { documentRepository } from '../../repositories/document.repository.js';
import { generatedDocumentRepository } from '../../repositories/generatedDocument.repository.js';
import { quotationRepository } from '../../repositories/quotation.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';

let communicationProviderOverride = null;

export function setCommunicationProviderOverride(mockProvider) {
  communicationProviderOverride = mockProvider;
}

export function resetCommunicationProviderOverride() {
  communicationProviderOverride = null;
}

const defaultEmailProvider = new ResendEmailProvider();

function renderTemplateString(tpl, variables = {}, company = {}) {
  const safeVars = {
    ...variables,
    companyName: company.companyName || variables.companyName || ''
  };
  const missingPlaceholders = [];
  const rendered = String(tpl || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key) => {
    const val = safeVars[key];
    if (val === undefined || val === null || String(val).trim() === '') {
      missingPlaceholders.push(key);
      return `{{${key}}}`;
    }
    return String(val);
  });

  return { rendered, missingPlaceholders: [...new Set(missingPlaceholders)] };
}

class CommunicationService {
  async listTemplates({ companyId }) {
    return CommunicationTemplate.find({ companyId }).sort({ templateKey: 1, version: -1 }).exec();
  }

  async createTemplate({ companyId, userId, payload }) {
    const key = String(payload.templateKey).toUpperCase();
    const existing = await CommunicationTemplate.findOne({ companyId, templateKey: key })
      .sort({ version: -1 })
      .exec();
    const version = existing ? existing.version + 1 : 1;

    return CommunicationTemplate.create({
      ...payload,
      companyId,
      templateKey: key,
      version,
      createdBy: userId,
      updatedBy: userId
    });
  }

  async updateTemplate({ companyId, templateId, userId, payload }) {
    const tpl = await CommunicationTemplate.findOne({ _id: templateId, companyId }).exec();
    if (!tpl) throw ApiError.notFound('Communication template not found', 'TEMPLATE_NOT_FOUND');
    Object.assign(tpl, payload, { updatedBy: userId });
    await tpl.save();
    return tpl;
  }

  async previewCommunication({ companyId, payload }) {
    const company = await companyRepository.findById(companyId);
    let subjectTpl = payload.subject || '';
    let bodyTpl = payload.body || '';
    let requiredPlaceholders = [];

    if (payload.templateId) {
      const tpl = await CommunicationTemplate.findOne({ _id: payload.templateId, companyId }).exec();
      if (!tpl) throw ApiError.notFound('Communication template not found', 'TEMPLATE_NOT_FOUND');
      subjectTpl = tpl.subjectTemplate;
      bodyTpl = tpl.bodyTemplate;
      requiredPlaceholders = tpl.requiredPlaceholders || [];
    }

    const subRes = renderTemplateString(subjectTpl, payload.variables, company);
    const bodyRes = renderTemplateString(bodyTpl, payload.variables, company);

    const missing = [
      ...new Set([
        ...subRes.missingPlaceholders,
        ...bodyRes.missingPlaceholders,
        ...requiredPlaceholders.filter((k) => !payload.variables?.[k])
      ])
    ];

    if (missing.length > 0) {
      throw ApiError.unprocessable(
        `Missing required template placeholder values: ${missing.join(', ')}`,
        'MISSING_TEMPLATE_PLACEHOLDERS',
        { missing }
      );
    }

    return {
      subject: subRes.rendered,
      bodyText: bodyRes.rendered,
      bodyHtml: `<p>${bodyRes.rendered.replace(/\n/g, '<br/>')}</p>`
    };
  }

  async sendCommunication({ companyId, userId, payload, requestMeta = {} }) {
    // 1. Validate attachment Document IDs strictly inside companyId
    for (const docId of payload.attachmentDocumentIds || []) {
      const doc = await documentRepository.findByIdForCompany(docId, companyId);
      if (!doc) {
        throw ApiError.notFound(
          `Attachment document ${docId} does not exist in this company`,
          'DOCUMENT_NOT_FOUND'
        );
      }
    }

    // 2. Enforce approval rules before sending quotations or generated commercial invoices
    const relType = String(payload.relatedEntityType || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (relType === 'QUOTATION' && payload.relatedEntityId) {
      const quot = await quotationRepository.findByIdForCompany(payload.relatedEntityId, companyId);
      if (!quot) throw ApiError.notFound('Quotation not found in this company', 'QUOTATION_NOT_FOUND');
      if (![QUOTATION_STATUS.APPROVED, QUOTATION_STATUS.SENT, QUOTATION_STATUS.ACCEPTED].includes(quot.status)) {
        throw ApiError.unprocessable(
          `Quotation in status ${quot.status} must be approved before external communication`,
          'QUOTATION_NOT_APPROVED_FOR_SEND'
        );
      }
    } else if (relType === 'GENERATEDDOCUMENT' && payload.relatedEntityId) {
      const gdoc = await generatedDocumentRepository.findByIdForCompany(payload.relatedEntityId, companyId);
      if (!gdoc) throw ApiError.notFound('Generated document not found in this company', 'GENERATED_DOCUMENT_NOT_FOUND');
      if (gdoc.status !== GENERATION_STATUS.APPROVED) {
        throw ApiError.unprocessable(
          `Generated document in status ${gdoc.status} must be approved before sending externally`,
          'DOCUMENT_NOT_APPROVED_FOR_SEND'
        );
      }
    }

    const rendered = await this.previewCommunication({ companyId, payload });
    const provider = communicationProviderOverride || defaultEmailProvider;

    const sendRes = await provider.sendEmail({
      to: payload.recipientEmail,
      subject: rendered.subject,
      html: rendered.bodyHtml,
      text: rendered.bodyText
    });

    const logStatus = sendRes.sent
      ? 'SENT'
      : sendRes.status === 'pending_integration'
        ? 'PENDING_INTEGRATION'
        : 'FAILED';

    const logEntry = await CommunicationLog.create({
      companyId,
      templateId: payload.templateId || null,
      templateType: payload.templateType || '',
      recipientType: payload.recipientType || 'BUYER',
      recipientId: payload.recipientId || null,
      recipientEmail: payload.recipientEmail,
      ccEmails: payload.ccEmails || [],
      subject: rendered.subject,
      bodyHtml: rendered.bodyHtml,
      bodyText: rendered.bodyText,
      attachmentDocumentIds: payload.attachmentDocumentIds || [],
      relatedEntityType: payload.relatedEntityType || '',
      relatedEntityId: payload.relatedEntityId || null,
      provider: sendRes.provider || provider.name,
      providerMessageId: sendRes.messageId || '',
      status: logStatus,
      providerResponse: sendRes,
      approvedBy: userId,
      sentBy: userId,
      sentAt: sendRes.sent ? new Date() : null
    });

    await auditService.record({
      companyId,
      userId,
      action: sendRes.sent ? AUDIT_ACTIONS.COMMUNICATION_SENT : AUDIT_ACTIONS.COMMUNICATION_FAILED,
      resourceType: 'CommunicationLog',
      resourceId: logEntry._id,
      metadata: {
        ...requestMeta,
        recipientEmail: payload.recipientEmail,
        status: logStatus,
        provider: logEntry.provider
      }
    });

    return logEntry;
  }

  async listHistory({ companyId, query }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId };
    if (query.relatedEntityType) filter.relatedEntityType = query.relatedEntityType;
    if (query.relatedEntityId) filter.relatedEntityId = query.relatedEntityId;
    if (query.status) filter.status = query.status;

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      CommunicationLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      CommunicationLog.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async getById({ companyId, communicationId }) {
    const doc = await CommunicationLog.findOne({ _id: communicationId, companyId }).exec();
    if (!doc) throw ApiError.notFound('Communication log not found', 'COMMUNICATION_NOT_FOUND');
    return doc;
  }
}

export const communicationService = new CommunicationService();
