import mongoose from 'mongoose';
import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { DOCUMENT_STATUS } from '../../constants/documentStatuses.js';
import { GENERATION_STATUS } from '../../constants/documentGeneration.js';
import { PROCESSING_STATUS } from '../../constants/processingStatuses.js';
import { MILESTONE_STATUS, QUOTATION_STATUS, SHIPMENT_STATUS } from '../../constants/statuses.js';
import { FINDING_STATUS, VALIDATION_OVERALL_RESULT } from '../../constants/validations.js';
import { getAiServiceClient } from '../../integrations/ai/aiService.client.js';
import { ComplianceAssessment } from '../../models/ComplianceAssessment.js';
import { Document } from '../../models/Document.js';
import { DocumentAnalysis } from '../../models/DocumentAnalysis.js';
import { DocumentProcessing } from '../../models/DocumentProcessing.js';
import { ExportCostEstimate } from '../../models/ExportCostEstimate.js';
import { GeneratedDocument } from '../../models/GeneratedDocument.js';
import { HSCodeRecommendation } from '../../models/HSCodeRecommendation.js';
import { Order } from '../../models/Order.js';
import { Product } from '../../models/Product.js';
import { Quotation } from '../../models/Quotation.js';
import { Shipment } from '../../models/Shipment.js';
import { ShipmentMilestone } from '../../models/ShipmentMilestone.js';
import { ValidationFinding } from '../../models/ValidationFinding.js';
import { ValidationRun } from '../../models/ValidationRun.js';
import { productRepository } from '../../repositories/product.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { auditService } from '../audit.service.js';

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDateFilter(startDate, endDate, fieldName = 'createdAt') {
  if (!startDate && !endDate) return null;
  const range = {};
  if (startDate) range.$gte = startDate;
  if (endDate) range.$lte = endDate;
  return { [fieldName]: range };
}

