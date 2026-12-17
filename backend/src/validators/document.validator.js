import { z } from 'zod';
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_ENTITY_TYPES
} from '../constants/documentCategories.js';
import { DOCUMENT_STATUS } from '../constants/documentStatuses.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

const relatedEntitySchema = z
  .object({
    entityType: z.enum(Object.values(DOCUMENT_ENTITY_TYPES)),
    entityId: objectIdSchema
  })
  .strict();

export const uploadIntentSchema = {
  body: z
    .object({
      originalFileName: z.string().trim().min(1).max(255),
      mimeType: z.string().trim().min(3).max(140),
      fileSize: z.number().int().positive('fileSize must be greater than 0'),
      category: z.enum(Object.values(DOCUMENT_CATEGORIES)),
      documentTitle: z.string().trim().min(1).max(200).optional(),
      description: z.string().trim().max(2000).optional(),
      entityType: z.enum(Object.values(DOCUMENT_ENTITY_TYPES)),
      entityId: objectIdSchema,
      relatedEntities: z.array(relatedEntitySchema).max(20).optional(),
      expiryDate: z.coerce.date().nullable().optional(),
      tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
      metadata: z
        .record(z.string().trim().min(1).max(80), z.union([z.string().max(400), z.number(), z.boolean()]))
        .optional(),
      expectedChecksumSHA256: z
        .string()
        .trim()
        .regex(/^[a-fA-F0-9]{64}$/, 'Invalid SHA-256 hex checksum')
        .optional(),
      allowDuplicate: z.boolean().optional()
    })
    .strict()
};

export const completeUploadSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      versionNumber: z.number().int().min(1).optional(),
      expectedChecksumSHA256: z
        .string()
        .trim()
        .regex(/^[a-fA-F0-9]{64}$/, 'Invalid SHA-256 hex checksum')
        .optional(),
      allowDuplicate: z.boolean().optional()
    })
    .strict()
    .optional()
    .default({})
};

export const newVersionSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      originalFileName: z.string().trim().min(1).max(255),
      mimeType: z.string().trim().min(3).max(140),
      fileSize: z.number().int().positive('fileSize must be greater than 0'),
      changeDescription: z.string().trim().max(500).optional()
    })
    .strict()
};

export const documentIdParamSchema = {
  params: z.object({ id: objectIdSchema })
};

export const downloadUrlSchema = {
  params: z.object({ id: objectIdSchema }),
  query: z.object({
    version: z.coerce.number().int().min(1).optional()
  })
};

export const listDocumentsSchema = {
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(120).optional(),
    category: z.enum(Object.values(DOCUMENT_CATEGORIES)).optional(),
    entityType: z.enum(Object.values(DOCUMENT_ENTITY_TYPES)).optional(),
    entityId: objectIdSchema.optional(),
    status: z.enum(Object.values(DOCUMENT_STATUS)).optional(),
    uploadedBy: objectIdSchema.optional(),
    fileExtension: z.string().trim().max(20).optional(),
    tag: z.string().trim().max(50).optional(),
    fromDate: z.coerce.date().optional(),
    toDate: z.coerce.date().optional(),
    sortBy: z.enum(['createdAt', 'updatedAt', 'documentTitle', 'fileSize', 'status']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional()
  })
};

export const updateDocumentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      documentTitle: z.string().trim().min(1).max(200).optional(),
      description: z.string().trim().max(2000).optional(),
      category: z.enum(Object.values(DOCUMENT_CATEGORIES)).optional(),
      expiryDate: z.coerce.date().nullable().optional(),
      tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
      metadata: z
        .record(z.string().trim().min(1).max(80), z.union([z.string().max(400), z.number(), z.boolean()]))
        .optional(),
      status: z.enum([DOCUMENT_STATUS.UNDER_REVIEW, DOCUMENT_STATUS.AVAILABLE]).optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const approveDocumentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      comment: z.string().trim().max(500).optional()
    })
    .strict()
    .optional()
    .default({})
};

export const rejectDocumentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().min(3, 'Rejection reason is required').max(500)
    })
    .strict()
};

export const archiveDocumentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().max(500).optional()
    })
    .strict()
    .optional()
    .default({})
};

export const linkEntitySchema = {
  params: z.object({ id: objectIdSchema }),
  body: relatedEntitySchema
};

export const entityParamsSchema = {
  params: z.object({
    entityType: z.enum(Object.values(DOCUMENT_ENTITY_TYPES)),
    entityId: objectIdSchema
  }),
  query: paginationQuerySchema.extend({
    category: z.enum(Object.values(DOCUMENT_CATEGORIES)).optional()
  })
};

export const documentActivitiesSchema = {
  params: z.object({ id: objectIdSchema }),
  query: paginationQuerySchema
};
