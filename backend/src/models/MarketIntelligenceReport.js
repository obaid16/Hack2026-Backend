import mongoose from 'mongoose';

const marketComparisonItemSchema = new mongoose.Schema(
  {
    destinationCountry: { type: String, required: true },
    destinationCountryCode: { type: String, required: true },
    importValueUsd: { type: Number, default: null },
    importVolume: { type: Number, default: null },
    volumeUnit: { type: String, default: '' },
    historicalGrowthPct: { type: Number, default: null },
    relevantPeriod: { type: String, default: '' },
    source: { type: String, default: '' },
    sourceUrl: { type: String, default: '' },
    sourceTimestamp: { type: Date, default: null },
    availableTariffInformation: { type: String, default: 'Unavailable' },
    tradeAgreements: { type: [String], default: [] },
    dataCoverage: { type: String, default: 'DATA_NOT_AVAILABLE' },
    opportunityIndicator: { type: String, default: 'INSUFFICIENT_DATA' },
    dataLimitations: { type: [String], default: [] }
  },
  { _id: false }
);

const marketIntelligenceReportSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    reportNumber: { type: String, required: true, trim: true, uppercase: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    hsCode: { type: String, required: true, trim: true },
    originCountry: { type: String, trim: true, default: '' },
    destinationCountries: { type: [String], required: true },
    comparisons: { type: [marketComparisonItemSchema], default: [] },
    periodMismatchDetected: { type: Boolean, default: false },
    aiInterpretation: {
      summary: { type: String, default: '' },
      isAiInterpretation: { type: Boolean, default: true },
      providerStatus: { type: String, default: 'NOT_REQUESTED' },
      disclaimer: {
        type: String,
        default: 'AI interpretation summarizes retrieved statistics only and does not guarantee demand, pricing, or profitability.'
      }
    },
    dataDisclaimer: {
      type: String,
      default: 'Market indicators reflect retrieved historical statistical periods and carry no guarantee of commercial profitability.'
    },
    status: {
      type: String,
      enum: ['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED'],
      default: 'COMPLETED'
    },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'market_intelligence_reports',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

marketIntelligenceReportSchema.index({ companyId: 1, reportNumber: 1 }, { unique: true });

export const MarketIntelligenceReport = mongoose.model(
  'MarketIntelligenceReport',
  marketIntelligenceReportSchema
);
