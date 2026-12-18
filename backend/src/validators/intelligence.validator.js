import { z } from 'zod';
import { INCOTERM_COST_RULES } from '../constants/intelligence.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const idParamSchema = {
  params: z.object({ id: objectIdSchema })
};

// HS Code
export const hsRecommendSchema = {
  body: z
    .object({
      productId: objectIdSchema,
      destinationCountry: z.string().trim().max(100).optional()
    })
    .strict()
};

export const hsSuggestSchema = {
  body: z
    .object({
      productId: objectIdSchema.optional(),
      productName: z.string().trim().min(2).max(200).optional(),
      description: z.string().trim().max(3000).optional(),
      material: z.string().trim().max(200).optional(),
      composition: z.string().trim().max(500).optional(),
      intendedUse: z.string().trim().max(500).optional(),
      category: z.string().trim().max(120).optional(),
      manufacturingProcess: z.string().trim().max(1000).optional(),
      manufacturingDetails: z.string().trim().max(1000).optional(),
      countryOfOrigin: z.string().trim().max(100).optional(),
      destinationCountry: z.string().trim().max(100).optional(),
      productSpecifications: z
        .union([z.string().trim().max(2000), z.record(z.union([z.string().max(400), z.number(), z.boolean(), z.null()]))])
        .optional()
    })
    .strict()
    .refine(
      (data) => Boolean(data.productId || (data.productName && data.productName.length >= 2) || (data.description && data.description.length >= 3)),
      { message: 'Provide either productId or productName / description to analyze HS classification' }
    )
};

export const hsListRecommendationsSchema = {
  query: paginationQuerySchema.extend({
    productId: objectIdSchema.optional(),
    status: z.enum(['QUEUED', 'RUNNING', 'PENDING_REVIEW', 'REVIEWED', 'FAILED']).optional()
  })
};

export const hsReviewSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      decision: z.enum(['APPROVED', 'REJECTED', 'REQUEST_MORE_DETAILS']),
      selectedHsCode: z.string().trim().max(20).optional(),
      applyToProduct: z.boolean().optional(),
      targetProductId: objectIdSchema.optional(),
      comment: z.string().trim().max(1000).optional()
    })
    .strict()
};

export const hsReferenceSearchSchema = {
  query: z.object({
    q: z.string().trim().min(1).max(200),
    jurisdiction: z.string().trim().max(60).optional()
  })
};

// Compliance & Countries
export const complianceAssessSchema = {
  body: z
    .object({
      productId: objectIdSchema.optional(),
      shipmentId: objectIdSchema.optional(),
      hsCode: z.string().trim().max(20).optional(),
      originCountry: z.string().trim().max(100).optional(),
      destinationCountry: z.string().trim().max(100).optional()
    })
    .strict()
};

export const complianceCheckSchema = {
  body: z
    .object({
      transactionId: z.string().trim().max(80).optional(),
      productId: objectIdSchema.optional(),
      hsRecommendationId: objectIdSchema.optional(),
      shipmentId: objectIdSchema.optional(),
      hsCode: z.string().trim().max(20).optional(),
      originCountry: z.string().trim().max(100).optional(),
      destinationCountry: z.string().trim().max(100).optional(),
      incoterm: z.string().trim().max(15).optional(),
      shipmentValue: z.number().min(0).optional(),
      currency: z.string().trim().max(10).optional(),
      quantity: z.number().min(0).optional(),
      documentIds: z.array(objectIdSchema).max(15).optional(),
      documentAnalysisIds: z.array(objectIdSchema).max(6).optional(),
      productDetails: z
        .object({
          productName: z.string().trim().max(200).optional(),
          description: z.string().trim().max(3000).optional(),
          material: z.string().trim().max(200).optional(),
          composition: z.string().trim().max(500).optional(),
          intendedUse: z.string().trim().max(500).optional(),
          specifications: z.union([z.string().max(2000), z.record(z.any())]).optional()
        })
        .strict()
        .optional(),
      exporterInfo: z
        .object({
          name: z.string().trim().max(200).optional(),
          companyName: z.string().trim().max(200).optional(),
          country: z.string().trim().max(100).optional(),
          taxId: z.string().trim().max(80).optional(),
          iecCode: z.string().trim().max(80).optional()
        })
        .strict()
        .optional(),
      importerInfo: z
        .object({
          name: z.string().trim().max(200).optional(),
          companyName: z.string().trim().max(200).optional(),
          country: z.string().trim().max(100).optional(),
          taxId: z.string().trim().max(80).optional()
        })
        .strict()
        .optional()
    })
    .strict()
};

