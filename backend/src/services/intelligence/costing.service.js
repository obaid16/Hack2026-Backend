import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import {
  DATA_QUALITY_STATUS,
  EXCHANGE_RATE_TYPES,
  INCOTERMS_EDITION,
  INCOTERM_COST_RULES
} from '../../constants/intelligence.js';
import { exchangeRateProvider } from '../../integrations/intelligence/exchangeRate.provider.js';
import { ExchangeRateRecord } from '../../models/ExchangeRateRecord.js';
import { ExportCostEstimate } from '../../models/ExportCostEstimate.js';
import { orderRepository } from '../../repositories/order.repository.js';
import { productRepository } from '../../repositories/product.repository.js';
import { quotationRepository } from '../../repositories/quotation.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';

const EXPORT_COST_LABELS = Object.freeze({
  productCost: 'Product Manufacturing / Purchase Cost',
  packagingCost: 'Packaging Cost',
  labellingCost: 'Labelling Cost',
  inlandTransportation: 'Inland Transportation',
  warehouseHandling: 'Warehouse Handling',
  customsBrokerFees: 'Export Customs Broker Fees',
  inspectionFees: 'Inspection Fees',
  documentationFees: 'Documentation Fees',
  portHandling: 'Origin Port Handling',
  freightCharges: 'International Freight Charges',
  insuranceCharges: 'Cargo Insurance Charges',
  bankCharges: 'Bank / LC Charges',
  otherExportExpenses: 'Other Export Operational Expenses'
});

const DESTINATION_COST_LABELS = Object.freeze({
  importDuties: 'Destination Import Duties',
  importTaxes: 'Destination Import Taxes / VAT / GST',
  destinationHandling: 'Destination Port / Terminal Handling',
  customsClearanceFees: 'Destination Customs Clearance Fees',
  inlandDelivery: 'Destination Inland Delivery',
  otherDestinationExpenses: 'Other Destination Expenses'
});

