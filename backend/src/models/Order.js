import mongoose from 'mongoose';
import { ORDER_STATUS } from '../constants/statuses.js';

const orderLineItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    productName: { type: String, required: true, trim: true, maxlength: 200 },
    sku: { type: String, trim: true, uppercase: true, maxlength: 64, default: '' },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    hsCode: { type: String, trim: true, maxlength: 20, default: '' },
    unitOfMeasurement: { type: String, trim: true, uppercase: true, maxlength: 30, default: 'UNIT' },
    quantity: { type: Number, required: true, min: 0.0001 },
    unitPrice: { type: Number, required: true, min: 0 },
    discountType: { type: String, enum: ['NONE', 'FIXED', 'PERCENTAGE'], default: 'NONE' },
    discountValue: { type: Number, min: 0, default: 0 },
    discountAmount: { type: Number, min: 0, default: 0 },
    lineTotal: { type: Number, min: 0, required: true }
  },
  { _id: false }
);

const discrepancySchema = new mongoose.Schema(
  {
    field: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    severity: { type: String, enum: ['ERROR', 'WARNING', 'INFO'], required: true },
    quotationValue: { type: mongoose.Schema.Types.Mixed, default: null },
    purchaseOrderValue: { type: mongoose.Schema.Types.Mixed, default: null },
    message: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const historyEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true, maxlength: 80 },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, default: null },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 500, default: '' }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40
    },
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Buyer',
      required: [true, 'buyerId is required'],
      index: true
    },
    quotationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quotation',
      default: null,
      index: true
    },
    purchaseOrderNumber: { type: String, trim: true, maxlength: 80, default: '' },
    purchaseOrderDate: { type: Date, default: null },
    purchaseOrderFileId: { type: String, trim: true, maxlength: 200, default: null },
    products: {
      type: [
        new mongoose.Schema(
          {
            productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
            productName: { type: String, required: true, trim: true, maxlength: 200 },
            sku: { type: String, trim: true, uppercase: true, maxlength: 64, default: '' },
            quantity: { type: Number, required: true, min: 0.0001 },
            unitOfMeasurement: { type: String, trim: true, uppercase: true, maxlength: 30, default: 'UNIT' }
          },
          { _id: false }
        )
      ],
      default: []
    },
    lineItems: {
      type: [orderLineItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must include at least one line item'
      }
    },
    subtotal: { type: Number, required: true, min: 0 },
    discount: {
      type: { type: String, enum: ['NONE', 'FIXED', 'PERCENTAGE'], default: 'NONE' },
      value: { type: Number, min: 0, default: 0 },
      amount: { type: Number, min: 0, default: 0 }
    },
    additionalCharges: {
      type: [
        new mongoose.Schema(
          {
            label: { type: String, required: true, trim: true, maxlength: 120 },
            amount: { type: Number, required: true, min: 0 }
          },
          { _id: false }
        )
      ],
      default: []
    },
    additionalChargesTotal: { type: Number, min: 0, default: 0 },
    tax: {
      rate: { type: Number, min: 0, max: 100, default: 0 },
      amount: { type: Number, min: 0, default: 0 }
    },
    totalAmount: { type: Number, required: true, min: 0 },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
      default: 'USD'
    },
    incoterm: { type: String, trim: true, uppercase: true, maxlength: 10, default: 'FOB' },
    paymentTerms: { type: String, trim: true, maxlength: 250, default: '' },
    deliveryTerms: { type: String, trim: true, maxlength: 500, default: '' },
    confirmedDate: { type: Date, default: null },
    requestedDeliveryDate: { type: Date, default: null },
    orderStatus: {
      type: String,
      enum: Object.values(ORDER_STATUS),
      default: ORDER_STATUS.DRAFT,
      index: true
    },
    poComparisonResult: {
      comparedAt: { type: Date, default: null },
      comparedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      matched: { type: Boolean, default: null },
      summary: { type: String, trim: true, maxlength: 500, default: '' },
      discrepancies: { type: [discrepancySchema], default: [] }
    },
    history: { type: [historyEntrySchema], default: [] },
    notes: { type: String, trim: true, maxlength: 2000, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deletedAt: { type: Date, default: null, index: true }
  },
  {
    timestamps: true,
    collection: 'orders',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

orderSchema.index(
  { companyId: 1, orderNumber: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);
orderSchema.index({ companyId: 1, buyerId: 1, createdAt: -1 });
orderSchema.index({ companyId: 1, orderStatus: 1, createdAt: -1 });
orderSchema.index({ companyId: 1, purchaseOrderNumber: 1 });

export const Order = mongoose.model('Order', orderSchema);
