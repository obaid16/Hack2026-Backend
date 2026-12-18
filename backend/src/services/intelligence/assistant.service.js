import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { EXTRACTION_REVIEW_DECISION } from '../../constants/processingStatuses.js';
import { HS_REVIEW_STATUS } from '../../constants/statuses.js';
import { FINDING_STATUS } from '../../constants/validations.js';
import { getAiServiceClient } from '../../integrations/ai/aiService.client.js';
import { AssistantConversation } from '../../models/AssistantConversation.js';
import { ComplianceAssessment } from '../../models/ComplianceAssessment.js';
import { ExportCostEstimate } from '../../models/ExportCostEstimate.js';
import { MarketIntelligenceReport } from '../../models/MarketIntelligenceReport.js';
import { Reminder } from '../../models/Reminder.js';
import { RiskAssessment } from '../../models/RiskAssessment.js';
import { ValidationFinding } from '../../models/ValidationFinding.js';
import { documentRepository } from '../../repositories/document.repository.js';
import { documentProcessingRepository } from '../../repositories/documentProcessing.repository.js';
import { generatedDocumentRepository } from '../../repositories/generatedDocument.repository.js';
import { orderRepository } from '../../repositories/order.repository.js';
import { productRepository } from '../../repositories/product.repository.js';
import { quotationRepository } from '../../repositories/quotation.repository.js';
import { shipmentRepository } from '../../repositories/shipment.repository.js';
import { validationRunRepository } from '../../repositories/validationRun.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';

