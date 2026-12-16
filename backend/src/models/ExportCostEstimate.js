import mongoose from 'mongoose';

const costLineSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    side: { type: String, enum: ['EXPORT', 'DESTINATION'], required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, trim: true, uppercase: true },
    convertedAmount: { type: Number, required: true, min: 0 },
    borneBy: { type: String, enum: ['EXPORTER', 'IMPORTER', 'UNALLOCATED'], required: true }
  },
  { _id: false }
);

const exportCostEstimateSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    estimateNumber: { type: String, required: true, trim: true, uppercase: true },
    estimateGroupId: { type: String, required: true, trim: true, index: true },
    version: { type: Number, required: true, min: 1, default: 1 },
    isLatestVersion: { type: Boolean, default: true, index: true },
    parentEstimateId: { type: mongoose.Schema.Types.ObjectId, ref: 'ExportCostEstimate', default: null },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null, index: true },
    quotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation', default: null },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    quantity: { type: Number, required: true, min: 0.0001 },
    incoterm: { type: String, required: true, trim: true, uppercase: true },
    incotermsEdition: { type: String, default: 'Incoterms 2020' },
    costCurrency: { type: String, required: true, trim: true, uppercase: true },
    sellingCurrency: { type: String, required: true, trim: true, uppercase: true },
    sellingPriceTotal: { type: Number, required: true, min: 0 },
    inputsSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    costBreakdown: { type: [costLineSchema], default: [] },
    exchangeRateUsed: {
      baseCurrency: { type: String, default: '' },
      targetCurrency: { type: String, default: '' },
      rate: { type: Number, default: 1 },
      rateType: { type: String, default: 'SAME_CURRENCY' },
      provider: { type: String, default: '' },
      rateTimestamp: { type: Date, default: null },
      sourceReference: { type: String, default: '' }
    },
    results: {
      totalProductCost: { type: Number, required: true },
      totalExportCosts: { type: Number, required: true },
      estimatedDestinationCosts: { type: Number, required: true },
      exporterBorneCosts: { type: Number, required: true },
      importerBorneCosts: { type: Number, required: true },
      totalEstimatedLandedCost: { type: Number, required: true },
      estimatedRevenue: { type: Number, required: true },
      estimatedProfit: { type: Number, required: true },
      profitMarginPct: { type: Number, required: true },
      costPerUnit: { type: Number, required: true }
    },
    assumptions: { type: [String], default: [] },
    excludedCosts: { type: [String], default: [] },
    warnings: { type: [String], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'export_cost_estimates',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

exportCostEstimateSchema.index({ companyId: 1, estimateNumber: 1, version: 1 }, { unique: true });

export const ExportCostEstimate = mongoose.model('ExportCostEstimate', exportCostEstimateSchema);
