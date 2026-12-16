import { z } from 'zod';
import { HS_REVIEW_STATUS, RECORD_STATUS } from '../constants/statuses.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

const hsCandidateSchema = z
  .object({
    code: z.string().trim().min(2).max(20),
    description: z.string().trim().max(400).optional(),
    confidence: z.number().min(0).max(1).nullable().optional(),
    source: z.string().trim().max(80).optional()
  })
  .strict();

const packagingDetailsSchema = z
  .object({
    packagingType: z.string().trim().max(120).optional(),
    unitsPerPackage: z.number().min(0).nullable().optional(),
    packageMaterial: z.string().trim().max(120).optional(),
    labelingRequirements: z.string().trim().max(400).optional(),
    notes: z.string().trim().max(500).optional()
  })
  .strict();

const weightSchema = z
  .object({
    netWeight: z.number().min(0).nullable().optional(),
    grossWeight: z.number().min(0).nullable().optional(),
    unit: z.string().trim().max(10).toUpperCase().optional()
  })
  .strict();

const dimensionsSchema = z
  .object({
    length: z.number().min(0).nullable().optional(),
    width: z.number().min(0).nullable().optional(),
    height: z.number().min(0).nullable().optional(),
    unit: z.string().trim().max(10).toUpperCase().optional()
  })
  .strict();

const imageSchema = z
  .object({
    url: z.string().trim().max(500).optional(),
    fileKey: z.string().trim().max(500).optional(),
    caption: z.string().trim().max(200).optional()
  })
  .strict();

const productBodyFields = {
  productName: z.string().trim().min(2).max(200),
  SKU: z.string().trim().max(64).toUpperCase().optional().or(z.literal('')),
  description: z.string().trim().max(3000).optional(),
  category: z.string().trim().max(120).optional(),
  subcategory: z.string().trim().max(120).optional(),
  material: z.string().trim().max(200).optional(),
  composition: z.string().trim().max(500).optional(),
  manufacturingDetails: z.string().trim().max(1000).optional(),
  intendedUse: z.string().trim().max(500).optional(),
  productSpecifications: z
    .record(z.string().trim().min(1).max(80), z.union([z.string().max(400), z.number(), z.boolean()]))
    .optional(),
  unitOfMeasurement: z.string().trim().min(1).max(30).toUpperCase().optional(),
  countryOfOrigin: z.string().trim().max(100).optional(),
  packagingDetails: packagingDetailsSchema.optional(),
  weight: weightSchema.optional(),
  dimensions: dimensionsSchema.optional(),
  hsCodeCandidates: z.array(hsCandidateSchema).optional(),
  selectedHsCode: z.string().trim().max(20).nullable().optional(),
  hsCodeReviewStatus: z.enum(Object.values(HS_REVIEW_STATUS)).optional(),
  images: z.array(imageSchema).optional(),
  status: z.enum(Object.values(RECORD_STATUS)).optional()
};

export const createProductSchema = {
  body: z.object(productBodyFields).strict()
};

export const productIdParamSchema = {
  params: z.object({ id: objectIdSchema })
};

export const listProductsSchema = {
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(120).optional(),
    category: z.string().trim().max(120).optional(),
    countryOfOrigin: z.string().trim().max(100).optional(),
    hsCodeReviewStatus: z.enum(Object.values(HS_REVIEW_STATUS)).optional(),
    status: z.enum(Object.values(RECORD_STATUS)).optional()
  })
};

export const updateProductSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      ...productBodyFields,
      productName: productBodyFields.productName.optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};