function detectStatisticalAnomalies({
  shipmentStats,
  costEstimatesList,
  ordersList,
  validationRunsCount,
  failedValidationRunsCount,
  complianceStats
}) {
  const anomalies = [];

  // 1. Shipment cost substantially above currency historical average (min sample size >= 3)
  const costByCurrency = {};
  for (const est of costEstimatesList) {
    const cur = est.costCurrency || 'USD';
    const val = Number(est.results?.totalEstimatedLandedCost ?? est.results?.totalExportCosts ?? 0);
    if (val > 0) {
      costByCurrency[cur] = costByCurrency[cur] || [];
      costByCurrency[cur].push({ estimateNumber: est.estimateNumber, value: val });
    }
  }
  for (const [currency, items] of Object.entries(costByCurrency)) {
    if (items.length < 3) continue;
    const avg = items.reduce((s, x) => s + x.value, 0) / items.length;
    if (avg <= 0) continue;
    for (const item of items) {
      const ratio = item.value / avg;
      if (ratio >= 1.75) {
        anomalies.push({
          type: 'COST_ABOVE_AVERAGE',
          severity: ratio >= 2.25 ? 'CRITICAL' : 'HIGH',
          metric: `totalEstimatedLandedCost (${currency})`,
          entityRef: item.estimateNumber,
          baselineValue: Number(avg.toFixed(2)),
          observedValue: Number(item.value.toFixed(2)),
          deviationPct: Number((((item.value - avg) / avg) * 100).toFixed(1)),
          sampleSize: items.length,
          reason: `Cost estimate ${item.estimateNumber} (${item.value.toFixed(2)} ${currency}) is ${(((item.value - avg) / avg) * 100).toFixed(1)}% above company historical average (${avg.toFixed(2)} ${currency}, n=${items.length}).`,
          recommendedAction: `Audit freight, packaging, and destination charges on ${item.estimateNumber} against recent quotes.`
        });
      }
    }
  }

  // 2. Shipment delay / processing duration above baseline
  const durationItems = shipmentStats.durationSamples || [];
  if (durationItems.length >= 3) {
    const avgDays = durationItems.reduce((s, x) => s + x.days, 0) / durationItems.length;
    if (avgDays > 0) {
      for (const s of durationItems) {
        if (s.days / avgDays >= 1.75 && s.days - avgDays >= 2) {
          anomalies.push({
            type: 'SHIPMENT_PROCESSING_DELAY',
            severity: 'HIGH',
            metric: 'processingDurationDays',
            entityRef: s.shipmentNumber,
            baselineValue: Number(avgDays.toFixed(1)),
            observedValue: Number(s.days.toFixed(1)),
            deviationPct: Number((((s.days - avgDays) / avgDays) * 100).toFixed(1)),
            sampleSize: durationItems.length,
            reason: `Shipment ${s.shipmentNumber} took ${s.days.toFixed(1)} days versus historical baseline ${avgDays.toFixed(1)} days (n=${durationItems.length}).`,
            recommendedAction: `Review customs/carrier bottlenecks on lane to ${s.destinationCountry || 'destination'}.`
          });
        }
      }
    }
  }

  for (const route of shipmentStats.delayedRoutes || []) {
    if (route.totalCount >= 2 && route.delayedCount >= 2 && route.delayRatePct >= 50) {
      anomalies.push({
        type: 'DELAYED_ROUTE_CONCENTRATION',
        severity: 'HIGH',
        metric: 'routeDelayRatePct',
        entityRef: route.destinationCountry,
        baselineValue: 25,
        observedValue: route.delayRatePct,
        deviationPct: Number((route.delayRatePct - 25).toFixed(1)),
        sampleSize: route.totalCount,
        reason: `Route to ${route.destinationCountry} recorded ${route.delayedCount} delayed out of ${route.totalCount} shipments (${route.delayRatePct}%).`,
        recommendedAction: `Increase lead-time buffer and review freight forwarder SLA for ${route.destinationCountry}.`
      });
    }
  }

  // 3. Repeated document validation failures (min sample size >= 3)
  if (validationRunsCount >= 3 && failedValidationRunsCount >= 2) {
    const failPct = Number(((failedValidationRunsCount / validationRunsCount) * 100).toFixed(1));
    if (failPct >= 40) {
      anomalies.push({
        type: 'REPEATED_VALIDATION_FAILURES',
        severity: 'HIGH',
        metric: 'validationFailureRatePct',
        entityRef: 'ValidationRuns',
        baselineValue: 15,
        observedValue: failPct,
        deviationPct: Number((failPct - 15).toFixed(1)),
        sampleSize: validationRunsCount,
        reason: `${failedValidationRunsCount} of ${validationRunsCount} validation runs failed (${failPct}%).`,
        recommendedAction: 'Standardize pre-shipment document templates and resolve top recurring validation rules.'
      });
    }
  }

  // 4. Unusual Order value variation (min sample size >= 3 per currency)
  const ordersByCur = {};
  for (const ord of ordersList) {
    const cur = ord.currency || 'USD';
    const val = Number(ord.totalAmount || 0);
    if (val > 0) {
      ordersByCur[cur] = ordersByCur[cur] || [];
      ordersByCur[cur].push({ orderNumber: ord.orderNumber, value: val });
    }
  }
  for (const [cur, items] of Object.entries(ordersByCur)) {
    if (items.length < 3) continue;
    const avg = items.reduce((s, x) => s + x.value, 0) / items.length;
    if (avg <= 0) continue;
    for (const item of items) {
      if (item.value / avg >= 2.0) {
        anomalies.push({
          type: 'UNUSUAL_ORDER_VALUE',
          severity: 'MEDIUM',
          metric: `orderTotalAmount (${cur})`,
          entityRef: item.orderNumber,
          baselineValue: Number(avg.toFixed(2)),
          observedValue: Number(item.value.toFixed(2)),
          deviationPct: Number((((item.value - avg) / avg) * 100).toFixed(1)),
          sampleSize: items.length,
          reason: `Order ${item.orderNumber} value (${item.value.toFixed(2)} ${cur}) is ${(item.value / avg).toFixed(1)}x historical order average (${avg.toFixed(2)} ${cur}, n=${items.length}).`,
          recommendedAction: `Confirm buyer credit terms, insurance coverage, and cargo capacity for ${item.orderNumber}.`
        });
      }
    }
  }

  // 5. Repeated compliance verification/action warnings (min sample size >= 3)
  if (complianceStats.totalAssessments >= 3 && complianceStats.verificationRequiredCount >= 2) {
    const rate = Number(((complianceStats.verificationRequiredCount / complianceStats.totalAssessments) * 100).toFixed(1));
    if (rate >= 50) {
      anomalies.push({
        type: 'REPEATED_COMPLIANCE_WARNINGS',
        severity: 'HIGH',
        metric: 'complianceVerificationGapRatePct',
        entityRef: 'ComplianceAssessments',
        baselineValue: 20,
        observedValue: rate,
        deviationPct: Number((rate - 20).toFixed(1)),
        sampleSize: complianceStats.totalAssessments,
        reason: `${complianceStats.verificationRequiredCount} of ${complianceStats.totalAssessments} compliance assessments (${rate}%) require manual verification or corrective action.`,
        recommendedAction: 'Ensure HS codes are verified and destination compliance profiles are checked prior to shipment.'
      });
    }
  }

  return anomalies;
}

