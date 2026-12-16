import { z } from 'zod';
import { ORDER_STATUS } from '../constants/statuses.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';
import {
  additionalChargeSchema,
  discountSchema,
  lineItemSchema,
  taxSchema
} from './quotation.validator.js';

export const createOrderSchema = {
  body: z
    .object({
      orderNumber: z.string().trim().max(40).toUpperCase().optional(),
      buyerId: objectIdSchema,
      quotationId: objectIdSchema.nullable().optional(),
      purchaseOrderNumber: z.string().trim().max(80).optional(),
      purchaseOrderDate: z.coerce.date().nullable().optional(),
      purchaseOrderFileId: z.string().trim().max(200).nullable().optional(),
      currency: z.string().trim().length(3).toUpperCase(),
      lineItems: z.array(lineItemSchema).min(1, 'At least one line item is required'),
      discount: discountSchema.optional(),
      additionalCharges: z.array(additionalChargeSchema).optional(),
      tax: taxSchema.optional(),
      incoterm: z.string().trim().min(2).max(10).toUpperCase().optional(),
      paymentTerms: z.string().trim().max(250).optional(),
      deliveryTerms: z.string().trim().max(500).optional(),
      requestedDeliveryDate: z.coerce.date().nullable().optional(),
      notes: z.string().trim().max(2000).optional()
    })
    .strict()
};

export const orderIdParamSchema = {
  params: z.object({ id: objectIdSchema })
};

export const listOrdersSchema = {
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(120).optional(),
    orderStatus: z.enum(Object.values(ORDER_STATUS)).optional(),
    buyerId: objectIdSchema.optional(),
    quotationId: objectIdSchema.optional()
  })
};

export const updateOrderSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      purchaseOrderNumber: z.string().trim().max(80).optional(),
      purchaseOrderDate: z.coerce.date().nullable().optional(),
      purchaseOrderFileId: z.string().trim().max(200).nullable().optional(),
      currency: z.string().trim().length(3).toUpperCase().optional(),
      lineItems: z.array(lineItemSchema).min(1).optional(),
      discount: discountSchema.optional(),
      additionalCharges: z.array(additionalChargeSchema).optional(),
      tax: taxSchema.optional(),
      incoterm: z.string().trim().min(2).max(10).toUpperCase().optional(),
      paymentTerms: z.string().trim().max(250).optional(),
      deliveryTerms: z.string().trim().max(500).optional(),
      requestedDeliveryDate: z.coerce.date().nullable().optional(),
      orderStatus: z.enum(Object.values(ORDER_STATUS)).optional(),
      notes: z.string().trim().max(2000).optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const comparePoSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      purchaseOrderNumber: z.string().trim().max(80).optional(),
      purchaseOrderDate: z.coerce.date().nullable().optional(),
      currency: z.string().trim().length(3).toUpperCase().optional(),
      incoterm: z.string().trim().min(2).max(10).toUpperCase().optional(),
      requestedDeliveryDate: z.coerce.date().nullable().optional(),
      expectedDeliveryReferenceDate: z.coerce.date().nullable().optional(),
      totalAmount: z.number().min(0).optional(),
      lineItems: z
        .array(
          z
            .object({
              productId: objectIdSchema.nullable().optional(),
              productName: z.string().trim().min(1).max(200),
              sku: z.string().trim().max(64).toUpperCase().optional(),
              quantity: z.number().positive(),
              unitPrice: z.number().min(0)
            })
            .strict()
        )
        .optional()
    })
    .strict()
    .optional()
    .default({})
};

export const confirmOrderSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      note: z.string().trim().max(500).optional()
    })
    .strict()
    .optional()
    .default({})
};

export const orderShipmentsSchema = {
  params: z.object({ id: objectIdSchema }),
  query: paginationQuerySchema
};
