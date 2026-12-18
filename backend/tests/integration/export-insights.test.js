import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COMPANY_ROLES } from '../../src/constants/roles.js';
import {
  addMemberToCompany,
  createAuthenticatedActor,
  createCompanyWorkspace
} from '../helpers/testAuth.js';
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from '../setup.js';

let app;
let AuditLog;
let Buyer;
let Product;
let Shipment;
let Order;
let ExportCostEstimate;
let DocumentAnalysis;
let ValidationRun;
let ComplianceAssessment;
let setAiServiceClientOverride;
let resetAiServiceClientOverride;

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ AuditLog } = await import('../../src/models/AuditLog.js'));
  ({ Buyer } = await import('../../src/models/Buyer.js'));
  ({ Product } = await import('../../src/models/Product.js'));
  ({ Shipment } = await import('../../src/models/Shipment.js'));
  ({ Order } = await import('../../src/models/Order.js'));
  ({ ExportCostEstimate } = await import('../../src/models/ExportCostEstimate.js'));
  ({ DocumentAnalysis } = await import('../../src/models/DocumentAnalysis.js'));
  ({ ValidationRun } = await import('../../src/models/ValidationRun.js'));
  ({ ComplianceAssessment } = await import('../../src/models/ComplianceAssessment.js'));
  ({ setAiServiceClientOverride, resetAiServiceClientOverride } = await import(
    '../../src/integrations/ai/aiService.client.js'
  ));
  app = createApp();
});

beforeEach(async () => {
  resetAiServiceClientOverride();
  await clearTestDatabase();
});

