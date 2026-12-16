import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { DOMAIN_EVENT_TYPES } from '../../constants/automation.js';
import { publishDomainEvent } from '../../events/domainEvents.js';
import {
  DATA_QUALITY_STATUS,
  RISK_FINDING_STATUS,
  RISK_SEVERITIES
} from '../../constants/intelligence.js';
import { HS_REVIEW_STATUS } from '../../constants/statuses.js';
import { ComplianceAssessment } from '../../models/ComplianceAssessment.js';
import { ExportCostEstimate } from '../../models/ExportCostEstimate.js';
import { RiskAssessment } from '../../models/RiskAssessment.js';
import { RiskFinding } from '../../models/RiskFinding.js';
import { buyerRepository } from '../../repositories/buyer.repository.js';
import { documentRepository } from '../../repositories/document.repository.js';
import { orderRepository } from '../../repositories/order.repository.js';
import { productRepository } from '../../repositories/product.repository.js';
import { quotationRepository } from '../../repositories/quotation.repository.js';
import { shipmentRepository } from '../../repositories/shipment.repository.js';
import { supplierRepository } from '../../repositories/supplier.repository.js';
import { validationRunRepository } from '../../repositories/validationRun.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';
import { complianceAndCountryService } from './complianceAndCountry.service.js';