class ExportAssistantService {
  /**
   * Retrieves strictly tenant-scoped verified context for the active company.
   * Never retrieves cross-company data or treats unreviewed AI extractions as verified facts.
   */
  async _retrieveTenantContext({ companyId, entityType = '', entityId = null }) {
    const verifiedFacts = [];
    const officialSources = [];
    const estimatedCalculations = [];
    const missingOrUnavailable = [];
    const recommendedActions = [];

    if (entityType === 'SHIPMENT' && entityId) {
      const shipment = await shipmentRepository.findByIdForCompany(entityId, companyId);
      if (!shipment) throw ApiError.notFound('Shipment not found in this company', 'SHIPMENT_NOT_FOUND');
      verifiedFacts.push({
        sourceLabel: `Shipment ${shipment.shipmentNumber}`,
        sourceId: String(shipment._id),
        summary: `Origin: ${shipment.originCountry || 'N/A'} (${shipment.originPort || 'Port N/A'}), Destination: ${shipment.destinationCountry || 'N/A'} (${shipment.destinationPort || 'Port N/A'}), Mode: ${shipment.transportMode || 'SEA'}, Incoterm: ${shipment.incoterm || 'N/A'}, Status: ${shipment.shipmentStatus}`
      });
      recommendedActions.push({ label: 'Manage Shipment & Milestones', href: '/shipments' });
    } else if (entityType === 'ORDER' && entityId) {
      const order = await orderRepository.findByIdForCompany(entityId, companyId);
      if (!order) throw ApiError.notFound('Order not found in this company', 'ORDER_NOT_FOUND');
      verifiedFacts.push({
        sourceLabel: `Order ${order.orderNumber}`,
        sourceId: String(order._id),
        summary: `PO: ${order.purchaseOrderNumber || 'N/A'}, Currency: ${order.currency}, Total: ${order.totalAmount}, Incoterm: ${order.incoterm || 'N/A'}, Status: ${order.orderStatus}, Items: ${(order.lineItems || []).length}`
      });
      if (['DRAFT', 'PO_RECEIVED', 'UNDER_REVIEW'].includes(order.orderStatus)) {
        recommendedActions.push({ label: 'Confirm Order', href: '/orders' });
      } else {
        recommendedActions.push({ label: 'Open Orders Workspace', href: '/orders' });
      }
    } else if (entityType === 'PRODUCT' && entityId) {
      const product = await productRepository.findByIdForCompany(entityId, companyId);
      if (!product) throw ApiError.notFound('Product not found in this company', 'PRODUCT_NOT_FOUND');
      if (product.hsCodeReviewStatus === HS_REVIEW_STATUS.VERIFIED && product.selectedHsCode) {
        verifiedFacts.push({
          sourceLabel: `Product ${product.productName}`,
          sourceId: String(product._id),
          summary: `SKU: ${product.SKU || 'N/A'}, Verified HS Code: ${product.selectedHsCode}, Origin: ${product.countryOfOrigin || 'N/A'}`
        });
      } else {
        verifiedFacts.push({
          sourceLabel: `Product ${product.productName}`,
          sourceId: String(product._id),
          summary: `SKU: ${product.SKU || 'N/A'}, HS Code status: ${product.hsCodeReviewStatus} (awaiting human verification)`
        });
        missingOrUnavailable.push(`Verified HS classification for "${product.productName}".`);
      }
      recommendedActions.push({ label: 'Review HS Classification', href: `/intelligence?tab=hs&productId=${product._id}` });
    } else if (entityType === 'QUOTATION' && entityId) {
      const quotation = await quotationRepository.findByIdForCompany(entityId, companyId);
      if (!quotation) throw ApiError.notFound('Quotation not found in this company', 'QUOTATION_NOT_FOUND');
      verifiedFacts.push({
        sourceLabel: `Quotation ${quotation.quotationNumber}`,
        sourceId: String(quotation._id),
        summary: `Currency: ${quotation.currency}, Total: ${quotation.totalAmount}, Incoterm: ${quotation.incoterm || 'N/A'}, Status: ${quotation.status}, Version: v${quotation.version || 1}`
      });
      recommendedActions.push({ label: 'Manage Quotation', href: '/quotations' });
    } else if (entityType === 'DOCUMENT' && entityId) {
      const doc = await documentRepository.findByIdForCompany(entityId, companyId);
      if (!doc) throw ApiError.notFound('Document not found in this company', 'DOCUMENT_NOT_FOUND');
      verifiedFacts.push({
        sourceLabel: `Document ${doc.documentNumber || doc.originalFileName}`,
        sourceId: String(doc._id),
        summary: `Title: ${doc.documentTitle || doc.originalFileName}, Category: ${doc.category}, Status: ${doc.status}, Linked: ${doc.entityType}`
      });
      const latestProc = await documentProcessingRepository.model
        .findOne({ companyId, documentId: doc._id })
        .sort({ createdAt: -1 })
        .lean()
        .exec();
      if (latestProc) {
        const missingList = (latestProc.missingFields || []).map((mf) => mf.fieldLabel || mf.fieldKey).slice(0, 5);
        if (latestProc.reviewDecision === EXTRACTION_REVIEW_DECISION.APPROVED) {
          verifiedFacts.push({
            sourceLabel: `Approved Extraction ${latestProc.processingNumber}`,
            sourceId: String(latestProc._id),
            summary: `Type: ${latestProc.detectedDocumentType}, Fields: ${(latestProc.extractedFields || []).length} approved`
          });
        } else {
          missingOrUnavailable.push(
            `Extraction ${latestProc.processingNumber} (${latestProc.detectedDocumentType}) is ${latestProc.reviewDecision || 'PENDING_REVIEW'} and still requires human approval.`
          );
        }
        if (missingList.length > 0) {
          missingOrUnavailable.push(`Missing fields flagged during extraction: ${missingList.join(', ')}`);
        }
      }
      recommendedActions.push({ label: 'Open Document Review', href: '/documents' });
    } else if (entityType === 'VALIDATION' && entityId) {
      const run = await validationRunRepository.findByIdForCompany(entityId, companyId);
      if (!run) throw ApiError.notFound('Validation run not found in this company', 'VALIDATION_RUN_NOT_FOUND');
      verifiedFacts.push({
        sourceLabel: `Validation ${run.validationNumber}`,
        sourceId: String(run._id),
        summary: `Profile: ${run.validationProfile}, Result: ${run.overallResult}, Blocking issues: ${run.blockingIssueCount}, Stale: ${Boolean(run.isStale)}`
      });
      recommendedActions.push({ label: 'Resolve Discrepancies', href: '/validations' });
    }

    // Broad company-scoped operational snapshot for general/task/shipment/discrepancy questions
    const [
      quotations,
      orders,
      shipments,
      pendingDocs,
      openFindings,
      pendingReminders,
      pendingHsProducts,
      verifiedHsProducts,
    ] = await Promise.all([
      quotationRepository.model
        .find({ companyId, deletedAt: null })
        .sort({ createdAt: -1 })
        .limit(6)
        .lean()
        .exec(),
      orderRepository.model
        .find({ companyId, deletedAt: null })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean()
        .exec(),
      shipmentRepository.model
        .find({ companyId, deletedAt: null })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean()
        .exec(),
      documentRepository.model
        .find({ companyId, deletedAt: null, status: { $in: ['UPLOAD_PENDING', 'UNDER_REVIEW', 'QUARANTINED'] } })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean()
        .exec(),
      ValidationFinding.find({
        companyId,
        status: { $in: [FINDING_STATUS.OPEN, FINDING_STATUS.UNDER_REVIEW, FINDING_STATUS.REOPENED] },
      })
        .sort({ createdAt: -1 })
        .limit(6)
        .lean()
        .exec(),
      Reminder.find({ companyId, status: 'PENDING' })
        .sort({ dueAt: 1 })
        .limit(5)
        .lean()
        .exec(),
      productRepository.model
        .find({ companyId, deletedAt: null, hsCodeReviewStatus: { $ne: HS_REVIEW_STATUS.VERIFIED } })
        .limit(5)
        .lean()
        .exec(),
      productRepository.model
        .find({ companyId, deletedAt: null, hsCodeReviewStatus: HS_REVIEW_STATUS.VERIFIED })
        .limit(6)
        .lean()
        .exec(),
    ]);

    const pendingQuotes = quotations.filter((q) => ['DRAFT', 'UNDER_REVIEW'].includes(q.status));
    if (pendingQuotes.length > 0) {
      verifiedFacts.push({
        sourceLabel: `Quotations Awaiting Approval (${pendingQuotes.length})`,
        sourceId: String(pendingQuotes[0]._id),
        summary: pendingQuotes.map((q) => `${q.quotationNumber} (${q.status}, ${q.totalAmount} ${q.currency})`).join('; ')
      });
      recommendedActions.push({ label: 'Review Quotations', href: '/quotations' });
    }

    const activeOrders = orders.filter((o) => !['CANCELLED', 'COMPLETED'].includes(o.orderStatus));
    if (activeOrders.length > 0) {
      const needConfirm = activeOrders.filter((o) =>
        ['DRAFT', 'PO_RECEIVED', 'UNDER_REVIEW', 'NEEDS_CLARIFICATION'].includes(o.orderStatus)
      );
      verifiedFacts.push({
        sourceLabel: `Active Export Orders (${activeOrders.length})`,
        sourceId: String(activeOrders[0]._id),
        summary: `${needConfirm.length} awaiting confirmation; recent: ${activeOrders.slice(0, 4).map((o) => `${o.orderNumber} (${o.orderStatus}, ${o.totalAmount} ${o.currency})`).join('; ')}`
      });
      if (needConfirm.length > 0) recommendedActions.push({ label: 'Confirm Pending Orders', href: '/orders' });
    }

    const activeShipments = shipments.filter((s) => !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(s.shipmentStatus));
    if (activeShipments.length > 0) {
      verifiedFacts.push({
        sourceLabel: `Active Shipments (${activeShipments.length})`,
        sourceId: String(activeShipments[0]._id),
        summary: activeShipments
          .slice(0, 5)
          .map((s) => `${s.shipmentNumber} to ${s.destinationCountry} [${s.transportMode || 'SEA'}, ${s.shipmentStatus}]`)
          .join('; ')
      });
      recommendedActions.push({ label: 'Track Shipments', href: '/shipments' });
    }

    if (pendingDocs.length > 0) {
      verifiedFacts.push({
        sourceLabel: `Documents Pending Review (${pendingDocs.length})`,
        sourceId: String(pendingDocs[0]._id),
        summary: pendingDocs.map((d) => `${d.documentTitle || d.originalFileName} (${d.status})`).join('; ')
      });
      recommendedActions.push({ label: 'Review Documents', href: '/documents' });
    }

    if (openFindings.length > 0) {
      verifiedFacts.push({
        sourceLabel: `Open Validation Discrepancies (${openFindings.length})`,
        sourceId: String(openFindings[0]._id),
        summary: openFindings
          .slice(0, 4)
          .map((f) => `[${f.severity}] ${f.fieldLabel} (${f.comparisonPair}): ${f.explanation}`)
          .join('; ')
      });
      recommendedActions.push({ label: 'Open Validation Center', href: '/validations' });
    }

    if (pendingReminders.length > 0) {
      verifiedFacts.push({
        sourceLabel: `Upcoming Reminders (${pendingReminders.length})`,
        sourceId: String(pendingReminders[0]._id),
        summary: pendingReminders.map((r) => `${r.title} (due ${new Date(r.dueAt).toISOString().slice(0, 10)})`).join('; ')
      });
    }

    for (const p of pendingHsProducts) {
      missingOrUnavailable.push(`Human-verified HS code for product "${p.productName}" (currently ${p.hsCodeReviewStatus}).`);
    }
    if (pendingHsProducts.length > 0) {
      recommendedActions.push({ label: 'Explore HS Code Assistant', href: '/intelligence?tab=hs' });
    }
    if (verifiedHsProducts.length > 0) {
      verifiedFacts.push({
        sourceLabel: `Verified Product Catalog & HS Codes (${verifiedHsProducts.length})`,
        sourceId: String(verifiedHsProducts[0]._id),
        summary: verifiedHsProducts
          .map((p) => `${p.productName}${p.SKU ? ` [${p.SKU}]` : ''}: HS ${p.selectedHsCode || 'N/A'}`)
          .join('; ')
      });
    }

    // Recent APPROVED AI extraction records only
    const approvedExts = await documentProcessingRepository.model
      .find({ companyId, reviewDecision: EXTRACTION_REVIEW_DECISION.APPROVED })
      .sort({ reviewedAt: -1 })
      .limit(3)
      .lean()
      .exec();
    for (const ext of approvedExts) {
      verifiedFacts.push({
        sourceLabel: `Approved Extraction ${ext.processingNumber}`,
        sourceId: String(ext._id),
        summary: `Document type: ${ext.detectedDocumentType}, Approved fields: ${(ext.extractedFields || []).length}`
      });
    }

    // Recent generated documents
    const genDocs = await generatedDocumentRepository.model
      .find({ companyId, deletedAt: null, isLatestVersion: true })
      .sort({ createdAt: -1 })
      .limit(4)
      .lean()
      .exec();
    for (const gd of genDocs) {
      verifiedFacts.push({
        sourceLabel: `${gd.documentType} ${gd.generatedDocumentNumber}`,
        sourceId: String(gd._id),
        summary: `Status: ${gd.status}, Version: v${gd.generationVersion}`
      });
    }

    // Recent validation runs
    const valRuns = await validationRunRepository.model
      .find({ companyId, deletedAt: null })
      .sort({ createdAt: -1 })
      .limit(2)
      .lean()
      .exec();
    for (const vr of valRuns) {
      verifiedFacts.push({
        sourceLabel: `Validation ${vr.validationNumber}`,
        sourceId: String(vr._id),
        summary: `Profile: ${vr.validationProfile}, Result: ${vr.overallResult}, Blocking issues: ${vr.blockingIssueCount}, Stale: ${Boolean(vr.isStale)}`
      });
    }

    // Recent compliance assessments (official-source attribution)
    const compDocs = await ComplianceAssessment.find({ companyId })
      .sort({ createdAt: -1 })
      .limit(2)
      .lean()
      .exec();
    for (const ca of compDocs) {
      for (const reqItem of (ca.requirements || []).slice(0, 3)) {
        officialSources.push({
          sourceName: reqItem.responsibleAuthority || ca.destinationCountry,
          sourceUrl: reqItem.officialSourceUrl || '',
          summary: `${reqItem.title} (${reqItem.applicabilityStatus})`
        });
      }
    }

    // Recent cost estimates
    const costDocs = await ExportCostEstimate.find({ companyId, isLatestVersion: true })
      .sort({ createdAt: -1 })
      .limit(2)
      .lean()
      .exec();
    for (const est of costDocs) {
      estimatedCalculations.push({
        estimateNumber: `${est.estimateNumber} v${est.version}`,
        summary: `Incoterm: ${est.incoterm}, Exporter cost: ${est.results.exporterBorneCosts} ${est.sellingCurrency}, Estimated Profit: ${est.results.estimatedProfit} ${est.sellingCurrency} (${est.results.profitMarginPct}%)`
      });
    }

    // Recent market reports & risks
    const mktDocs = await MarketIntelligenceReport.find({ companyId })
      .sort({ createdAt: -1 })
      .limit(2)
      .lean()
      .exec();
    for (const mr of mktDocs) {
      for (const cmp of mr.comparisons || []) {
        if (cmp.importValueUsd !== null) {
          officialSources.push({
            sourceName: cmp.source || 'Trade Statistics',
            sourceUrl: cmp.sourceUrl || '',
            summary: `HS ${mr.hsCode} in ${cmp.destinationCountry} (${cmp.relevantPeriod}): Import Value $${cmp.importValueUsd}`
          });
        } else {
          missingOrUnavailable.push(`Trade statistics unavailable for HS ${mr.hsCode} in ${cmp.destinationCountry}.`);
        }
      }
    }

    const rskDocs = await RiskAssessment.find({ companyId })
      .sort({ createdAt: -1 })
      .limit(2)
      .lean()
      .exec();
    for (const rsk of rskDocs) {
      verifiedFacts.push({
        sourceLabel: `Risk Assessment ${rsk.assessmentNumber}`,
        sourceId: String(rsk._id),
        summary: `Overall risk level: ${rsk.overallRiskLevel}, Open risks: ${rsk.summary?.openCount || 0}`
      });
    }

    // Deduplicate recommended actions by href
    const uniqueActions = Array.from(
      new Map(recommendedActions.map((a) => [a.href, a])).values()
    ).slice(0, 4);

    return {
      verifiedFacts,
      officialSources,
      estimatedCalculations,
      missingOrUnavailable: [...new Set(missingOrUnavailable)],
      recommendedActions: uniqueActions,
    };
  }

