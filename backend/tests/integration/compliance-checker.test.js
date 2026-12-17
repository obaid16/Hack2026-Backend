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
let DocumentAnalysis;
let CountryProfile;
let setAiServiceClientOverride;
let resetAiServiceClientOverride;
let resetSeedFlag;

async function uploadDoc(token, companyId, { fileName, category, title, entityType = 'COMPANY', entityId }) {
  const bytes = Buffer.from(`%PDF-1.4\n% ${title}\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n`);
  const intent = await request(app)
    .post('/api/v1/documents/upload-intent')
    .set('Authorization', `Bearer ${token}`)
    .set('x-company-id', companyId)
    .send({
      originalFileName: fileName,
      mimeType: 'application/pdf',
      fileSize: bytes.length,
      category,
      documentTitle: title,
      entityType,
      entityId: entityId || companyId,
      allowDuplicate: true
    });
  expect(intent.status).toBe(201);
  const doc = intent.body.data.document;
  await request(app).put(intent.body.data.upload.uploadPath).set('Content-Type', 'application/pdf').send(bytes);
  const complete = await request(app)
    .post(`/api/v1/documents/${doc._id}/complete-upload`)
    .set('Authorization', `Bearer ${token}`)
    .set('x-company-id', companyId)
    .send({ allowDuplicate: true });
  expect(complete.status).toBe(200);
  return complete.body.data.document;
}

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ AuditLog } = await import('../../src/models/AuditLog.js'));
  ({ DocumentAnalysis } = await import('../../src/models/DocumentAnalysis.js'));
  ({ CountryProfile } = await import('../../src/models/CountryProfile.js'));
  ({ resetSeedFlag } = await import('../../src/integrations/intelligence/sourceRegistry.js'));
  ({ setAiServiceClientOverride, resetAiServiceClientOverride } = await import(
    '../../src/integrations/ai/aiService.client.js'
  ));
  app = createApp();
});

beforeEach(async () => {
  resetAiServiceClientOverride();
  resetSeedFlag();
  await clearTestDatabase();
});

