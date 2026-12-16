import { z } from 'zod';
import { MILESTONE_STATUS, SHIPMENT_STATUS } from '../constants/statuses.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

const partySnapshotSchema = z
  .object({
    name: z.string().trim().max(200).optional(),
    companyName: z.string().trim().max(200).optional(),
    address: z.string().trim().max(500).optional(),
    country: z.string().trim().max(100).optional(),
    taxId: z.string().trim().max(80).optional(),
    iecCode: z.string().trim().max(80).optional(),
    email: z.string().trim().email().max(254).optional().or(z.literal('')),
    phone: z.string().trim().max(40).optional()
  })
  .strict();

const shipmentProductSchema = z
  .object({
    productId: objectIdSchema.nullable().optional(),
    productName: z.string().trim().min(1).max(200),
    sku: z.string().trim().max(64).toUpperCase().optional(),
    hsCode: z.string().trim().max(20).optional(),
    quantity: z.number().positive('quantity must be greater than zero'),
    unitOfMeasurement: z.string().trim().min(1).max(30).toUpperCase().optional(),
    unitPrice: z.number().min(0).optional(),
    netWeight: z.number().min(0).nullable().optional(),
    grossWeight: z.number().min(0).nullable().optional()
  })
  .strict();

const packageDetailsSchema = z
  .object({
    totalPackages: z.number().int().min(0).optional(),
    packageType: z.string().trim().max(100).optional(),
    totalNetWeight: z.number().min(0).optional(),
    totalGrossWeight: z.number().min(0).optional(),
    weightUnit: z.string().trim().max(10).toUpperCase().optional(),
    totalVolume: z.number().min(0).optional(),
    volumeUnit: z.string().trim().max(10).toUpperCase().optional(),
    marksAndNumbers: z.string().trim().max(400).optional()
  })
  .strict();

export const createShipmentSchema = {
  body: z
    .object({
      shipmentNumber: z.string().trim().max(40).toUpperCase().optional(),
      orderId: objectIdSchema.nullable().optional(),
      buyerId: objectIdSchema.nullable().optional(),
      exporterDetails: partySnapshotSchema.optional(),
      importerDetails: partySnapshotSchema.optional(),
      originCountry: z.string().trim().min(2).max(100).optional(),
      destinationCountry: z.string().trim().min(2).max(100).optional(),
      originPort: z.string().trim().max(120).optional(),
      destinationPort: z.string().trim().max(120).optional(),
      shipmentDate: z.coerce.date().nullable().optional(),
      expectedDepartureDate: z.coerce.date().nullable().optional(),
      expectedArrivalDate: z.coerce.date().nullable().optional(),
      incoterm: z.string().trim().min(2).max(10).toUpperCase().optional(),
      currency: z.string().trim().length(3).toUpperCase().optional(),
      products: z.array(shipmentProductSchema).min(1).optional(),
      packageDetails: packageDetailsSchema.optional(),
      transportMode: z.enum(['SEA', 'AIR', 'ROAD', 'RAIL', 'MULTIMODAL']).optional(),
      freightForwarder: z.string().trim().max(160).optional(),
      carrierName: z.string().trim().max(160).optional(),
      containerNumber: z.string().trim().max(60).toUpperCase().optional(),
      bookingReference: z.string().trim().max(100).optional(),
      trackingReference: z.string().trim().max(100).optional()
    })
    .strict()
    .refine((data) => Boolean(data.orderId || data.buyerId), {
      message: 'Either orderId or buyerId is required to create a shipment'
    })
};

export const shipmentIdParamSchema = {
  params: z.object({ id: objectIdSchema })
};

export const listShipmentsSchema = {
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(120).optional(),
    shipmentStatus: z.enum(Object.values(SHIPMENT_STATUS)).optional(),
    buyerId: objectIdSchema.optional(),
    orderId: objectIdSchema.optional(),
    transportMode: z.enum(['SEA', 'AIR', 'ROAD', 'RAIL', 'MULTIMODAL']).optional(),
    destinationCountry: z.string().trim().max(100).optional()
  })
};

export const updateShipmentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      exporterDetails: partySnapshotSchema.optional(),
      importerDetails: partySnapshotSchema.optional(),
      originCountry: z.string().trim().min(2).max(100).optional(),
      destinationCountry: z.string().trim().min(2).max(100).optional(),
      originPort: z.string().trim().max(120).optional(),
      destinationPort: z.string().trim().max(120).optional(),
      shipmentDate: z.coerce.date().nullable().optional(),
      expectedDepartureDate: z.coerce.date().nullable().optional(),
      expectedArrivalDate: z.coerce.date().nullable().optional(),
      actualDepartureDate: z.coerce.date().nullable().optional(),
      actualArrivalDate: z.coerce.date().nullable().optional(),
      incoterm: z.string().trim().min(2).max(10).toUpperCase().optional(),
      currency: z.string().trim().length(3).toUpperCase().optional(),
      products: z.array(shipmentProductSchema).min(1).optional(),
      packageDetails: packageDetailsSchema.optional(),
      transportMode: z.enum(['SEA', 'AIR', 'ROAD', 'RAIL', 'MULTIMODAL']).optional(),
      freightForwarder: z.string().trim().max(160).optional(),
      carrierName: z.string().trim().max(160).optional(),
      containerNumber: z.string().trim().max(60).toUpperCase().optional(),
      bookingReference: z.string().trim().max(100).optional(),
      trackingReference: z.string().trim().max(100).optional(),
      customsStatus: z
        .enum(['NOT_STARTED', 'DOCUMENTS_SUBMITTED', 'UNDER_EXAMINATION', 'CLEARED', 'HELD'])
        .optional(),
      shipmentStatus: z.enum(Object.values(SHIPMENT_STATUS)).optional(),
      documentationStatus: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'READY', 'COMPLETED']).optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const createMilestoneSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      milestoneType: z.string().trim().min(2).max(80).toUpperCase(),
      description: z.string().trim().max(500).optional(),
      plannedDate: z.coerce.date().nullable().optional(),
      actualDate: z.coerce.date().nullable().optional(),
      status: z.enum(Object.values(MILESTONE_STATUS)).optional(),
      source: z.enum(['MANUAL', 'SYSTEM', 'CARRIER']).optional(),
      notes: z.string().trim().max(1000).optional()
    })
    .strict()
};

export const updateMilestoneSchema = {
  params: z.object({
    id: objectIdSchema,
    milestoneId: objectIdSchema
  }),
  body: z
    .object({
      description: z.string().trim().max(500).optional(),
      plannedDate: z.coerce.date().nullable().optional(),
      actualDate: z.coerce.date().nullable().optional(),
      status: z.enum(Object.values(MILESTONE_STATUS)).optional(),
      notes: z.string().trim().max(1000).optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const shipmentActivitiesSchema = {
  params: z.object({ id: objectIdSchema }),
  query: paginationQuerySchema
};