function toMoney(decVal) {
  return Number(new Decimal(decVal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString());
}

class CostingService {
  async getExchangeRates({ companyId, baseCurrency, targetCurrency }) {
    if (baseCurrency && targetCurrency) {
      return exchangeRateProvider.getLatestRate({ companyId, baseCurrency, targetCurrency });
    }
    const filter = { $or: [{ companyId }, { companyId: null }] };
    const records = await ExchangeRateRecord.find(filter)
      .sort({ rateTimestamp: -1 })
      .limit(30)
      .lean()
      .exec();
    return { records };
  }

  async _resolveFxAndCalculate({ companyId, userId, payload }) {
    const costCur = String(payload.costCurrency || 'USD').toUpperCase();
    const sellCur = String(payload.sellingCurrency || costCur).toUpperCase();
    const qtyDec = new Decimal(payload.quantity);
    const incoterm = String(payload.incoterm || 'FOB').toUpperCase();
    const incotermRule = INCOTERM_COST_RULES[incoterm] || null;

    let fxMeta = {
      baseCurrency: costCur,
      targetCurrency: sellCur,
      rate: 1,
      rateType: 'SAME_CURRENCY',
      provider: 'IDENTITY',
      rateTimestamp: new Date(),
      sourceReference: `${costCur}/${sellCur}`
    };

    const warnings = [];
    if (costCur !== sellCur) {
      if (payload.manualExchangeRate && payload.manualExchangeRate > 0) {
        const now = new Date();
        await ExchangeRateRecord.create({
          companyId,
          baseCurrency: costCur,
          targetCurrency: sellCur,
          rate: payload.manualExchangeRate,
          provider: 'Manual Transaction Input',
          rateType: EXCHANGE_RATE_TYPES.TRANSACTION_MANUAL,
          sourceReference: payload.exchangeRateSource || 'User-entered transaction FX rate',
          rateTimestamp: now,
          verificationStatus: DATA_QUALITY_STATUS.UNVERIFIED_SOURCE,
          recordedBy: userId
        });
        fxMeta = {
          baseCurrency: costCur,
          targetCurrency: sellCur,
          rate: payload.manualExchangeRate,
          rateType: EXCHANGE_RATE_TYPES.TRANSACTION_MANUAL,
          provider: 'Manual Transaction Input',
          rateTimestamp: now,
          sourceReference: payload.exchangeRateSource || 'User-entered transaction FX rate'
        };
      } else {
        const fx = await exchangeRateProvider.getLatestRate({
          companyId,
          baseCurrency: costCur,
          targetCurrency: sellCur
        });
        if (!fx.found) {
          throw ApiError.unprocessable(
            fx.message || `Exchange rate unavailable for ${costCur}/${sellCur}; provide manualExchangeRate explicitly.`,
            'EXCHANGE_RATE_REQUIRED'
          );
        }
        fxMeta = {
          baseCurrency: costCur,
          targetCurrency: sellCur,
          rate: fx.rate,
          rateType: fx.rateType,
          provider: fx.provider,
          rateTimestamp: fx.rateTimestamp,
          sourceReference: fx.sourceReference
        };
        if (fx.rateType === EXCHANGE_RATE_TYPES.INDICATIVE) {
          warnings.push(
            `Using INDICATIVE exchange rate (${fx.rate} ${costCur}/${sellCur} from ${fx.provider}); confirm actual bank transaction rate before final margin commitment.`
          );
        }
      }
    }

    const fxDec = new Decimal(fxMeta.rate);
    const exporterSet = new Set(incotermRule?.exporterPays || []);
    const importerSet = new Set(incotermRule?.importerPays || []);

    const exportCostsInput = payload.exportCosts || {};
    const destCostsInput = payload.destinationCosts || {};

    const breakdown = [];
    const excludedCosts = [];

    let totalProductCostSell = new Decimal(0);
    let totalExportCostsSell = new Decimal(0);
    let totalDestCostsSell = new Decimal(0);
    let exporterBorneSell = new Decimal(0);
    let importerBorneSell = new Decimal(0);

    for (const [key, label] of Object.entries(EXPORT_COST_LABELS)) {
      const raw = new Decimal(exportCostsInput[key] || 0);
      const converted = raw.mul(fxDec);
      let borneBy = 'UNALLOCATED';
      if (incotermRule) {
        borneBy = exporterSet.has(key)
          ? 'EXPORTER'
          : importerSet.has(key)
            ? 'IMPORTER'
            : key === 'bankCharges' || key === 'otherExportExpenses'
              ? 'EXPORTER'
              : 'UNALLOCATED';
      }

      if (key === 'productCost') {
        totalProductCostSell = totalProductCostSell.plus(converted);
      }
      totalExportCostsSell = totalExportCostsSell.plus(converted);
      if (borneBy === 'EXPORTER') exporterBorneSell = exporterBorneSell.plus(converted);
      else if (borneBy === 'IMPORTER') importerBorneSell = importerBorneSell.plus(converted);

      breakdown.push({
        key,
        label,
        side: 'EXPORT',
        amount: toMoney(raw),
        currency: costCur,
        convertedAmount: toMoney(converted),
        borneBy
      });
    }

    for (const [key, label] of Object.entries(DESTINATION_COST_LABELS)) {
      const raw = new Decimal(destCostsInput[key] || 0);
      const converted = raw.mul(fxDec);
      let borneBy = 'UNALLOCATED';
      if (incotermRule) {
        borneBy = exporterSet.has(key) ? 'EXPORTER' : 'IMPORTER';
      }

      if (raw.eq(0)) {
        excludedCosts.push(`${label} ($0 / not supplied)`);
      }

      totalDestCostsSell = totalDestCostsSell.plus(converted);
      if (borneBy === 'EXPORTER') exporterBorneSell = exporterBorneSell.plus(converted);
      else if (borneBy === 'IMPORTER') importerBorneSell = importerBorneSell.plus(converted);

      breakdown.push({
        key,
        label,
        side: 'DESTINATION',
        amount: toMoney(raw),
        currency: costCur,
        convertedAmount: toMoney(converted),
        borneBy
      });
    }

    const totalLandedSell = totalExportCostsSell.plus(totalDestCostsSell);
    const revenueDec = new Decimal(payload.sellingPriceTotal);
    const profitDec = revenueDec.minus(exporterBorneSell);
    const marginPct = revenueDec.gt(0)
      ? Number(profitDec.div(revenueDec).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString())
      : 0;
    const costPerUnit = Number(
      exporterBorneSell.div(qtyDec).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString()
    );

    const assumptions = [
      `Cost allocation follows ${INCOTERMS_EDITION} indicative baseline for ${incoterm} (does not replace signed commercial contract terms).`
    ];
    if (!incotermRule) {
      warnings.push(`Incoterm "${incoterm}" does not have a standard allocation profile; review exporter/importer split manually.`);
    }
    if (Number(destCostsInput.importDuties || 0) === 0 && Number(destCostsInput.importTaxes || 0) === 0) {
      warnings.push('Destination import duties and taxes are zero/unverified unless explicitly verified against the national tariff.');
    }

    return {
      fxMeta,
      breakdown,
      results: {
        totalProductCost: toMoney(totalProductCostSell),
        totalExportCosts: toMoney(totalExportCostsSell),
        estimatedDestinationCosts: toMoney(totalDestCostsSell),
        exporterBorneCosts: toMoney(exporterBorneSell),
        importerBorneCosts: toMoney(importerBorneSell),
        totalEstimatedLandedCost: toMoney(totalLandedSell),
        estimatedRevenue: toMoney(revenueDec),
        estimatedProfit: toMoney(profitDec),
        profitMarginPct: marginPct,
        costPerUnit
      },
      assumptions,
      excludedCosts,
      warnings
    };
  }

  async createCostEstimate({ companyId, userId, payload, requestMeta = {} }) {
    if (payload.orderId) {
      const ord = await orderRepository.findByIdForCompany(payload.orderId, companyId);
      if (!ord) throw ApiError.notFound('Referenced order not found in this company', 'ORDER_NOT_FOUND');
    }
    if (payload.quotationId) {
      const quot = await quotationRepository.findByIdForCompany(payload.quotationId, companyId);
      if (!quot) throw ApiError.notFound('Referenced quotation not found in this company', 'QUOTATION_NOT_FOUND');
    }
    if (payload.productId) {
      const prod = await productRepository.findByIdForCompany(payload.productId, companyId);
      if (!prod) throw ApiError.notFound('Referenced product not found in this company', 'PRODUCT_NOT_FOUND');
    }

    const calc = await this._resolveFxAndCalculate({ companyId, userId, payload });
    const estimateNumber = await generateBusinessNumber({ companyId, prefix: 'EST' });
    const estimateGroupId = crypto.randomUUID();

    const doc = await ExportCostEstimate.create({
      companyId,
      estimateNumber,
      estimateGroupId,
      version: 1,
      isLatestVersion: true,
      orderId: payload.orderId || null,
      quotationId: payload.quotationId || null,
      productId: payload.productId || null,
      quantity: payload.quantity,
      incoterm: String(payload.incoterm || 'FOB').toUpperCase(),
      incotermsEdition: INCOTERMS_EDITION,
      costCurrency: String(payload.costCurrency || 'USD').toUpperCase(),
      sellingCurrency: String(payload.sellingCurrency || payload.costCurrency || 'USD').toUpperCase(),
      sellingPriceTotal: payload.sellingPriceTotal,
      inputsSnapshot: payload,
      costBreakdown: calc.breakdown,
      exchangeRateUsed: calc.fxMeta,
      results: calc.results,
      assumptions: calc.assumptions,
      excludedCosts: calc.excludedCosts,
      warnings: calc.warnings,
      createdBy: userId,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.COST_ESTIMATE_CREATED,
      resourceType: 'ExportCostEstimate',
      resourceId: doc._id,
      metadata: {
        ...requestMeta,
        estimateNumber,
        incoterm: doc.incoterm,
        estimatedProfit: doc.results.estimatedProfit
      }
    });

    return doc;
  }

  async listCostEstimates({ companyId, query }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId };
    if (query.latestOnly !== 'false') filter.isLatestVersion = true;
    if (query.orderId) filter.orderId = query.orderId;

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      ExportCostEstimate.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      ExportCostEstimate.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async getCostEstimateById({ companyId, estimateId }) {
    const doc = await ExportCostEstimate.findOne({ _id: estimateId, companyId }).exec();
    if (!doc) throw ApiError.notFound('Cost estimate not found', 'COST_ESTIMATE_NOT_FOUND');
    return doc;
  }

  async _createNewVersion({ companyId, existing, userId, nextPayload, auditAction, requestMeta }) {
    const calc = await this._resolveFxAndCalculate({ companyId, userId, payload: nextPayload });
    const nextVersion = existing.version + 1;

    await ExportCostEstimate.updateMany(
      { companyId, estimateGroupId: existing.estimateGroupId },
      { $set: { isLatestVersion: false } }
    ).exec();

    const created = await ExportCostEstimate.create({
      companyId,
      estimateNumber: existing.estimateNumber,
      estimateGroupId: existing.estimateGroupId,
      version: nextVersion,
      isLatestVersion: true,
      parentEstimateId: existing._id,
      orderId: nextPayload.orderId || existing.orderId,
      quotationId: nextPayload.quotationId || existing.quotationId,
      productId: nextPayload.productId || existing.productId,
      quantity: nextPayload.quantity,
      incoterm: String(nextPayload.incoterm || existing.incoterm).toUpperCase(),
      incotermsEdition: INCOTERMS_EDITION,
      costCurrency: String(nextPayload.costCurrency || existing.costCurrency).toUpperCase(),
      sellingCurrency: String(nextPayload.sellingCurrency || existing.sellingCurrency).toUpperCase(),
      sellingPriceTotal: nextPayload.sellingPriceTotal,
      inputsSnapshot: nextPayload,
      costBreakdown: calc.breakdown,
      exchangeRateUsed: calc.fxMeta,
      results: calc.results,
      assumptions: calc.assumptions,
      excludedCosts: calc.excludedCosts,
      warnings: calc.warnings,
      createdBy: existing.createdBy,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: auditAction,
      resourceType: 'ExportCostEstimate',
      resourceId: created._id,
      metadata: {
        ...requestMeta,
        estimateNumber: created.estimateNumber,
        version: created.version,
        estimatedProfit: created.results.estimatedProfit
      }
    });

    return created;
  }

  async updateCostEstimate({ companyId, estimateId, userId, payload, requestMeta = {} }) {
    const existing = await this.getCostEstimateById({ companyId, estimateId });
    const mergedPayload = {
      ...(existing.inputsSnapshot || {}),
      ...payload,
      exportCosts: {
        ...(existing.inputsSnapshot?.exportCosts || {}),
        ...(payload.exportCosts || {})
      },
      destinationCosts: {
        ...(existing.inputsSnapshot?.destinationCosts || {}),
        ...(payload.destinationCosts || {})
      }
    };

    return this._createNewVersion({
      companyId,
      existing,
      userId,
      nextPayload: mergedPayload,
      auditAction: AUDIT_ACTIONS.COST_ESTIMATE_UPDATED,
      requestMeta
    });
  }

  async recalculateCostEstimate({ companyId, estimateId, userId, payload = {}, requestMeta = {} }) {
    const existing = await this.getCostEstimateById({ companyId, estimateId });
    const nextPayload = {
      ...(existing.inputsSnapshot || {}),
      ...payload
    };
    return this._createNewVersion({
      companyId,
      existing,
      userId,
      nextPayload,
      auditAction: AUDIT_ACTIONS.COST_ESTIMATE_RECALCULATED,
      requestMeta
    });
  }
}

export const costingService = new CostingService();