class RiskAssessmentService {
  async createRiskAssessment({ companyId, userId, payload, requestMeta = {} }) {
    const { sourceEntityType, sourceEntityId } = payload;

    let order = null;
    let shipment = null;
    let quotation = null;
    let buyer = null;
    let supplier = null;
    let product = null;

    if (sourceEntityType === 'ORDER') {
      order = await orderRepository.findByIdForCompany(sourceEntityId, companyId);
      if (!order) throw ApiError.notFound('Order not found in this company', 'ORDER_NOT_FOUND');
      shipment = await shipmentRepository.findOneForCompany(companyId, { orderId: order._id });
      buyer = order.buyerId ? await buyerRepository.findByIdForCompany(order.buyerId, companyId) : null;
    } else if (sourceEntityType === 'SHIPMENT') {
      shipment = await shipmentRepository.findByIdForCompany(sourceEntityId, companyId);
      if (!shipment) throw ApiError.notFound('Shipment not found in this company', 'SHIPMENT_NOT_FOUND');
      order = shipment.orderId ? await orderRepository.findByIdForCompany(shipment.orderId, companyId) : null;
      const bId = shipment.buyerId || order?.buyerId;
      buyer = bId ? await buyerRepository.findByIdForCompany(bId, companyId) : null;
    } else if (sourceEntityType === 'QUOTATION') {
      quotation = await quotationRepository.findByIdForCompany(sourceEntityId, companyId);
      if (!quotation) throw ApiError.notFound('Quotation not found in this company', 'QUOTATION_NOT_FOUND');
      buyer = quotation.buyerId ? await buyerRepository.findByIdForCompany(quotation.buyerId, companyId) : null;
    } else if (sourceEntityType === 'PRODUCT') {
      product = await productRepository.findByIdForCompany(sourceEntityId, companyId);
      if (!product) throw ApiError.notFound('Product not found in this company', 'PRODUCT_NOT_FOUND');
    } else if (sourceEntityType === 'BUYER') {
      buyer = await buyerRepository.findByIdForCompany(sourceEntityId, companyId);
      if (!buyer) throw ApiError.notFound('Buyer not found in this company', 'BUYER_NOT_FOUND');
    } else if (sourceEntityType === 'SUPPLIER') {
      supplier = await supplierRepository.findByIdForCompany(sourceEntityId, companyId);
      if (!supplier) throw ApiError.notFound('Supplier not found in this company', 'SUPPLIER_NOT_FOUND');
    }

    const evaluatedInputs = [];
    const rawFindings = [];

    // 1. Cross-Document Validation Risks (CRITICAL/HIGH blocking findings or stale runs)
    const entityIds = [order?._id, shipment?._id, quotation?._id].filter(Boolean);
    if (entityIds.length > 0) {
      evaluatedInputs.push('ValidationRuns');
      const latestVal = await validationRunRepository.model
        .findOne({ companyId, deletedAt: null, sourceEntityId: { $in: entityIds } })
        .sort({ createdAt: -1 })
        .lean()
        .exec();

      if (!latestVal) {
        rawFindings.push({
          riskCode: 'RISK_NO_CROSS_DOC_VALIDATION',
          category: 'DOCUMENTATION_RISK',
          title: 'No cross-document validation executed yet',
          description: 'No cross-document validation run was found for this order/shipment.',
          severity: RISK_SEVERITIES.MEDIUM,
          potentialImpact: 'Invoice, Packing List, or COO discrepancies may go undetected before customs submission.',
          evidence: [`Checked entities: ${entityIds.map(String).join(', ')}`],
          recommendedAction: 'Execute a Phase 6 validation run before final dispatch approval.'
        });
      } else {
        if (latestVal.blockingIssueCount > 0) {
          rawFindings.push({
            riskCode: 'RISK_CRITICAL_DOC_DISCREPANCY',
            category: 'DOCUMENTATION_RISK',
            title: `Unresolved blocking discrepancies in ${latestVal.validationNumber}`,
            description: `${latestVal.blockingIssueCount} blocking cross-document discrepancy finding(s) remain unresolved.`,
            severity: RISK_SEVERITIES.CRITICAL,
            potentialImpact: 'Shipment documents may be rejected at customs or under letter-of-credit scrutiny.',
            sourceRecords: [{ entityType: 'ValidationRun', entityId: String(latestVal._id) }],
            evidence: [`validationNumber=${latestVal.validationNumber}`, `blockingIssueCount=${latestVal.blockingIssueCount}`],
            recommendedAction: 'Review and resolve blocking findings via /api/v1/validations.'
          });
        }
        if (latestVal.isStale) {
          rawFindings.push({
            riskCode: 'RISK_STALE_VALIDATION_RUN',
            category: 'DATA_FRESHNESS_RISK',
            title: `Cross-document validation ${latestVal.validationNumber} is stale`,
            description: latestVal.staleReason || 'Source documents changed after the last validation run.',
            severity: RISK_SEVERITIES.HIGH,
            potentialImpact: 'Current documents have not been revalidated after recent changes.',
            sourceRecords: [{ entityType: 'ValidationRun', entityId: String(latestVal._id) }],
            evidence: [latestVal.staleReason || 'isStale=true'],
            recommendedAction: 'Run POST /api/v1/validations/runs/:id/revalidate.'
          });
        }
      }
    }

    // 2. Product HS Verification Risk
    const productIds = new Set();
    if (product) productIds.add(String(product._id));
    for (const li of [...(order?.lineItems || []), ...(quotation?.lineItems || []), ...(shipment?.products || [])]) {
      if (li.productId) productIds.add(String(li.productId));
    }
    if (productIds.size > 0) {
      evaluatedInputs.push('Products');
      const products = await productRepository.findManyByIdsForCompany(companyId, [...productIds]);
      for (const p of products) {
        if (p.hsCodeReviewStatus !== HS_REVIEW_STATUS.VERIFIED || !p.selectedHsCode) {
          rawFindings.push({
            riskCode: 'RISK_UNREVIEWED_HS_CODE',
            category: 'PRODUCT_CLASSIFICATION_RISK',
            title: `Product "${p.productName}" lacks a verified HS code`,
            description: `Current HS review status is ${p.hsCodeReviewStatus}. Unverified classifications may cause wrong duty estimates or customs holds.`,
            severity: RISK_SEVERITIES.HIGH,
            potentialImpact: 'Misclassification penalties, wrong tariff assessments, or customs delays.',
            sourceRecords: [{ entityType: 'Product', entityId: String(p._id) }],
            evidence: [`hsCodeReviewStatus=${p.hsCodeReviewStatus}`, `selectedHsCode=${p.selectedHsCode || 'null'}`],
            recommendedAction: 'Run HS recommendation and complete human classification review.'
          });
        }
      }
    }

    // 3. Buyer Profile Completeness (never speculates fraud)
    if (buyer) {
      evaluatedInputs.push('Buyer');
      const missingBuyerFields = [];
      if (!buyer.address) missingBuyerFields.push('address');
      if (!buyer.email && !buyer.phone) missingBuyerFields.push('contact email/phone');
      if (!buyer.taxIdentificationNumber) missingBuyerFields.push('taxIdentificationNumber');

      if (missingBuyerFields.length > 0) {
        rawFindings.push({
          riskCode: 'RISK_INCOMPLETE_BUYER_PROFILE',
          category: 'BUYER_INFORMATION_RISK',
          title: `Incomplete buyer information for "${buyer.buyerName}"`,
          description: `Buyer record is missing verified fields: ${missingBuyerFields.join(', ')}.`,
          severity: missingBuyerFields.includes('address') ? RISK_SEVERITIES.HIGH : RISK_SEVERITIES.MEDIUM,
          potentialImpact: 'Commercial invoice, consignee, or customs declaration fields may be incomplete.',
          sourceRecords: [{ entityType: 'Buyer', entityId: String(buyer._id) }],
          evidence: missingBuyerFields,
          recommendedAction: 'Complete missing buyer address/tax identifiers in Buyer master.'
        });
      }
    }

    // 4. Supplier Profile Completeness
    if (supplier) {
      evaluatedInputs.push('Supplier');
      if (!supplier.address || (!supplier.email && !supplier.phone)) {
        rawFindings.push({
          riskCode: 'RISK_INCOMPLETE_SUPPLIER_PROFILE',
          category: 'SUPPLIER_INFORMATION_RISK',
          title: `Incomplete supplier contact/address for "${supplier.supplierName}"`,
          description: 'Supplier record lacks complete physical address or contact details.',
          severity: RISK_SEVERITIES.MEDIUM,
          sourceRecords: [{ entityType: 'Supplier', entityId: String(supplier._id) }],
          evidence: [`addressPresent=${Boolean(supplier.address)}`],
          recommendedAction: 'Update supplier contact and address details.'
        });
      }
    }

    // 5. Missing Shipment Documents Risk
    if (shipment) {
      evaluatedInputs.push('ShipmentDocuments');
      const docsCount = await documentRepository.model
        .countDocuments({
          companyId,
          deletedAt: null,
          status: { $nin: ['DELETED', 'FAILED', 'ARCHIVED', 'UPLOAD_PENDING'] },
          $or: [{ entityId: shipment._id }, { 'relatedEntities.entityId': shipment._id }]
        })
        .exec();

      if (docsCount === 0) {
        rawFindings.push({
          riskCode: 'RISK_MISSING_SHIPMENT_DOCUMENTS',
          category: 'SHIPMENT_RISK',
          title: `No uploaded documents linked to shipment ${shipment.shipmentNumber}`,
          description: 'Shipment has zero active supporting documents uploaded.',
          severity: RISK_SEVERITIES.HIGH,
          potentialImpact: 'Cannot verify carrier/customs readiness without supporting documents.',
          sourceRecords: [{ entityType: 'Shipment', entityId: String(shipment._id) }],
          evidence: ['linkedDocumentCount=0'],
          recommendedAction: 'Upload or generate shipping, invoice, and packing documents.'
        });
      }
    }

    // 6. Destination Compliance Freshness & Availability Risk
    const destCountry = payload.destinationCountry || shipment?.destinationCountry || buyer?.country || '';
    if (destCountry) {
      evaluatedInputs.push('ComplianceAndCountryFreshness');
      const latestComp = await ComplianceAssessment.findOne({
        companyId,
        destinationCountry: new RegExp(`^${destCountry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
      })
        .sort({ createdAt: -1 })
        .lean()
        .exec();

      if (!latestComp) {
        const countryLookup = await complianceAndCountryService.getCountryDetails(destCountry).catch(() => null);
        if (!countryLookup) {
          rawFindings.push({
            riskCode: 'RISK_COUNTRY_COMPLIANCE_UNAVAILABLE',
            category: 'COUNTRY_RESTRICTION_RISK',
            title: `No compliance profile cached for destination "${destCountry}"`,
            description: 'Destination country requirements have not been assessed or fetched from an official source.',
            severity: RISK_SEVERITIES.MEDIUM,
            evidence: [`destinationCountry=${destCountry}`],
            recommendedAction: 'Run a destination compliance assessment or verify via national customs portal.'
          });
        } else if ([DATA_QUALITY_STATUS.STALE, DATA_QUALITY_STATUS.EXPIRED].includes(countryLookup.status)) {
          rawFindings.push({
            riskCode: 'RISK_STALE_COMPLIANCE_SOURCE',
            category: 'DATA_FRESHNESS_RISK',
            title: `Destination compliance profile for ${destCountry} is ${countryLookup.status}`,
            description: 'Cached country profile exceeded freshness threshold.',
            severity: RISK_SEVERITIES.HIGH,
            evidence: [`freshness=${countryLookup.status}`],
            recommendedAction: 'Refresh destination country compliance data before shipment.'
          });
        } else {
          rawFindings.push({
            riskCode: 'RISK_COMPLIANCE_NOT_ASSESSED',
            category: 'COMPLIANCE_INFORMATION_RISK',
            title: `Destination compliance assessment not recorded for ${destCountry}`,
            description: 'No ComplianceAssessment has been executed for this destination.',
            severity: RISK_SEVERITIES.MEDIUM,
            evidence: [`destinationCountry=${destCountry}`],
            recommendedAction: 'Run POST /api/v1/intelligence/compliance/assess.'
          });
        }
      } else if ([DATA_QUALITY_STATUS.STALE, DATA_QUALITY_STATUS.EXPIRED, DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE].includes(latestComp.providerStatus)) {
        rawFindings.push({
          riskCode: 'RISK_STALE_COMPLIANCE_ASSESSMENT',
          category: 'DATA_FRESHNESS_RISK',
          title: `Latest compliance assessment ${latestComp.assessmentNumber} used ${latestComp.providerStatus} data`,
          description: 'Compliance requirements must be re-confirmed against current official guidance.',
          severity: RISK_SEVERITIES.HIGH,
          sourceRecords: [{ entityType: 'ComplianceAssessment', entityId: String(latestComp._id) }],
          evidence: [`providerStatus=${latestComp.providerStatus}`],
          recommendedAction: 'Refresh destination compliance sources and re-run assessment.'
        });
      }
    }

    // 7. Costing & FX Freshness Risk
    if (order || quotation) {
      evaluatedInputs.push('CostEstimatesAndFX');
      const est = await ExportCostEstimate.findOne({
        companyId,
        isLatestVersion: true,
        $or: [
          ...(order ? [{ orderId: order._id }] : []),
          ...(quotation ? [{ quotationId: quotation._id }] : [])
        ]
      })
        .sort({ createdAt: -1 })
        .lean()
        .exec();

      if (est) {
        if (est.results?.estimatedProfit < 0) {
          rawFindings.push({
            riskCode: 'RISK_NEGATIVE_ESTIMATED_MARGIN',
            category: 'FINANCIAL_RISK',
            title: `Negative estimated profit in cost estimate ${est.estimateNumber}`,
            description: `Estimated profit is ${est.results.estimatedProfit} ${est.sellingCurrency}.`,
            severity: RISK_SEVERITIES.HIGH,
            sourceRecords: [{ entityType: 'ExportCostEstimate', entityId: String(est._id) }],
            evidence: [`estimatedProfit=${est.results.estimatedProfit}`],
            recommendedAction: 'Review pricing, Incoterm cost allocation, or freight quotes.'
          });
        }
        const fxAgeHours = est.exchangeRateUsed?.rateTimestamp
          ? (Date.now() - new Date(est.exchangeRateUsed.rateTimestamp).getTime()) / 3600000
          : 0;
        if (est.exchangeRateUsed?.rateType === 'INDICATIVE' && fxAgeHours > 24) {
          rawFindings.push({
            riskCode: 'RISK_OUTDATED_EXCHANGE_RATE',
            category: 'CURRENCY_RISK',
            title: `Indicative exchange rate in ${est.estimateNumber} is over 24 hours old`,
            description: 'Currency movements may affect margin calculations.',
            severity: RISK_SEVERITIES.MEDIUM,
            sourceRecords: [{ entityType: 'ExportCostEstimate', entityId: String(est._id) }],
            evidence: [`fxAgeHours=${Math.round(fxAgeHours)}`],
            recommendedAction: 'Recalculate cost estimate with current FX rate.'
          });
        }
      }
    }

    const summary = {
      criticalCount: rawFindings.filter((f) => f.severity === RISK_SEVERITIES.CRITICAL).length,
      highCount: rawFindings.filter((f) => f.severity === RISK_SEVERITIES.HIGH).length,
      mediumCount: rawFindings.filter((f) => f.severity === RISK_SEVERITIES.MEDIUM).length,
      lowCount: rawFindings.filter((f) => f.severity === RISK_SEVERITIES.LOW).length,
      informationalCount: rawFindings.filter((f) => f.severity === RISK_SEVERITIES.INFORMATIONAL).length,
      openCount: rawFindings.length,
      resolvedCount: 0,
      acceptedCount: 0
    };

    let overallRiskLevel = 'LOW';
    if (summary.criticalCount > 0) overallRiskLevel = 'CRITICAL';
    else if (summary.highCount > 0) overallRiskLevel = 'HIGH';
    else if (summary.mediumCount > 0) overallRiskLevel = 'MEDIUM';

    const assessmentNumber = await generateBusinessNumber({ companyId, prefix: 'RSK' });
    const assessment = await RiskAssessment.create({
      companyId,
      assessmentNumber,
      sourceEntityType,
      sourceEntityId,
      overallRiskLevel,
      summary,
      evaluatedInputs,
      status: 'COMPLETED',
      requestedBy: userId
    });

    if (rawFindings.length > 0) {
      await RiskFinding.insertMany(
        rawFindings.map((f) => ({
          ...f,
          companyId,
          riskAssessmentId: assessment._id,
          status: RISK_FINDING_STATUS.OPEN
        }))
      );
    }

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.RISK_ASSESSMENT_CREATED,
      resourceType: 'RiskAssessment',
      resourceId: assessment._id,
      metadata: {
        ...requestMeta,
        assessmentNumber,
        sourceEntityType,
        sourceEntityId: String(sourceEntityId),
        overallRiskLevel,
        findingCount: rawFindings.length
      }
    });

    if (overallRiskLevel === RISK_SEVERITIES.CRITICAL) {
      await publishDomainEvent({
        companyId,
        eventType: DOMAIN_EVENT_TYPES.RISK_CRITICAL,
        resourceType: 'RiskAssessment',
        resourceId: assessment._id,
        actorId: userId,
        payload: {
          assessmentNumber,
          sourceEntityType,
          sourceEntityId: String(sourceEntityId),
          overallRiskLevel
        },
        idempotencyKey: `risk.critical:${assessment._id}`
      });
    }

    return assessment;
  }

  async listAssessments({ companyId, query }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId };
    if (query.sourceEntityType) filter.sourceEntityType = query.sourceEntityType;
    if (query.sourceEntityId) filter.sourceEntityId = query.sourceEntityId;
    if (query.overallRiskLevel) filter.overallRiskLevel = query.overallRiskLevel;

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      RiskAssessment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      RiskAssessment.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async getAssessmentById({ companyId, assessmentId }) {
    const doc = await RiskAssessment.findOne({ _id: assessmentId, companyId }).exec();
    if (!doc) throw ApiError.notFound('Risk assessment not found', 'RISK_ASSESSMENT_NOT_FOUND');
    return doc;
  }

  async listFindings({ companyId, assessmentId, query }) {
    await this.getAssessmentById({ companyId, assessmentId });
    const { page, limit } = parsePagination(query);
    const filter = { companyId, riskAssessmentId: assessmentId };
    if (query.severity) filter.severity = query.severity;
    if (query.status) filter.status = query.status;

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      RiskFinding.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit).exec(),
      RiskFinding.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async _transitionFinding({
    companyId,
    findingId,
    userId,
    toStatus,
    auditAction,
    actionLabel,
    reason,
    requestMeta = {}
  }) {
    const finding = await RiskFinding.findOne({ _id: findingId, companyId }).exec();
    if (!finding) throw ApiError.notFound('Risk finding not found', 'RISK_FINDING_NOT_FOUND');

    const prevStatus = finding.status;
    finding.status = toStatus;
    finding.resolutionReason = reason;
    finding.resolvedBy = toStatus === RISK_FINDING_STATUS.REOPENED ? null : userId;
    finding.resolvedAt = toStatus === RISK_FINDING_STATUS.REOPENED ? null : new Date();
    finding.resolutionHistory.push({
      action: actionLabel,
      fromStatus: prevStatus,
      toStatus,
      reason,
      changedBy: userId,
      changedAt: new Date()
    });
    await finding.save();

    const all = await RiskFinding.find({ companyId, riskAssessmentId: finding.riskAssessmentId }).lean().exec();
    await RiskAssessment.updateOne(
      { _id: finding.riskAssessmentId, companyId },
      {
        $set: {
          'summary.openCount': all.filter((x) =>
            [RISK_FINDING_STATUS.OPEN, RISK_FINDING_STATUS.UNDER_REVIEW, RISK_FINDING_STATUS.REOPENED].includes(x.status)
          ).length,
          'summary.resolvedCount': all.filter((x) => x.status === RISK_FINDING_STATUS.RESOLVED).length,
          'summary.acceptedCount': all.filter((x) => x.status === RISK_FINDING_STATUS.ACCEPTED_RISK).length
        }
      }
    ).exec();

    await auditService.record({
      companyId,
      userId,
      action: auditAction,
      resourceType: 'RiskFinding',
      resourceId: finding._id,
      metadata: {
        ...requestMeta,
        riskCode: finding.riskCode,
        fromStatus: prevStatus,
        toStatus,
        reason
      }
    });

    return finding;
  }

  async resolveFinding({ companyId, findingId, userId, reason, requestMeta = {} }) {
    return this._transitionFinding({
      companyId,
      findingId,
      userId,
      toStatus: RISK_FINDING_STATUS.RESOLVED,
      auditAction: AUDIT_ACTIONS.RISK_FINDING_RESOLVED,
      actionLabel: 'RESOLVE_RISK',
      reason,
      requestMeta
    });
  }

  async acceptFinding({ companyId, findingId, userId, reason, requestMeta = {} }) {
    return this._transitionFinding({
      companyId,
      findingId,
      userId,
      toStatus: RISK_FINDING_STATUS.ACCEPTED_RISK,
      auditAction: AUDIT_ACTIONS.RISK_FINDING_ACCEPTED,
      actionLabel: 'ACCEPT_RISK',
      reason,
      requestMeta
    });
  }

  async reopenFinding({ companyId, findingId, userId, reason, requestMeta = {} }) {
    return this._transitionFinding({
      companyId,
      findingId,
      userId,
      toStatus: RISK_FINDING_STATUS.REOPENED,
      auditAction: AUDIT_ACTIONS.RISK_FINDING_REOPENED,
      actionLabel: 'REOPEN_RISK',
      reason,
      requestMeta
    });
  }
}

export const riskAssessmentService = new RiskAssessmentService();