export const complianceListSchema = {
  query: paginationQuerySchema.extend({
    destinationCountry: z.string().trim().max(100).optional(),
    status: z.enum(['QUEUED', 'RUNNING', 'COMPLETED', 'REQUIRES_REVIEW', 'FAILED']).optional()
  })
};

export const countryRequirementsQuerySchema = {
  query: z.object({
    country: z.string().trim().min(1).max(100)
  })
};

export const countryCodeParamSchema = {
  params: z.object({
    countryCode: z.string().trim().min(2).max(100)
  })
};

export const compareCountriesSchema = {
  body: z
    .object({
      countryCodes: z.array(z.string().trim().min(2).max(100)).min(1).max(10)
    })
    .strict()
};

// Costing & FX
const exportCostsSchema = z
  .object({
    productCost: z.number().min(0).optional(),
    packagingCost: z.number().min(0).optional(),
    labellingCost: z.number().min(0).optional(),
    inlandTransportation: z.number().min(0).optional(),
    warehouseHandling: z.number().min(0).optional(),
    customsBrokerFees: z.number().min(0).optional(),
    inspectionFees: z.number().min(0).optional(),
    documentationFees: z.number().min(0).optional(),
    portHandling: z.number().min(0).optional(),
    freightCharges: z.number().min(0).optional(),
    insuranceCharges: z.number().min(0).optional(),
    bankCharges: z.number().min(0).optional(),
    otherExportExpenses: z.number().min(0).optional()
  })
  .strict();

const destinationCostsSchema = z
  .object({
    importDuties: z.number().min(0).optional(),
    importTaxes: z.number().min(0).optional(),
    destinationHandling: z.number().min(0).optional(),
    customsClearanceFees: z.number().min(0).optional(),
    inlandDelivery: z.number().min(0).optional(),
    otherDestinationExpenses: z.number().min(0).optional()
  })
  .strict();

export const createCostEstimateSchema = {
  body: z
    .object({
      orderId: objectIdSchema.nullable().optional(),
      quotationId: objectIdSchema.nullable().optional(),
      productId: objectIdSchema.nullable().optional(),
      quantity: z.number().positive(),
      incoterm: z.enum(Object.keys(INCOTERM_COST_RULES)),
      costCurrency: z.string().trim().length(3).toUpperCase(),
      sellingCurrency: z.string().trim().length(3).toUpperCase().optional(),
      sellingPriceTotal: z.number().min(0),
      manualExchangeRate: z.number().positive().optional(),
      exchangeRateSource: z.string().trim().max(200).optional(),
      exportCosts: exportCostsSchema.optional(),
      destinationCosts: destinationCostsSchema.optional()
    })
    .strict()
};

export const listCostEstimatesSchema = {
  query: paginationQuerySchema.extend({
    orderId: objectIdSchema.optional(),
    latestOnly: z.enum(['true', 'false']).optional()
  })
};

export const updateCostEstimateSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      quantity: z.number().positive().optional(),
      incoterm: z.enum(Object.keys(INCOTERM_COST_RULES)).optional(),
      sellingPriceTotal: z.number().min(0).optional(),
      manualExchangeRate: z.number().positive().optional(),
      exchangeRateSource: z.string().trim().max(200).optional(),
      exportCosts: exportCostsSchema.optional(),
      destinationCosts: destinationCostsSchema.optional()
    })
    .strict()
    .refine((d) => Object.keys(d).length > 0, { message: 'At least one costing field must be provided' })
};

export const recalculateCostEstimateSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      manualExchangeRate: z.number().positive().optional(),
      exchangeRateSource: z.string().trim().max(200).optional()
    })
    .strict()
    .optional()
    .default({})
};

