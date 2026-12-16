import { z } from 'zod';
import { QUOTATION_STATUS } from '../constants/statuses.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const lineItemSchema = z
  .object({
    productId: objectIdSchema.nullable().optional(),
    productName: z.string().trim().min(1).max(200),
    sku: z.string().trim().max(64).toUpperCase().optional(),
    description: z.string().trim().max(1000).optional(),
    hsCode: z.string().trim().max(20).optional(),
    unitOfMeasurement: z.string().trim().min(1).max(30).toUpperCase().optional(),
    quantity: z.number().positive('quantity must be greater than zero'),
    unitPrice: z.number().min(0, 'unitPrice cannot be negative'),
    discountType: z.enum(['NONE', 'FIXED', 'PERCENTAGE']).optional(),
    discountValue: z.number().min(0).optional()
  })
  .strict();

export const discountSchema = z
  .object({
    type: z.enum(['NONE', 'FIXED', 'PERCENTAGE']).default('NONE'),
    value: z.number().min(0).default(0)
  })
  .strict();

export const additionalChargeSchema = z
  .object({
    label: z.string().trim().min(1).max(120),
    amount: z.number().min(0)
  })
  .strict();

export const taxSchema = z
  .object({
    rate: z.number().min(0).max(100).optional(),
    amount: z.number().min(0).optional()
  })
  .strict();

export const createQuotationSchema = {
  body: z
    .object({
      quotationNumber: z.string().trim().max(40).toUpperCase().optional(),
      enquiryId: objectIdSchema.nullable().optional(),
      buyerId: objectIdSchema,
      quotationDate: z.coerce.date().optional(),
      validUntil: z.coerce.date(),
      currency: z.string().trim().length(3, 'Currency must be a 3-letter ISO code').toUpperCase(),
      lineItems: z.array(lineItemSchema).min(1, 'At least one line item is required'),
      discount: discountSchema.optional(),
      additionalCharges: z.array(additionalChargeSchema).optional(),
      tax: taxSchema.optional(),
      incoterm: z.string().trim().min(2).max(10).toUpperCase().optional(),
      paymentTerms: z.string().trim().max(250).optional(),
      deliveryTerms: z.string().trim().max(500).optional(),
      shippingTerms: z.string().trim().max(500).optional(),
      notes: z.string().trim().max(2000).optional()
    })
    .strict()
};

export const quotationIdParamSchema = {
  params: z.object({ id: objectIdSchema })
};

export const listQuotationsSchema = {
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(120).optional(),
    status: z.enum(Object.values(QUOTATION_STATUS)).optional(),
    buyerId: objectIdSchema.optional(),
    enquiryId: objectIdSchema.optional(),
    latestOnly: z.enum(['true', 'false']).optional()
  })
};

export const updateQuotationSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      createNewVersion: z.boolean().optional(),
      validUntil: z.coerce.date().optional(),
      currency: z.string().trim().length(3).toUpperCase().optional(),
      lineItems: z.array(lineItemSchema).min(1).optional(),
      discount: discountSchema.optional(),
      additionalCharges: z.array(additionalChargeSchema).optional(),
      tax: taxSchema.optional(),
      incoterm: z.string().trim().min(2).max(10).toUpperCase().optional(),
      paymentTerms: z.string().trim().max(250).optional(),
      deliveryTerms: z.string().trim().max(500).optional(),
      shippingTerms: z.string().trim().max(500).optional(),
      notes: z.string().trim().max(2000).optional(),
      status: z
        .enum([
          QUOTATION_STATUS.DRAFT,
          QUOTATION_STATUS.UNDER_REVIEW,
          QUOTATION_STATUS.SENT,
          QUOTATION_STATUS.ACCEPTED,
          QUOTATION_STATUS.EXPIRED
        ])
        .optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const approveQuotationSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      comment: z.string().trim().max(500).optional()
    })
    .strict()
    .optional()
    .default({})
};

export const rejectQuotationSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().min(3, 'Rejection reason is required').max(500)
    })
    .strict()
};

export const convertQuotationToOrderSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      purchaseOrderNumber: z.string().trim().max(80).optional(),
      purchaseOrderDate: z.coerce.date().optional(),
      requestedDeliveryDate: z.coerce.date().nullable().optional(),
      notes: z.string().trim().max(2000).optional()
    })
    .strict()
    .optional()
    .default({})
};