  _defaultFollowUps(question = '', hasContext = false) {
    const q = String(question || '').toLowerCase();
    if (/\b(incoterm|fob|cif|cfr|exw|ddp|dap)\b/.test(q)) {
      return [
        'Compare seller vs buyer obligations under FOB vs CIF.',
        'Which documents are required for CIF sea shipments?',
        'Check Incoterms used in my recent quotations.'
      ];
    }
    if (/\b(hs\s*code|tariff|classification)\b/.test(q)) {
      return [
        'What product details determine an HS classification?',
        'Which products in my company still await HS verification?'
      ];
    }
    if (hasContext) {
      return [
        'Explain my pending export tasks.',
        'Find discrepancies in my documents.',
        'Summarize my active shipments.'
      ];
    }
    return [
      'Explain the export documentation process.',
      'Compare FOB, CIF, and DDP Incoterms.',
      'What export payment methods reduce buyer credit risk?'
    ];
  }

  async _executeAssistantTurn({
    companyId,
    userId,
    conversation,
    question,
    entityType,
    entityId,
    replaceLastAssistantTurn = false,
    requestMeta = {}
  }) {
    const priorMessages = replaceLastAssistantTurn && conversation.messages.length > 0 && conversation.messages[conversation.messages.length - 1]?.role === 'assistant'
      ? conversation.messages.slice(0, -1)
      : conversation.messages;

    const priorTurns = (priorMessages || [])
      .slice(-6)
      .map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '').slice(0, 1200)
      }));

    const retrieved = await this._retrieveTenantContext({ companyId, entityType, entityId });
    const aiRes = await getAiServiceClient().queryExportAssistant({
      question,
      verifiedFacts: retrieved.verifiedFacts,
      officialSources: retrieved.officialSources,
      estimatedCalculations: retrieved.estimatedCalculations,
      missingOrUnavailable: retrieved.missingOrUnavailable,
      conversationHistory: priorTurns
    });

    const hasContext =
      retrieved.verifiedFacts.length > 0 ||
      retrieved.officialSources.length > 0 ||
      retrieved.estimatedCalculations.length > 0;

    let answerText;
    let generalExplanation = '';
    let suggestedQuestions = [];
    let breakdown;
    let citations;
    let missingDataWarnings;
    let provider;
    let model = null;
    let usageMetrics = null;
    let fallbackUsed = false;
    let fallbackReason = null;

    if (aiRes.available && aiRes.data?.answer) {
      const data = aiRes.data;
      answerText = data.answer;
      generalExplanation = data.generalExplanation || '';
      suggestedQuestions = Array.isArray(data.suggestedQuestions) && data.suggestedQuestions.length > 0
        ? data.suggestedQuestions.slice(0, 4)
        : this._defaultFollowUps(question, hasContext);
      missingDataWarnings = Array.isArray(data.missingDataWarnings)
        ? data.missingDataWarnings
        : data.structuredBreakdown?.missingOrUnavailable || retrieved.missingOrUnavailable;
      breakdown = {
        ...retrieved,
        ...(data.structuredBreakdown || {}),
        missingOrUnavailable: missingDataWarnings,
        recommendedActions: retrieved.recommendedActions
      };
      citations = Array.isArray(data.citations) ? data.citations : [];
      provider = data.provider || data.aiProviderUsed || 'ai-service';
      usageMetrics = data.usage || data.usageMetrics || null;
      model = data.model ?? usageMetrics?.model ?? null;
      fallbackUsed = Boolean(
        data.fallbackUsed ??
          (!['openai', 'gemini', 'mock-ai'].includes(provider))
      );
      fallbackReason = data.fallbackReason || null;
    } else {
      answerText = hasContext
        ? `AI service is currently unavailable; returning grounded ExportMate summary (${retrieved.verifiedFacts.length} verified records, ${retrieved.officialSources.length} official references, ${retrieved.estimatedCalculations.length} cost estimates).`
        : 'No verified company records or official-source references are available for this query, and the AI service is currently unavailable.';
      generalExplanation = '';
      suggestedQuestions = this._defaultFollowUps(question, hasContext);
      missingDataWarnings =
        retrieved.missingOrUnavailable.length > 0
          ? retrieved.missingOrUnavailable
          : ['Live AI service unavailable; showing deterministic company context only.'];
      breakdown = {
        ...retrieved,
        missingOrUnavailable: missingDataWarnings,
        aiSuggestions: ['AI interpretation unavailable while AI microservice is offline.']
      };
      citations = [
        ...retrieved.verifiedFacts.map((vf) => ({
          kind: 'VERIFIED_RECORD',
          label: vf.sourceLabel,
          id: vf.sourceId
        })),
        ...retrieved.officialSources.map((off) => ({
          kind: 'OFFICIAL_SOURCE',
          label: off.sourceName,
          url: off.sourceUrl || ''
        }))
      ];
      provider = aiRes.status || 'AI_SERVICE_UNAVAILABLE';
      fallbackUsed = true;
      fallbackReason = aiRes.status || 'AI_SERVICE_UNAVAILABLE';
      usageMetrics = {
        provider,
        model: null,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        costKnown: false
      };
    }

    const assistantEntry = {
      role: 'assistant',
      content: answerText,
      structuredBreakdown: breakdown,
      citations,
      generalExplanation,
      suggestedQuestions,
      provider,
      model,
      fallbackUsed,
      fallbackReason,
      aiProviderUsed: provider,
      usageMetrics
    };

    if (replaceLastAssistantTurn) {
      if (
        conversation.messages.length > 0 &&
        conversation.messages[conversation.messages.length - 1]?.role === 'assistant'
      ) {
        conversation.messages[conversation.messages.length - 1] = assistantEntry;
      } else {
        conversation.messages.push(assistantEntry);
      }
    } else {
      conversation.messages.push({ role: 'user', content: question }, assistantEntry);
    }

    conversation.lastMessageAt = new Date();
    await conversation.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.INTELLIGENCE_ASSISTANT_QUERY,
      resourceType: 'AssistantConversation',
      resourceId: conversation._id,
      metadata: {
        ...requestMeta,
        contextEntityType: entityType || null,
        regenerated: replaceLastAssistantTurn,
        provider,
        model,
        fallbackUsed,
        aiProviderUsed: provider,
        usageMetrics,
        verifiedFactsCount: retrieved.verifiedFacts.length
      }
    });

    return {
      conversationId: String(conversation._id),
      answer: answerText,
      suggestedQuestions,
      verifiedFacts: retrieved.verifiedFacts,
      officialSources: retrieved.officialSources,
      generalExplanation,
      citations,
      missingDataWarnings,
      provider,
      model,
      usage: usageMetrics,
      fallbackUsed,
      ...(fallbackReason ? { fallbackReason } : {}),
      // Backward-compatible keys preserved for existing callers
      structuredBreakdown: breakdown,
      aiProviderUsed: provider,
      usageMetrics
    };
  }

  async queryAssistant({ companyId, userId, payload, requestMeta = {} }) {
    let conversation = null;
    if (payload.conversationId) {
      conversation = await AssistantConversation.findOne({
        _id: payload.conversationId,
        companyId,
        userId,
        deletedAt: null
      }).exec();
      if (!conversation) {
        throw ApiError.notFound('Assistant conversation not found', 'ASSISTANT_CONVERSATION_NOT_FOUND');
      }
    }

    const entityType = payload.contextScope?.entityType ?? conversation?.contextScope?.entityType ?? '';
    const entityId = payload.contextScope?.entityId !== undefined
      ? payload.contextScope.entityId
      : conversation?.contextScope?.entityId ?? null;

    if (!conversation) {
      conversation = await AssistantConversation.create({
        companyId,
        userId,
        title: String(payload.question).slice(0, 120),
        contextScope: {
          entityType,
          entityId
        },
        messages: []
      });
    }

    return this._executeAssistantTurn({
      companyId,
      userId,
      conversation,
      question: payload.question,
      entityType,
      entityId,
      replaceLastAssistantTurn: false,
      requestMeta
    });
  }

  async regenerateLastResponse({ companyId, userId, conversationId, requestMeta = {} }) {
    const conversation = await AssistantConversation.findOne({
      _id: conversationId,
      companyId,
      userId,
      deletedAt: null
    }).exec();
    if (!conversation) {
      throw ApiError.notFound('Assistant conversation not found', 'ASSISTANT_CONVERSATION_NOT_FOUND');
    }

    const lastUserMessage = [...(conversation.messages || [])]
      .reverse()
      .find((m) => m.role === 'user');
    if (!lastUserMessage) {
      throw ApiError.unprocessable('No user message found in conversation to regenerate', 'NO_USER_MESSAGE');
    }

    return this._executeAssistantTurn({
      companyId,
      userId,
      conversation,
      question: lastUserMessage.content,
      entityType: conversation.contextScope?.entityType || '',
      entityId: conversation.contextScope?.entityId || null,
      replaceLastAssistantTurn: true,
      requestMeta
    });
  }

  async listConversations({ companyId, userId, query }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId, userId, deletedAt: null };
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      AssistantConversation.find(filter).sort({ lastMessageAt: -1 }).skip(skip).limit(limit).exec(),
      AssistantConversation.countDocuments(filter).exec()
    ]);
    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async getConversationById({ companyId, userId, conversationId }) {
    const conv = await AssistantConversation.findOne({
      _id: conversationId,
      companyId,
      userId,
      deletedAt: null
    }).exec();
    if (!conv) {
      throw ApiError.notFound('Assistant conversation not found', 'ASSISTANT_CONVERSATION_NOT_FOUND');
    }
    return conv;
  }

  async renameConversation({ companyId, userId, conversationId, title, requestMeta = {} }) {
    const conv = await AssistantConversation.findOneAndUpdate(
      { _id: conversationId, companyId, userId, deletedAt: null },
      { $set: { title: String(title).trim().slice(0, 200) } },
      { new: true }
    ).exec();
    if (!conv) {
      throw ApiError.notFound('Assistant conversation not found', 'ASSISTANT_CONVERSATION_NOT_FOUND');
    }

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.INTELLIGENCE_ASSISTANT_UPDATED,
      resourceType: 'AssistantConversation',
      resourceId: conv._id,
      metadata: { ...requestMeta }
    });

    return conv;
  }

  async deleteConversation({ companyId, userId, conversationId, requestMeta = {} }) {
    const conv = await AssistantConversation.findOneAndUpdate(
      { _id: conversationId, companyId, userId, deletedAt: null },
      { $set: { deletedAt: new Date() } },
      { new: true }
    ).exec();
    if (!conv) {
      throw ApiError.notFound('Assistant conversation not found', 'ASSISTANT_CONVERSATION_NOT_FOUND');
    }

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.INTELLIGENCE_ASSISTANT_DELETED,
      resourceType: 'AssistantConversation',
      resourceId: conv._id,
      metadata: { ...requestMeta }
    });

    return { conversationId: String(conv._id), deleted: true };
  }
}

export const exportAssistantService = new ExportAssistantService();