export const exchangeRatesQuerySchema = {
  query: z.object({
    baseCurrency: z.string().trim().length(3).toUpperCase().optional(),
    targetCurrency: z.string().trim().length(3).toUpperCase().optional()
  })
};

// Market Intelligence
export const marketResearchSchema = {
  body: z
    .object({
      productId: objectIdSchema.optional(),
      hsCode: z.string().trim().max(20).optional(),
      originCountry: z.string().trim().max(100).optional(),
      destinationCountries: z.array(z.string().trim().min(2).max(100)).min(1).max(10)
    })
    .strict()
};

export const listMarketReportsSchema = {
  query: paginationQuerySchema.extend({
    hsCode: z.string().trim().max(20).optional()
  })
};

// Risk Assessment
export const createRiskAssessmentSchema = {
  body: z
    .object({
      sourceEntityType: z.enum(['ORDER', 'SHIPMENT', 'QUOTATION', 'PRODUCT', 'BUYER', 'SUPPLIER']),
      sourceEntityId: objectIdSchema,
      destinationCountry: z.string().trim().max(100).optional()
    })
    .strict()
};

export const listRiskAssessmentsSchema = {
  query: paginationQuerySchema.extend({
    sourceEntityType: z.enum(['ORDER', 'SHIPMENT', 'QUOTATION', 'PRODUCT', 'BUYER', 'SUPPLIER']).optional(),
    sourceEntityId: objectIdSchema.optional(),
    overallRiskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional()
  })
};

export const listRiskFindingsSchema = {
  params: z.object({ id: objectIdSchema }),
  query: paginationQuerySchema.extend({
    severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFORMATIONAL']).optional(),
    status: z.enum(['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'ACCEPTED_RISK', 'REOPENED']).optional()
  })
};

export const resolveRiskFindingSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().min(3).max(1000)
    })
    .strict()
};

// Assistant
export const assistantQuerySchema = {
  body: z
    .object({
      question: z.string().trim().min(2).max(2000),
      conversationId: objectIdSchema.optional(),
      contextScope: z
        .object({
          entityType: z
            .enum(['ORDER', 'SHIPMENT', 'PRODUCT', 'QUOTATION', 'DOCUMENT', 'VALIDATION', ''])
            .optional(),
          entityId: objectIdSchema.nullable().optional()
        })
        .strict()
        .optional()
    })
    .strict()
};

export const renameAssistantConversationSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      title: z.string().trim().min(1).max(200)
    })
    .strict()
};

// Document Analyzer (Phase 5)
export const analyzeDocumentsSchema = {
  body: z
    .object({
      documentIds: z.array(objectIdSchema).min(1).max(6)
    })
    .strict()
};

export const listDocumentAnalysesSchema = {
  query: paginationQuerySchema
};

export const decideAnalysisCorrectionSchema = {
  params: z.object({
    id: objectIdSchema,
    correctionId: objectIdSchema
  }),
  body: z
    .object({
      decision: z.enum(['ACCEPTED', 'REJECTED']),
      note: z.string().trim().max(500).optional()
    })
    .strict()
};

// AI Export Insights (Phase 8)
export const exportInsightsSchema = {
  body: z
    .object({
      startDate: z.string().trim().max(40).optional(),
      endDate: z.string().trim().max(40).optional(),
      productId: objectIdSchema.optional(),
      destinationCountry: z.string().trim().max(100).optional(),
      shipmentStatus: z
        .enum([
          'DRAFT',
          'DOCUMENTATION_PENDING',
          'READY_FOR_REVIEW',
          'READY_FOR_DISPATCH',
          'BOOKED',
          'CUSTOMS_PROCESSING',
          'DISPATCHED',
          'IN_TRANSIT',
          'ARRIVED',
          'DELIVERED',
          'COMPLETED',
          'ON_HOLD',
          'CANCELLED'
        ])
        .optional(),
      transactionType: z.enum(['ALL', 'SHIPMENT', 'ORDER', 'QUOTATION']).optional()
    })
    .strict()
    .optional()
};