function buildDeterministicInsightsFallback(aggregated, fallbackReason) {
  const km = aggregated.keyMetrics;
  const totalRecords =
    (km.totalShipments || 0) +
    (km.totalOrders || 0) +
    (km.totalQuotations || 0) +
    (km.totalCostEstimates || 0) +
    (km.totalDocumentAnalyses || 0) +
    (km.totalValidationRuns || 0) +
    (km.totalComplianceAssessments || 0);

  const limitations = [...aggregated.dataLimitations];
  if (totalRecords === 0 && !limitations.some((l) => l.includes('Insufficient'))) {
    limitations.push('Insufficient company transaction data found for the selected filters.');
  }

  const actions = [];
  if (aggregated.shipmentStats.delayedShipments > 0) {
    actions.push(`Investigate ${aggregated.shipmentStats.delayedShipments} delayed shipment(s) on delayed destination routes.`);
  }
  if (aggregated.documentationStats.failedValidationRuns > 0) {
    actions.push('Resolve failed document validation runs and missing fields before customs submission.');
  }
  if (aggregated.complianceStats.verificationRequiredCount > 0) {
    actions.push('Resolve VERIFICATION_REQUIRED items across compliance assessments.');
  }
  if (aggregated.operationalStats.pendingApprovalsTotal > 0) {
    actions.push(`Clear ${aggregated.operationalStats.pendingApprovalsTotal} pending human review/approval items.`);
  }
  if (actions.length === 0) {
    actions.push('Continue recording shipments, cost estimates, and compliance checks to strengthen analytics coverage.');
  }

  const confidence = totalRecords > 0 ? Number(Math.min(0.92, 0.35 + Math.min(0.57, totalRecords * 0.03)).toFixed(2)) : 0;

  return {
    executiveSummary: `Completed deterministic BI aggregation across ${totalRecords} company record(s) (AI service fallback: ${fallbackReason || 'AI_UNAVAILABLE'}). ${aggregated.anomalies.length} statistical anomaly indicator(s) detected.`,
    keyMetrics: km,
    shipmentInsights: {
      metrics: aggregated.shipmentStats,
      aiInterpretation: `Tracked ${aggregated.shipmentStats.totalShipments} shipment(s) (${aggregated.shipmentStats.completedShipments} completed, ${aggregated.shipmentStats.pendingShipments} pending, ${aggregated.shipmentStats.delayedShipments} delayed).`
    },
    costInsights: {
      metrics: aggregated.costStats,
      aiInterpretation: `Evaluated ${aggregated.costStats.totalCostEstimates} landed cost estimate(s) across ${aggregated.costStats.currencyExposure.length} currency exposure bucket(s).`
    },
    documentationInsights: {
      metrics: aggregated.documentationStats,
      aiInterpretation: `Reviewed ${aggregated.documentationStats.totalAnalyses} document analysis run(s) and ${aggregated.documentationStats.totalValidationRuns} validation run(s).`
    },
    complianceInsights: {
      metrics: aggregated.complianceStats,
      aiInterpretation: `Reviewed ${aggregated.complianceStats.totalAssessments} compliance assessment(s) (${aggregated.complianceStats.verificationRequiredCount} requiring verification).`
    },
    productInsights: {
      metrics: aggregated.productMarketStats,
      aiInterpretation: `Tracked ${aggregated.productMarketStats.topProducts.length} product(s) across ${aggregated.productMarketStats.destinationDistribution.length} destination market(s).`
    },
    operationalInsights: {
      metrics: aggregated.operationalStats,
      aiInterpretation: `Identified ${aggregated.operationalStats.pendingApprovalsTotal} pending approvals and ${aggregated.operationalStats.openValidationFindings} unresolved validation findings.`
    },
    anomalies: aggregated.anomalies,
    recommendedActions: actions,
    dataLimitations: limitations,
    confidence,
    provider: 'deterministic_fallback',
    model: null,
    usage: { provider: 'deterministic_fallback', model: null, inputTokens: 0, outputTokens: 0, totalTokens: 0, costKnown: false },
    fallbackUsed: true,
    fallbackReason: fallbackReason || 'AI_SERVICE_UNAVAILABLE'
  };
}

class ExportInsightsService {
  async generateInsights({ companyId, userId, payload = {}, requestMeta = {} }) {
    const startDate = payload.startDate ? new Date(payload.startDate) : null;
    const endDate = payload.endDate ? new Date(payload.endDate) : null;
    if (startDate && Number.isNaN(startDate.getTime())) {
      throw ApiError.unprocessable('Invalid startDate format', 'INVALID_DATE_RANGE');
    }
    if (endDate && Number.isNaN(endDate.getTime())) {
      throw ApiError.unprocessable('Invalid endDate format', 'INVALID_DATE_RANGE');
    }
    if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
      throw ApiError.unprocessable('startDate must be earlier than or equal to endDate', 'INVALID_DATE_RANGE');
    }