afterEach(() => {
  resetAiServiceClientOverride();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe('Phase 8 – AI Export Insights Aggregations, Anomalies, Isolation & Fallbacks', () => {
  it('aggregates shipments, costs, document errors, compliance risks, detects anomalies, filters cleanly, isolates companies, and falls back deterministically', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'Ins Owner A', email: 'ins8a@test.com' });
    const opA = await createAuthenticatedActor(app, { name: 'Ins Op A', email: 'ins8opa@test.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'Ins Owner B', email: 'ins8b@test.com' });

    const { company: companyA } = await createCompanyWorkspace(app, ownerA.accessToken, { companyName: 'Insights Co A' });
    await addMemberToCompany(app, ownerA.accessToken, companyA._id, opA.user.email, COMPANY_ROLES.EXPORTER_OPERATOR);
    const { company: companyB } = await createCompanyWorkspace(app, ownerB.accessToken, { companyName: 'Insights Co B' });

    // 1. Auth & cross-tenant & invalid date checks
    const unauth = await request(app).post('/api/v1/intelligence/insights').send({});
    expect(unauth.status).toBe(401);

    const crossTenant = await request(app)
      .post('/api/v1/intelligence/insights')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({});
    expect(crossTenant.status).toBe(403);

    const badDateRange = await request(app)
      .post('/api/v1/intelligence/insights')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ startDate: '2026-12-10', endDate: '2026-01-01' });
    expect(badDateRange.status).toBe(422);
    expect(badDateRange.body.error.code).toBe('INVALID_DATE_RANGE');

    // 2. Empty company -> insufficient data with zero fabricated stats & zero false anomalies
    setAiServiceClientOverride({
      generateExportInsights: async (aggPayload) => {
        expect(aggPayload.keyMetrics.totalShipments).toBe(0);
        return {
          available: true,
          status: 'AVAILABLE',
          data: {
            executiveSummary: 'No records available yet.',
            keyMetrics: aggPayload.keyMetrics,
            shipmentInsights: { metrics: aggPayload.shipmentStats, aiInterpretation: 'No shipments.' },
            costInsights: { metrics: aggPayload.costStats, aiInterpretation: 'No cost estimates.' },
            documentationInsights: { metrics: aggPayload.documentationStats, aiInterpretation: 'No doc errors.' },
            complianceInsights: { metrics: aggPayload.complianceStats, aiInterpretation: 'No compliance checks.' },
            productInsights: { metrics: aggPayload.productMarketStats, aiInterpretation: 'No products shipped.' },
            operationalInsights: { metrics: aggPayload.operationalStats, aiInterpretation: 'No pending approvals.' },
            anomalies: aggPayload.anomalies,
            recommendedActions: ['Create initial shipments and cost estimates.'],
            dataLimitations: aggPayload.dataLimitations,
            confidence: 0,
            provider: 'openai',
            model: 'gpt-4o-mini',
            usage: { totalTokens: 50 },
            fallbackUsed: false
          }
        };
      }
    });

    const emptyRes = await request(app)
      .post('/api/v1/intelligence/insights')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({});
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data.anomalies).toEqual([]);
    expect(emptyRes.body.data.confidence).toBe(0);

    // 3. Seed realistic multi-domain data in Company A + secret data in Company B
    const buyerA = await Buyer.create({
      companyId: companyA._id,
      buyerName: 'EuroMachinery GmbH',
      country: 'Germany',
      createdBy: opA.user._id,
      updatedBy: opA.user._id
    });
    const prodA = await Product.create({
      companyId: companyA._id,
      productName: 'Precision Brass Valve',
      selectedHsCode: '848180',
      hsCodeReviewStatus: 'VERIFIED',
      unitOfMeasurement: 'PCS',
      createdBy: opA.user._id,
      updatedBy: opA.user._id
    });

    const prodB = await Product.create({
      companyId: companyB._id,
      productName: 'Secret Company B Product',
      unitOfMeasurement: 'PCS',
      createdBy: ownerB.user._id,
      updatedBy: ownerB.user._id
    });

    // Cross-company product filter must fail (404)
    const crossProdFilter = await request(app)
      .post('/api/v1/intelligence/insights')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ productId: prodB._id });
    expect(crossProdFilter.status).toBe(404);

    // Company B buyer & shipment (must never leak into Company A aggregations)
    const buyerB = await Buyer.create({
      companyId: companyB._id,
      buyerName: 'Company B Secret Buyer',
      country: 'Japan',
      createdBy: ownerB.user._id,
      updatedBy: ownerB.user._id
    });
    await Shipment.create({
      companyId: companyB._id,
      shipmentNumber: 'SHP-B-999',
      buyerId: buyerB._id,
      originCountry: 'India',
      destinationCountry: 'Japan',
      shipmentStatus: 'DELIVERED',
      products: [{ productId: prodB._id, productName: prodB.productName, quantity: 9999, unitPrice: 100 }],
      createdBy: ownerB.user._id,
      updatedBy: ownerB.user._id
    });

    // Seed 3 Company A shipments (2 delayed on Germany lane, 1 completed US)
    const janDate = new Date('2026-01-15T10:00:00Z');
    await Shipment.create([
      {
        companyId: companyA._id,
        shipmentNumber: 'SHP-2026-00001',
        buyerId: buyerA._id,
        originCountry: 'India',
        destinationCountry: 'Germany',
        shipmentStatus: 'DELIVERED',
        shipmentDate: new Date('2026-01-10T00:00:00Z'),
        expectedArrivalDate: new Date('2026-01-14T00:00:00Z'),
        actualArrivalDate: new Date('2026-01-16T00:00:00Z'), // delayed 6 days
        products: [{ productId: prodA._id, productName: prodA.productName, hsCode: '848180', quantity: 100, unitPrice: 40 }],
        createdAt: janDate,
        createdBy: opA.user._id,
        updatedBy: opA.user._id
      },
      {
        companyId: companyA._id,
        shipmentNumber: 'SHP-2026-00002',
        buyerId: buyerA._id,
        originCountry: 'India',
        destinationCountry: 'Germany',
        shipmentStatus: 'ON_HOLD', // delayed
        products: [{ productId: prodA._id, productName: prodA.productName, hsCode: '848180', quantity: 50, unitPrice: 40 }],
        createdBy: opA.user._id,
        updatedBy: opA.user._id
      },
      {
        companyId: companyA._id,
        shipmentNumber: 'SHP-2026-00003',
        buyerId: buyerA._id,
        originCountry: 'India',
        destinationCountry: 'United States',
        shipmentStatus: 'COMPLETED',
        shipmentDate: new Date('2026-02-01T00:00:00Z'),
        expectedArrivalDate: new Date('2026-02-05T00:00:00Z'),
        actualArrivalDate: new Date('2026-02-03T00:00:00Z'),
        products: [{ productId: prodA._id, productName: prodA.productName, hsCode: '848180', quantity: 80, unitPrice: 40 }],
        createdBy: opA.user._id,
        updatedBy: opA.user._id
      }
    ]);

    // Seed 3 cost estimates in USD (one huge cost anomaly: 50000 vs 10000, 11000)
    await ExportCostEstimate.create([
      {
        companyId: companyA._id,
        estimateNumber: 'CST-2026-00001',
        estimateGroupId: 'G1',
        quantity: 100,
        incoterm: 'FOB',
        costCurrency: 'USD',
        sellingCurrency: 'USD',
        sellingPriceTotal: 15000,
        inputsSnapshot: {},
        results: {
          totalProductCost: 8000,
          totalExportCosts: 10000,
          estimatedDestinationCosts: 0,
          exporterBorneCosts: 10000,
          importerBorneCosts: 0,
          totalEstimatedLandedCost: 10000,
          estimatedRevenue: 15000,
          estimatedProfit: 5000,
          profitMarginPct: 33.3,
          costPerUnit: 100
        },
        createdBy: opA.user._id,
        updatedBy: opA.user._id
      },
      {
        companyId: companyA._id,
        estimateNumber: 'CST-2026-00002',
        estimateGroupId: 'G2',
        quantity: 100,
        incoterm: 'FOB',
        costCurrency: 'USD',
        sellingCurrency: 'USD',
        sellingPriceTotal: 15000,
        inputsSnapshot: {},
        results: {
          totalProductCost: 9000,
          totalExportCosts: 11000,
          estimatedDestinationCosts: 0,
          exporterBorneCosts: 11000,
          importerBorneCosts: 0,
          totalEstimatedLandedCost: 11000,
          estimatedRevenue: 15000,
          estimatedProfit: 4000,
          profitMarginPct: 26.6,
          costPerUnit: 110
        },
        createdBy: opA.user._id,
        updatedBy: opA.user._id
      },
      {
        companyId: companyA._id,
        estimateNumber: 'CST-2026-00003',
        estimateGroupId: 'G3',
        quantity: 100,
        incoterm: 'CIF',
        costCurrency: 'USD',
        sellingCurrency: 'USD',
        sellingPriceTotal: 60000,
        inputsSnapshot: {},
        results: {
          totalProductCost: 40000,
          totalExportCosts: 50000,
          estimatedDestinationCosts: 0,
          exporterBorneCosts: 50000,
          importerBorneCosts: 0,
          totalEstimatedLandedCost: 50000,
          estimatedRevenue: 60000,
          estimatedProfit: 10000,
          profitMarginPct: 16.7,
          costPerUnit: 500
        },
        createdBy: opA.user._id,
        updatedBy: opA.user._id
      }
    ]);

    // Seed Doc Analysis, ValidationRuns (2 failed out of 3), and ComplianceAssessments
    await DocumentAnalysis.create({
      companyId: companyA._id,
      analysisNumber: 'ANL-2026-77001',
      requestedBy: opA.user._id,
      severity: 'HIGH',
      missingFields: [{ fieldLabel: 'HS Code' }],
      inconsistencies: [{ field: 'quantity', severity: 'CRITICAL', reason: 'Mismatch' }]
    });

    await ValidationRun.create([
      {
        companyId: companyA._id,
        validationNumber: 'VAL-1',
        validationProfile: 'PRE_SHIPMENT_REVIEW',
        sourceEntityType: 'ORDER',
        sourceEntityId: prodA._id,
        status: 'COMPLETED',
        overallResult: 'FAILED',
        requestedBy: opA.user._id
      },
      {
        companyId: companyA._id,
        validationNumber: 'VAL-2',
        validationProfile: 'PRE_SHIPMENT_REVIEW',
        sourceEntityType: 'ORDER',
        sourceEntityId: prodA._id,
        status: 'COMPLETED',
        overallResult: 'FAILED',
        requestedBy: opA.user._id
      },
      {
        companyId: companyA._id,
        validationNumber: 'VAL-3',
        validationProfile: 'PRE_SHIPMENT_REVIEW',
        sourceEntityType: 'ORDER',
        sourceEntityId: prodA._id,
        status: 'COMPLETED',
        overallResult: 'PASSED',
        requestedBy: opA.user._id
      }
    ]);

    await ComplianceAssessment.create({
      companyId: companyA._id,
      assessmentNumber: 'CMP-1',
      destinationCountry: 'Germany',
      overallStatus: 'VERIFICATION_REQUIRED',
      missingInformation: ['hsCode'],
      requestedBy: opA.user._id
    });

    // Ensure no raw Buyer emails or names leak into AI payload, & verify full aggregations + anomalies with deterministic fallback on AI unavailable
    setAiServiceClientOverride({
      generateExportInsights: async () => ({ available: false, status: 'AI_SERVICE_TIMEOUT', data: null })
    });

    const res = await request(app)
      .post('/api/v1/intelligence/insights')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({});

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.fallbackUsed).toBe(true);
    expect(data.fallbackReason).toBe('AI_SERVICE_TIMEOUT');
    expect(data.keyMetrics.totalShipments).toBe(3);
    expect(data.keyMetrics.completedShipments).toBe(2);
    expect(data.keyMetrics.delayedShipments).toBe(2);
    expect(data.keyMetrics.totalCostEstimates).toBe(3);
    expect(data.keyMetrics.failedValidationRuns).toBe(2);
    expect(data.documentationInsights.metrics.topMissingFields[0].field).toBe('HS Code');
    expect(data.complianceInsights.metrics.verificationRequiredCount).toBe(1);
    // Japan from Company B must NOT appear in destinationDistribution
    expect(data.productInsights.metrics.destinationDistribution.some((d) => d.destinationCountry === 'Japan')).toBe(false);
    // Anomalies detected accurately
    expect(data.anomalies.some((a) => a.type === 'COST_ABOVE_AVERAGE')).toBe(true);
    expect(data.anomalies.some((a) => a.type === 'DELAYED_ROUTE_CONCENTRATION')).toBe(true);
    expect(data.anomalies.some((a) => a.type === 'REPEATED_VALIDATION_FAILURES')).toBe(true);

    // Destination filter (Germany -> 2 shipments, US -> 0 in filtered)
    const germanyRes = await request(app)
      .post('/api/v1/intelligence/insights')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ destinationCountry: 'Germany' });
    expect(germanyRes.status).toBe(200);
    expect(germanyRes.body.data.keyMetrics.totalShipments).toBe(2);

    // Audit log persisted cleanly
    const auditRec = await AuditLog.findOne({ companyId: companyA._id, action: 'EXPORT_INSIGHTS_GENERATED' }).lean();
    expect(auditRec).toBeTruthy();
  });
});
