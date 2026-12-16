import { z } from 'zod';
import {
  FINDING_CATEGORIES,
  FINDING_STATUS,
  TOLERANCE_TYPES,
  VALIDATION_COMPARISON_PAIRS,
  VALIDATION_OVERALL_RESULT,
  VALIDATION_PROFILES,
  VALIDATION_RULE_TYPES,
  VALIDATION_RUN_STATUS,
  VALIDATION_SEVERITIES,
  VALIDATION_SOURCE_ENTITIES
} from '../constants/validations.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const createValidationRunSchema = {
  body: z
    .object({
      validationProfile: z.enum(Object.values(VALIDATION_PROFILES)),
      sourceEntityType: z.enum(VALIDATION_SOURCE_ENTITIES),
      sourceEntityId: objectIdSchema,
      explicitSourceIds: z
        .object({
          documentIds: z.array(objectIdSchema).optional(),
          generatedDocumentIds: z.array(objectIdSchema).optional(),
          processingIds: z.array(objectIdSchema).optional(),
          includeUnreviewedCandidates: z.boolean().optional()
        })
        .strict()
        .optional(),
      idempotencyKey: z.string().trim().min(4).max(120).optional(),
      requestAiAssistance: z.boolean().optional(),
      executeSynchronously: z.boolean().optional()
    })
    .strict()
};

export const listValidationRunsSchema = {
  query: paginationQuerySchema.extend({
    validationProfile: z.enum(Object.values(VALIDATION_PROFILES)).optional(),
    status: z.enum(Object.values(VALIDATION_RUN_STATUS)).optional(),
    overallResult: z.enum(Object.values(VALIDATION_OVERALL_RESULT)).optional(),
    sourceEntityType: z.enum(VALIDATION_SOURCE_ENTITIES).optional(),
    sourceEntityId: objectIdSchema.optional(),
    isStale: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(120).optional()
  })
};

export const runIdParamSchema = {
  params: z.object({ id: objectIdSchema })
};

export const findingIdParamSchema = {
  params: z.object({ findingId: objectIdSchema })
};

export const getReportSchema = {
  params: z.object({ id: objectIdSchema }),
  query: z.object({
    format: z.enum(['json', 'html', 'pdf']).optional().default('json')
  })
};

export const listRunFindingsSchema = {
  params: z.object({ id: objectIdSchema }),
  query: paginationQuerySchema.extend({
    severity: z.enum(Object.values(VALIDATION_SEVERITIES)).optional(),
    status: z.enum(Object.values(FINDING_STATUS)).optional(),
    comparisonPair: z.enum(Object.values(VALIDATION_COMPARISON_PAIRS)).optional(),
    blocking: z.enum(['true', 'false']).optional()
  })
};

export const revalidateRunSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      validationProfile: z.enum(Object.values(VALIDATION_PROFILES)).optional(),
      explicitSourceIds: z
        .object({
          documentIds: z.array(objectIdSchema).optional(),
          generatedDocumentIds: z.array(objectIdSchema).optional(),
          processingIds: z.array(objectIdSchema).optional(),
          includeUnreviewedCandidates: z.boolean().optional()
        })
        .strict()
        .optional(),
      requestAiAssistance: z.boolean().optional(),
      executeSynchronously: z.boolean().optional()
    })
    .strict()
    .optional()
    .default({})
};

export const resolveFindingSchema = {
  params: z.object({ findingId: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().min(3, 'Resolution reason is required').max(1000)
    })
    .strict()
};

export const addFindingCommentSchema = {
  params: z.object({ findingId: objectIdSchema }),
  body: z
    .object({
      comment: z.string().trim().min(1).max(1000)
    })
    .strict()
};

export const listRulesSchema = {
  query: z.object({
    comparisonPair: z.enum(Object.values(VALIDATION_COMPARISON_PAIRS)).optional(),
    isEnabled: z.enum(['true', 'false']).optional()
  })
};

export const ruleIdParamSchema = {
  params: z.object({ ruleId: z.string().trim().min(2).max(80) })
};

const toleranceConfigSchema = z
  .object({
    type: z.enum(Object.values(TOLERANCE_TYPES)),
    value: z.number().min(0),
    currency: z.string().trim().max(3).toUpperCase().optional(),
    unit: z.string().trim().max(20).toUpperCase().optional(),
    roundingDecimals: z.number().int().min(0).max(6).optional()
  })
  .strict();

export const createRuleSchema = {
  body: z
    .object({
      ruleId: z.string().trim().min(3).max(80).regex(/^[A-Za-z0-9_-]+$/),
      name: z.string().trim().min(3).max(160),
      description: z.string().trim().max(500).optional(),
      comparisonPair: z.enum(Object.values(VALIDATION_COMPARISON_PAIRS)),
      comparisonType: z.enum(Object.values(VALIDATION_RULE_TYPES)),
      category: z.enum(Object.values(FINDING_CATEGORIES)).optional(),
      sourceDocumentTypes: z.array(z.string().trim()).optional(),
      fieldMappings: z
        .object({
          fieldA: z.string().trim().min(1),
          fieldB: z.string().trim().optional(),
          fieldLabel: z.string().trim().min(1),
          unitFieldA: z.string().trim().optional(),
          unitFieldB: z.string().trim().optional(),
          currencyFieldA: z.string().trim().optional(),
          currencyFieldB: z.string().trim().optional()
        })
        .strict(),
      defaultSeverity: z.enum(Object.values(VALIDATION_SEVERITIES)),
      toleranceConfig: toleranceConfigSchema.optional(),
      blocking: z.boolean().optional(),
      isEnabled: z.boolean().optional(),
      ruleVersion: z.string().trim().min(1).max(24).optional()
    })
    .strict()
};

export const updateRuleSchema = {
  params: z.object({ ruleId: z.string().trim().min(2).max(80) }),
  body: z
    .object({
      name: z.string().trim().min(3).max(160).optional(),
      description: z.string().trim().max(500).optional(),
      defaultSeverity: z.enum(Object.values(VALIDATION_SEVERITIES)).optional(),
      toleranceConfig: toleranceConfigSchema.optional(),
      blocking: z.boolean().optional(),
      isEnabled: z.boolean().optional()
    })
    .strict()
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one rule field must be provided'
    })
};

export const entityHistorySchema = {
  params: z.object({
    entityType: z.enum(VALIDATION_SOURCE_ENTITIES),
    entityId: objectIdSchema
  }),
  query: paginationQuerySchema
};
