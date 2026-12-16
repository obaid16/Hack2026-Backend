import { z } from 'zod';
import { FIELD_REVIEW_STATUS } from '../constants/processingStatuses.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const triggerProcessingSchema = {
  params: z.object({ documentId: objectIdSchema }),
  body: z
    .object({
      versionNumber: z.number().int().min(1).optional(),
      idempotencyKey: z.string().trim().min(4).max(160).optional()
    })
    .strict()
    .optional()
    .default({})
};

export const listDocumentProcessingsSchema = {
  params: z.object({ documentId: objectIdSchema }),
  query: paginationQuerySchema
};

export const processingIdParamSchema = {
  params: z.object({ processingId: objectIdSchema })
};

export const fieldParamsSchema = {
  params: z.object({
    processingId: objectIdSchema,
    fieldId: objectIdSchema
  })
};

export const updateFieldSchema = {
  params: z.object({
    processingId: objectIdSchema,
    fieldId: objectIdSchema
  }),
  body: z
    .object({
      value: z.union([z.string().max(4000), z.number(), z.boolean(), z.null()]).optional(),
      reviewStatus: z
        .enum([
          FIELD_REVIEW_STATUS.EDITED,
          FIELD_REVIEW_STATUS.MISSING,
          FIELD_REVIEW_STATUS.MANUAL,
          FIELD_REVIEW_STATUS.ACCEPTED,
          FIELD_REVIEW_STATUS.REJECTED
        ])
        .optional(),
      reviewComment: z.string().trim().max(500).optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field property must be updated'
    })
};

export const approveFieldSchema = {
  params: z.object({
    processingId: objectIdSchema,
    fieldId: objectIdSchema
  }),
  body: z
    .object({
      comment: z.string().trim().max(500).optional()
    })
    .strict()
    .optional()
    .default({})
};

export const rejectFieldSchema = {
  params: z.object({
    processingId: objectIdSchema,
    fieldId: objectIdSchema
  }),
  body: z
    .object({
      reason: z.string().trim().min(2, 'Rejection reason is required').max(500)
    })
    .strict()
};

export const approveExtractionSchema = {
  params: z.object({ processingId: objectIdSchema }),
  body: z
    .object({
      comment: z.string().trim().max(1000).optional()
    })
    .strict()
    .optional()
    .default({})
};

export const rejectExtractionSchema = {
  params: z.object({ processingId: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().min(3, 'Rejection reason is required').max(1000)
    })
    .strict()
};