afterEach(() => {
  resetAiServiceClientOverride();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe('Phase 7 – Intelligent Export Compliance Checker API, Sources, Fallback & Isolation', () => {
  it('runs full transaction compliance check reusing Phase 5 analyses, enforces cross-company isolation, handles unverified/unsupported destinations, and falls back deterministically', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'Cmp Owner A', email: 'cmp7a@test.com' });
    const opA = await createAuthenticatedActor(app, { name: 'Cmp Op A', email: 'cmp7opa@test.com' });
    const viewerA = await createAuthenticatedActor(app, { name: 'Cmp View A', email: 'cmp7va@test.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'Cmp Owner B', email: 'cmp7b@test.com' });

    const { company: companyA } = await createCompanyWorkspace(app, ownerA.accessToken, { companyName: 'Cmp Co A' });
    await addMemberToCompany(app, ownerA.accessToken, companyA._id, opA.user.email, COMPANY_ROLES.EXPORTER_OPERATOR);
    await addMemberToCompany(app, ownerA.accessToken, companyA._id, viewerA.user.email, COMPANY_ROLES.REVIEWER_APPROVER);
    const { company: companyB } = await createCompanyWorkspace(app, ownerB.accessToken, { companyName: 'Cmp Co B' });

    // Buyer, Product, Order, Shipment in Company A
    const buyerARes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ buyerName: 'EuroMachinery GmbH', country: 'Germany' });
    const buyerA = buyerARes.body.data.buyer;

    const prodARes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        productName: 'Industrial Brass Valve',
        selectedHsCode: '848180',
        hsCodeReviewStatus: 'VERIFIED',
        countryOfOrigin: 'India',
        unitOfMeasurement: 'PCS'
      });
    const prodA = prodARes.body.data.product;

    const shipARes = await request(app)
      .post('/api/v1/shipments')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        buyerId: buyerA._id,
        originCountry: 'India',
        destinationCountry: 'Germany',
        transportMode: 'AIR',
        incoterm: 'FOB',
        currency: 'USD',
        packageDetails: { totalPackages: 4, totalNetWeight: 150, totalGrossWeight: 120 },
        products: [{ productId: prodA._id, productName: prodA.productName, hsCode: '848180', quantity: 100, unitPrice: 50 }]
      });
    expect(shipARes.status).toBe(201);
    const shipA = shipARes.body.data.shipment;

    const ciDoc = await uploadDoc(opA.accessToken, companyA._id, {
      fileName: 'ci.pdf',
      category: 'COMMERCIAL_INVOICE',
      title: 'Commercial Invoice #1',
      entityType: 'SHIPMENT',
      entityId: shipA._id
    });

    // Seed a Phase 5 DocumentAnalysis on ciDoc
    await DocumentAnalysis.create({
      companyId: companyA._id,
      analysisNumber: 'ANL-2026-88001',
      requestedBy: opA.user._id,
      documentIds: [ciDoc._id],
      severity: 'CRITICAL',
      inconsistencies: [
        {
          affectedDocument: 'Packing List',
          field: 'quantity',
          observedValue: 80,
          expectedOrComparisonValue: 100,
          severity: 'CRITICAL',
          reason: 'Commercial Invoice and Packing List quantity mismatch (100 vs 80)',
          recommendedAction: 'Correct quantity across invoice and packing list'
        }
      ],
      missingFields: []
    });

    // Seed Company B assets to verify tenant isolation
    const buyerBRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id)
      .send({ buyerName: 'B Buyer', country: 'United States' });
    const shipBRes = await request(app)
      .post('/api/v1/shipments')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id)
      .send({
        buyerId: buyerBRes.body.data.buyer._id,
        originCountry: 'India',
        destinationCountry: 'United States',
        products: [{ productName: 'B Product', quantity: 10, unitPrice: 20 }]
      });
    const shipB = shipBRes.body.data.shipment;
    const docB = await uploadDoc(ownerB.accessToken, companyB._id, {
      fileName: 'b.pdf',
      category: 'PACKING_LIST',
      title: 'Company B PL'
    });

    // 1. Unauthorized & cross-tenant access checks
    const unauth = await request(app)
      .post('/api/v1/intelligence/compliance/check')
      .send({ destinationCountry: 'Germany' });
    expect(unauth.status).toBe(401);

    const crossTenantForbidden = await request(app)
      .post('/api/v1/intelligence/compliance/check')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ destinationCountry: 'Germany' });
    expect(crossTenantForbidden.status).toBe(403);

    // 2. Invalid ObjectId & cross-company isolation
    const badShipId = await request(app)
      .post('/api/v1/intelligence/compliance/check')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ shipmentId: 'not-an-id' });
    expect(badShipId.status).toBe(422);

    const crossShip = await request(app)
      .post('/api/v1/intelligence/compliance/check')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ shipmentId: shipB._id });
    expect(crossShip.status).toBe(404);

    const crossDoc = await request(app)
      .post('/api/v1/intelligence/compliance/check')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ documentIds: [docB._id] });
    expect(crossDoc.status).toBe(404);

    // 3. Complete compliance check reusing Phase 5 analysis, CountryProfile, Shipment, & mocked AI response
    setAiServiceClientOverride({
      checkCompliance: async (aiPayload) => {
        expect(aiPayload.documentAnalyses.length).toBe(1);
        expect(aiPayload.regulatoryRequirements.length).toBeGreaterThanOrEqual(1);
        return {
          available: true,
          status: 'AVAILABLE',
          data: {
            overallStatus: 'ACTION_REQUIRED',
            executiveSummary: 'Detected missing Packing List, Phase 5 quantity mismatch, and net>gross weight.',
            complianceScore: 35,
            complianceScoreMethodology: 'Deterministic severity rubric over verified Germany requirements.',
            verifiedFindings: [
              {
                category: 'DOCUMENT_COMPLIANCE',
                severity: 'CRITICAL',
                description: 'Commercial Invoice and Packing List quantity mismatch (100 vs 80)',
                evidence: 'ANL-2026-88001',
                affectedTarget: 'Packing List',
                recommendedAction: 'Reconcile quantity',
                verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
              }
            ],
            documentFindings: [
              {
                category: 'DOCUMENT_COMPLIANCE',
                severity: 'CRITICAL',
                description: 'Commercial Invoice and Packing List quantity mismatch (100 vs 80)',
                evidence: 'ANL-2026-88001',
                affectedTarget: 'Packing List',
                recommendedAction: 'Reconcile quantity',
                verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
              }
            ],
            productFindings: [
              {
                category: 'PRODUCT_COMPLIANCE',
                severity: 'MEDIUM',
                description: 'EU dual-use export control screening if applicable',
                evidence: 'CountryProfile Germany',
                affectedTarget: prodA.productName,
                recommendedAction: 'Verify EU dual-use list',
                verificationStatus: 'VERIFIED_REGULATORY_REQUIREMENT'
              }
            ],
            destinationFindings: [
              {
                category: 'DESTINATION_COMPLIANCE',
                severity: 'HIGH',
                description: 'EU CE / Machinery Directives Check',
                evidence: 'HS 848180 triggered Chapter 84',
                source: {
                  sourceName: 'European Commission CE Marking Portal',
                  sourceUrl: 'https://single-market-economy.ec.europa.eu/single-market/ce-marking_en'
                },
                affectedTarget: 'Germany',
                recommendedAction: 'Confirm CE / PED compliance',
                verificationStatus: 'VERIFIED_REGULATORY_REQUIREMENT'
              }
            ],
            shipmentFindings: [
              {
                category: 'SHIPMENT_COMPLIANCE',
                severity: 'CRITICAL',
                description: 'Net weight exceeds gross weight (150 vs 120)',
                evidence: 'totalNetWeight=150',
                affectedTarget: shipA.shipmentNumber,
                recommendedAction: 'Fix weights',
                verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK'
              }
            ],
            riskIndicators: [],
            missingInformation: ['document:PACKING_LIST'],
            recommendedActions: ['Reconcile quantity', 'Fix weights'],
            verificationRequired: [],
            officialSources: [
              {
                sourceName: 'European Commission CE Marking Portal',
                sourceUrl: 'https://single-market-economy.ec.europa.eu/single-market/ce-marking_en',
                verified: true
              }
            ],
            sourceLastVerifiedAt: '2025-01-01T00:00:00Z',
            provider: 'openai',
            model: 'gpt-4o-mini',
            usage: { totalTokens: 240 },
            fallbackUsed: false
          }
        };
      }
    });

    const fullRes = await request(app)
      .post('/api/v1/intelligence/compliance/check')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        productId: prodA._id,
        shipmentId: shipA._id,
        documentIds: [ciDoc._id]
      });

    expect(fullRes.status).toBe(201);
    const report = fullRes.body.data;
    expect(report.companyId).toBe(String(companyA._id));
    expect(report.overallStatus).toBe('ACTION_REQUIRED');
    expect(report.complianceScore).toBe(35);
    expect(report.documentFindings.length).toBeGreaterThanOrEqual(1);
    expect(report.shipmentFindings.length).toBeGreaterThanOrEqual(1);
    expect(report.officialSources.length).toBeGreaterThanOrEqual(1);

    // Safe audit metadata (no private document contents logged)
    const auditRec = await AuditLog.findOne({ companyId: companyA._id, resourceId: report.assessmentId }).lean();
    expect(auditRec).toBeTruthy();
    expect(auditRec.metadata.assessmentType).toBe('INTELLIGENT_COMPLIANCE_CHECK');

    // 4. Unsupported destination + AI unavailable fallback -> VERIFICATION_REQUIRED, null score, zero fake URLs
    setAiServiceClientOverride({
      checkCompliance: async () => ({ available: false, status: 'AI_SERVICE_TIMEOUT', data: null })
    });

    const unsupportedRes = await request(app)
      .post('/api/v1/intelligence/compliance/check')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        originCountry: 'India',
        destinationCountry: 'Wakanda',
        shipmentValue: 999999
      });
    expect(unsupportedRes.status).toBe(201);
    const u = unsupportedRes.body.data;
    expect(u.fallbackUsed).toBe(true);
    expect(u.fallbackReason).toBe('AI_SERVICE_TIMEOUT');
    expect(u.complianceScore).toBeNull();
    expect(u.officialSources).toEqual([]);
    expect(u.verificationRequired.some((v) => v.status === 'VERIFICATION_REQUIRED')).toBe(true);

    // 5. Stale/unverified CountryProfile -> triggers VERIFICATION_REQUIRED deterministically
    await CountryProfile.updateOne(
      { countryCode: 'DE' },
      { $set: { expiresAt: new Date(Date.now() - 3600 * 1000) } }
    );
    const staleRes = await request(app)
      .post('/api/v1/intelligence/compliance/check')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        productId: prodA._id,
        destinationCountry: 'Germany'
      });
    expect(staleRes.status).toBe(201);
    expect(staleRes.body.data.complianceScore).toBeNull();
    expect(staleRes.body.data.verificationRequired.some((v) => v.area === 'SOURCE_FRESHNESS')).toBe(true);
  });
});