    const companyObjId = new mongoose.Types.ObjectId(companyId);
    let productFilterObjId = null;
    if (payload.productId) {
      const prod = await productRepository.findByIdForCompany(payload.productId, companyId);
      if (!prod) {
        throw ApiError.notFound('Product not found in this company', 'PRODUCT_NOT_FOUND');
      }
      productFilterObjId = prod._id;
    }

    const dateMatch = buildDateFilter(startDate, endDate, 'createdAt') || {};
    const destRegex = payload.destinationCountry
      ? new RegExp(`^${escapeRegex(payload.destinationCountry.trim())}$`, 'i')
      : null;

    // ── A. Shipment Performance Aggregation ─────────────────────────────────────────────
    const shipMatch = { companyId: companyObjId, deletedAt: null, ...dateMatch };
    if (destRegex) shipMatch.destinationCountry = destRegex;
    if (payload.shipmentStatus) shipMatch.shipmentStatus = payload.shipmentStatus;
    if (productFilterObjId) shipMatch['products.productId'] = productFilterObjId;

    const now = new Date();
    const [shipAgg] = await Shipment.aggregate([
      { $match: shipMatch },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalShipments: { $sum: 1 },
                completedShipments: {
                  $sum: {
                    $cond: [{ $in: ['$shipmentStatus', [SHIPMENT_STATUS.DELIVERED, SHIPMENT_STATUS.COMPLETED]] }, 1, 0]
                  }
                },
                cancelledShipments: {
                  $sum: { $cond: [{ $eq: ['$shipmentStatus', SHIPMENT_STATUS.CANCELLED] }, 1, 0] }
                },
                delayedShipments: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $eq: ['$shipmentStatus', SHIPMENT_STATUS.ON_HOLD] },
                          {
                            $and: [
                              { $ne: ['$expectedArrivalDate', null] },
                              { $ne: ['$actualArrivalDate', null] },
                              { $gt: ['$actualArrivalDate', '$expectedArrivalDate'] }
                            ]
                          },
                          {
                            $and: [
                              { $ne: ['$expectedArrivalDate', null] },
                              { $eq: ['$actualArrivalDate', null] },
                              { $lt: ['$expectedArrivalDate', now] },
                              { $not: { $in: ['$shipmentStatus', [SHIPMENT_STATUS.DELIVERED, SHIPMENT_STATUS.COMPLETED, SHIPMENT_STATUS.CANCELLED]] } }
                            ]
                          }
                        ]
                      },
                      1,
                      0
                    ]
                  }
                }
              }
            }
          ],
          statusDistribution: [
            { $group: { _id: '$shipmentStatus', count: { $sum: 1 } } },
            { $project: { _id: 0, status: '$_id', count: 1 } },
            { $sort: { count: -1 } }
          ],
          routes: [
            {
              $group: {
                _id: '$destinationCountry',
                totalCount: { $sum: 1 },
                delayedCount: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $eq: ['$shipmentStatus', SHIPMENT_STATUS.ON_HOLD] },
                          {
                            $and: [
                              { $ne: ['$expectedArrivalDate', null] },
                              { $ne: ['$actualArrivalDate', null] },
                              { $gt: ['$actualArrivalDate', '$expectedArrivalDate'] }
                            ]
                          },
                          {
                            $and: [
                              { $ne: ['$expectedArrivalDate', null] },
                              { $eq: ['$actualArrivalDate', null] },
                              { $lt: ['$expectedArrivalDate', now] },
                              { $not: { $in: ['$shipmentStatus', [SHIPMENT_STATUS.DELIVERED, SHIPMENT_STATUS.COMPLETED, SHIPMENT_STATUS.CANCELLED]] } }
                            ]
                          }
                        ]
                      },
                      1,
                      0
                    ]
                  }
                }
              }
            },
            { $project: { _id: 0, destinationCountry: '$_id', totalCount: 1, delayedCount: 1 } },
            { $sort: { totalCount: -1 } }
          ],
          durations: [
            { $match: { actualArrivalDate: { $ne: null } } },
            {
              $project: {
                _id: 0,
                shipmentNumber: 1,
                destinationCountry: 1,
                startRef: { $ifNull: ['$shipmentDate', '$createdAt'] },
                actualArrivalDate: 1
              }
            }
          ],
          topProducts: [
            { $unwind: '$products' },
            ...(productFilterObjId ? [{ $match: { 'products.productId': productFilterObjId } }] : []),
            {
              $group: {
                _id: { productName: '$products.productName', hsCode: '$products.hsCode' },
                shipmentCount: { $sum: 1 },
                totalQuantity: { $sum: '$products.quantity' },
                destinations: { $addToSet: '$destinationCountry' }
              }
            },
            {
              $project: {
                _id: 0,
                productName: '$_id.productName',
                hsCode: '$_id.hsCode',
                shipmentCount: 1,
                totalQuantity: 1,
                destinationCount: { $size: '$destinations' }
              }
            },
            { $sort: { totalQuantity: -1, shipmentCount: -1 } },
            { $limit: 10 }
          ]
        }
      }
    ]).exec();

    const delayedMilestonesCount = await ShipmentMilestone.countDocuments({
      companyId: companyObjId,
      status: MILESTONE_STATUS.DELAYED,
      ...dateMatch
    }).exec();

    const sSum = shipAgg?.summary?.[0] || {
      totalShipments: 0,
      completedShipments: 0,
      cancelledShipments: 0,
      delayedShipments: 0
    };
    const pendingShipments = Math.max(0, sSum.totalShipments - sSum.completedShipments - sSum.cancelledShipments);
    const durationSamples = (shipAgg?.durations || [])
      .map((d) => ({
        shipmentNumber: d.shipmentNumber,
        destinationCountry: d.destinationCountry,
        days: Math.max(0, (new Date(d.actualArrivalDate).getTime() - new Date(d.startRef).getTime()) / (1000 * 3600 * 24))
      }));
    const avgProcessingDays =
      durationSamples.length > 0
        ? Number((durationSamples.reduce((acc, x) => acc + x.days, 0) / durationSamples.length).toFixed(1))
        : null;

    const delayedRoutes = (shipAgg?.routes || []).map((r) => ({
      destinationCountry: r.destinationCountry,
      totalCount: r.totalCount,
      delayedCount: r.delayedCount,
      delayRatePct: r.totalCount > 0 ? Number(((r.delayedCount / r.totalCount) * 100).toFixed(1)) : 0
    }));

    const shipmentStats = {
      totalShipments: sSum.totalShipments,
      completedShipments: sSum.completedShipments,
      pendingShipments,
      delayedShipments: sSum.delayedShipments,
      delayedMilestonesCount,
      avgProcessingDays,
      statusDistribution: shipAgg?.statusDistribution || [],
      delayedRoutes,
      durationSamples
    };

    // ── B. Cost Intelligence, Quotation & Order Trends ──────────────────────────────────
    const costMatch = { companyId: companyObjId, isLatestVersion: true, ...dateMatch };
    if (productFilterObjId) costMatch.productId = productFilterObjId;

    const orderMatch = { companyId: companyObjId, deletedAt: null, ...dateMatch };
    const quoteMatch = { companyId: companyObjId, deletedAt: null, isLatestVersion: true, ...dateMatch };

    const [costEstimatesList, costAggByCurrency, ordersList, orderAgg, quoteAgg] = await Promise.all([
      ExportCostEstimate.find(costMatch)
        .select('estimateNumber quotationId incoterm costCurrency sellingCurrency sellingPriceTotal results createdAt')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
        .exec(),
      ExportCostEstimate.aggregate([
        { $match: costMatch },
        {
          $group: {
            _id: { currency: '$costCurrency', incoterm: '$incoterm' },
            count: { $sum: 1 },
            avgLandedCost: { $avg: '$results.totalEstimatedLandedCost' },
            totalExportCosts: { $sum: '$results.totalExportCosts' },
            avgMarginPct: { $avg: '$results.profitMarginPct' },
            maxLandedCost: { $max: '$results.totalEstimatedLandedCost' }
          }
        },
        {
          $project: {
            _id: 0,
            currency: '$_id.currency',
            incoterm: '$_id.incoterm',
            count: 1,
            avgLandedCost: { $round: ['$avgLandedCost', 2] },
            totalExportCosts: { $round: ['$totalExportCosts', 2] },
            avgMarginPct: { $round: ['$avgMarginPct', 2] },
            maxLandedCost: { $round: ['$maxLandedCost', 2] }
          }
        },
        { $sort: { count: -1 } }
      ]).exec(),
      Order.find(orderMatch).select('orderNumber currency totalAmount orderStatus').limit(150).lean().exec(),
      Order.aggregate([
        { $match: orderMatch },
        {
          $group: {
            _id: '$currency',
            orderCount: { $sum: 1 },
            totalValue: { $sum: '$totalAmount' }
          }
        },
        { $project: { _id: 0, currency: '$_id', orderCount: 1, totalValue: { $round: ['$totalValue', 2] } } }
      ]).exec(),
      Quotation.aggregate([
        { $match: quoteMatch },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            totalValue: { $sum: '$totalAmount' }
          }
        },
        { $project: { _id: 0, status: '$_id', count: 1, totalValue: { $round: ['$totalValue', 2] } } }
      ]).exec()
    ]);

    // Quotation vs linked Cost Estimate comparison (strictly where linked quotation exists)
    const linkedQuoteIds = costEstimatesList.map((c) => c.quotationId).filter(Boolean);
    const linkedQuotes = linkedQuoteIds.length
      ? await Quotation.find({ _id: { $in: linkedQuoteIds }, companyId: companyObjId })
          .select('_id quotationNumber currency totalAmount')
          .lean()
          .exec()
      : [];
    const quoteMap = new Map(linkedQuotes.map((q) => [String(q._id), q]));
    const quotationVsCost = [];
    for (const est of costEstimatesList) {
      if (!est.quotationId) continue;
      const q = quoteMap.get(String(est.quotationId));
      if (q && q.currency === est.costCurrency) {
        const landed = Number(est.results?.totalEstimatedLandedCost || 0);
        const diff = Number((landed - Number(q.totalAmount || 0)).toFixed(2));
        quotationVsCost.push({
          quotationNumber: q.quotationNumber,
          estimateNumber: est.estimateNumber,
          currency: q.currency,
          quotedTotal: Number(q.totalAmount || 0),
          estimatedLandedCost: landed,
          variance: diff
        });
      }
    }

    const totalQuotations = quoteAgg.reduce((s, x) => s + x.count, 0);
    const totalOrders = orderAgg.reduce((s, x) => s + x.orderCount, 0);

    const costStats = {
      totalCostEstimates: costEstimatesList.length,
      costDistribution: costAggByCurrency,
      currencyExposure: orderAgg,
      quotationTrends: quoteAgg,
      quotationVsCost
    };

    // ── C. Documentation Intelligence ───────────────────────────────────────────────────
    const docAnalysisMatch = { companyId: companyObjId, deletedAt: null, ...dateMatch };
    const valRunMatch = { companyId: companyObjId, ...dateMatch };
    const procMatch = { companyId: companyObjId, ...dateMatch };

    const [docAnlAgg, valRunAgg, valFindAgg, procAgg] = await Promise.all([
      DocumentAnalysis.aggregate([
        { $match: docAnalysisMatch },
        {
          $facet: {
            totals: [{ $count: 'count' }],
            missingFields: [
              { $unwind: '$missingFields' },
              {
                $group: {
                  _id: { $ifNull: ['$missingFields.fieldLabel', '$missingFields.field'] },
                  count: { $sum: 1 }
                }
              },
              { $project: { _id: 0, field: '$_id', count: 1 } },
              { $sort: { count: -1 } },
              { $limit: 8 }
            ],
            inconsistencies: [
              { $unwind: '$inconsistencies' },
              { $match: { 'inconsistencies.isLegitimateVariation': { $ne: true } } },
              {
                $group: {
                  _id: '$inconsistencies.field',
                  count: { $sum: 1 },
                  topSeverity: { $first: '$inconsistencies.severity' }
                }
              },
              { $project: { _id: 0, field: '$_id', count: 1, severity: '$topSeverity' } },
              { $sort: { count: -1 } },
              { $limit: 8 }
            ]
          }
        }
      ]).exec(),
      ValidationRun.aggregate([
        { $match: valRunMatch },
        { $group: { _id: '$overallResult', count: { $sum: 1 } } },
        { $project: { _id: 0, result: '$_id', count: 1 } }
      ]).exec(),
      ValidationFinding.aggregate([
        { $match: { companyId: companyObjId, ...dateMatch } },
        {
          $group: {
            _id: { category: '$comparisonType', ruleId: '$ruleId', severity: '$severity' },
            count: { $sum: 1 }
          }
        },
        { $project: { _id: 0, category: '$_id.category', ruleId: '$_id.ruleId', severity: '$_id.severity', count: 1 } },
        { $sort: { count: -1 } },
        { $limit: 10 }
      ]).exec(),
      DocumentProcessing.aggregate([
        { $match: procMatch },
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $project: { _id: 0, status: '$_id', count: 1 } }
      ]).exec()
    ]);

    const totalAnalyses = docAnlAgg?.[0]?.totals?.[0]?.count || 0;
    const totalValidationRuns = valRunAgg.reduce((s, x) => s + x.count, 0);
    const failedValidationRuns =
      valRunAgg.find((x) => x.result === VALIDATION_OVERALL_RESULT.FAILED)?.count || 0;

    const documentationStats = {
      totalAnalyses,
      topMissingFields: docAnlAgg?.[0]?.missingFields || [],
      topInconsistencies: docAnlAgg?.[0]?.inconsistencies || [],
      totalValidationRuns,
      failedValidationRuns,
      validationResults: valRunAgg,
      topValidationFailures: valFindAgg,
      processingBottlenecks: procAgg
    };

    // ── D. Compliance Intelligence ──────────────────────────────────────────────────────
    const cmpMatch = { companyId: companyObjId, ...dateMatch };
    if (destRegex) cmpMatch.destinationCountry = destRegex;
    if (productFilterObjId) cmpMatch.productId = productFilterObjId;

    const [cmpAgg] = await ComplianceAssessment.aggregate([
      { $match: cmpMatch },
      {
        $facet: {
          totals: [{ $count: 'count' }],
          statusCounts: [
            { $group: { _id: { $ifNull: ['$overallStatus', '$status'] }, count: { $sum: 1 } } },
            { $project: { _id: 0, status: '$_id', count: 1 } }
          ],
          verificationGaps: [
            {
              $match: {
                $or: [
                  { overallStatus: { $in: ['VERIFICATION_REQUIRED', 'ACTION_REQUIRED'] } },
                  { status: 'REQUIRES_REVIEW' },
                  { 'verificationRequired.0': { $exists: true } }
                ]
              }
            },
            { $count: 'count' }
          ],
          missingComplianceInputs: [
            { $unwind: '$missingInformation' },
            { $group: { _id: '$missingInformation', count: { $sum: 1 } } },
            { $project: { _id: 0, field: '$_id', count: 1 } },
            { $sort: { count: -1 } },
            { $limit: 8 }
          ],
          riskSeverities: [
            { $unwind: '$riskIndicators' },
            { $group: { _id: '$riskIndicators.severity', count: { $sum: 1 } } },
            { $project: { _id: 0, severity: '$_id', count: 1 } }
          ]
        }
      }
    ]).exec();

    const totalAssessments = cmpAgg?.totals?.[0]?.count || 0;
    const verificationRequiredCount = cmpAgg?.verificationGaps?.[0]?.count || 0;

    const complianceStats = {
      totalAssessments,
      verificationRequiredCount,
      statusBreakdown: cmpAgg?.statusCounts || [],
      topMissingComplianceInputs: cmpAgg?.missingComplianceInputs || [],
      riskSeverityCounts: cmpAgg?.riskSeverities || []
    };

    // ── E. Product & Destination Insights ───────────────────────────────────────────────
    const prodMatch = { companyId: companyObjId, deletedAt: null };
    if (productFilterObjId) prodMatch._id = productFilterObjId;

    const hsTrendsAgg = await Product.aggregate([
      { $match: prodMatch },
      { $group: { _id: '$hsCodeReviewStatus', count: { $sum: 1 } } },
      { $project: { _id: 0, status: '$_id', count: 1 } }
    ]).exec();

    const productMarketStats = {
      topProducts: shipAgg?.topProducts || [],
      destinationDistribution: delayedRoutes.map((r) => ({
        destinationCountry: r.destinationCountry,
        shipmentCount: r.totalCount,
        delayedCount: r.delayedCount
      })),
      hsReviewTrends: hsTrendsAgg
    };

    // ── F. Operational Bottlenecks ──────────────────────────────────────────────────────
    const [pendingQuotes, pendingDocs, pendingGenDocs, pendingHs, reviewProc, openFindings] =
      await Promise.all([
        Quotation.countDocuments({ companyId: companyObjId, deletedAt: null, status: QUOTATION_STATUS.UNDER_REVIEW }).exec(),
        Document.countDocuments({ companyId: companyObjId, deletedAt: null, status: DOCUMENT_STATUS.UNDER_REVIEW }).exec(),
        GeneratedDocument.countDocuments({ companyId: companyObjId, status: GENERATION_STATUS.DRAFT }).exec(),
        HSCodeRecommendation.countDocuments({ companyId: companyObjId, status: 'PENDING_REVIEW' }).exec(),
        DocumentProcessing.countDocuments({ companyId: companyObjId, status: PROCESSING_STATUS.REVIEW_REQUIRED }).exec(),
        ValidationFinding.countDocuments({ companyId: companyObjId, status: FINDING_STATUS.OPEN }).exec()
      ]);

    const pendingApprovalsTotal = pendingQuotes + pendingDocs + pendingGenDocs + pendingHs + reviewProc;
    const operationalStats = {
      pendingApprovalsTotal,
      pendingQuotations: pendingQuotes,
      pendingDocuments: pendingDocs,
      draftGeneratedDocuments: pendingGenDocs,
      pendingHsReviews: pendingHs,
      pendingProcessingReviews: reviewProc,
      openValidationFindings: openFindings
    };

    const keyMetrics = {
      totalShipments: shipmentStats.totalShipments,
      completedShipments: shipmentStats.completedShipments,
      pendingShipments: shipmentStats.pendingShipments,
      delayedShipments: shipmentStats.delayedShipments,
      avgProcessingDays: shipmentStats.avgProcessingDays,
      totalOrders,
      totalQuotations,
      totalCostEstimates: costEstimatesList.length,
      totalDocumentAnalyses: totalAnalyses,
      totalValidationRuns,
      failedValidationRuns,
      totalComplianceAssessments: totalAssessments,
      pendingApprovalsTotal
    };

    const dataLimitations = [];
    if (shipmentStats.totalShipments < 3) {
      dataLimitations.push(`Only ${shipmentStats.totalShipments} shipment(s) matched the active filters; statistical route baselines require >= 3 records.`);
    }
    if (costEstimatesList.length === 0) {
      dataLimitations.push('No landed cost estimates recorded for the selected period; cost variations cannot be computed.');
    }
    if (durationSamples.length < 3) {
      dataLimitations.push('Fewer than 3 shipments have actual arrival timestamps; processing duration anomalies are suppressed.');
    }
    dataLimitations.push('Product & destination insights reflect internal company transaction history only, not external global market demand.');

    const anomalies = detectStatisticalAnomalies({
      shipmentStats,
      costEstimatesList,
      ordersList,
      validationRunsCount: totalValidationRuns,
      failedValidationRunsCount: failedValidationRuns,
      complianceStats
    });

    const sanitizedPayload = {
      filters: {
        startDate: startDate ? startDate.toISOString() : null,
        endDate: endDate ? endDate.toISOString() : null,
        productId: productFilterObjId ? String(productFilterObjId) : null,
        destinationCountry: payload.destinationCountry || null,
        shipmentStatus: payload.shipmentStatus || null,
        transactionType: payload.transactionType || 'ALL'
      },
      keyMetrics,
      shipmentStats: {
        totalShipments: shipmentStats.totalShipments,
        completedShipments: shipmentStats.completedShipments,
        pendingShipments: shipmentStats.pendingShipments,
        delayedShipments: shipmentStats.delayedShipments,
        delayedMilestonesCount: shipmentStats.delayedMilestonesCount,
        avgProcessingDays: shipmentStats.avgProcessingDays,
        statusDistribution: shipmentStats.statusDistribution,
        delayedRoutes: shipmentStats.delayedRoutes
      },
      costStats,
      documentationStats,
      complianceStats,
      productMarketStats,
      operationalStats,
      anomalies,
      dataLimitations
    };

    const aiRes = await getAiServiceClient().generateExportInsights(sanitizedPayload);
    const result =
      aiRes.available && aiRes.data && aiRes.data.executiveSummary
        ? aiRes.data
        : buildDeterministicInsightsFallback(sanitizedPayload, aiRes.status || 'AI_SERVICE_UNAVAILABLE');

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.EXPORT_INSIGHTS_GENERATED,
      resourceType: 'Company',
      resourceId: companyObjId,
      metadata: {
        ...requestMeta,
        filters: sanitizedPayload.filters,
        totalShipments: keyMetrics.totalShipments,
        anomaliesCount: anomalies.length,
        provider: result.provider,
        fallbackUsed: Boolean(result.fallbackUsed)
      }
    });

    return {
      filters: sanitizedPayload.filters,
      generatedAt: new Date().toISOString(),
      executiveSummary: result.executiveSummary,
      keyMetrics: result.keyMetrics || keyMetrics,
      shipmentInsights: result.shipmentInsights,
      costInsights: result.costInsights,
      documentationInsights: result.documentationInsights,
      complianceInsights: result.complianceInsights,
      productInsights: result.productInsights,
      operationalInsights: result.operationalInsights,
      anomalies: result.anomalies || anomalies,
      recommendedActions: result.recommendedActions || [],
      dataLimitations: result.dataLimitations || dataLimitations,
      confidence: result.confidence ?? 0,
      provider: result.provider,
      model: result.model || null,
      usage: result.usage || null,
      fallbackUsed: Boolean(result.fallbackUsed),
      ...(result.fallbackReason ? { fallbackReason: result.fallbackReason } : {})
    };
  }
}

export const exportInsightsService = new ExportInsightsService();
