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
let setAiServiceClientOverride;
let resetAiServiceClientOverride;

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ AuditLog } = await import('../../src/models/AuditLog.js'));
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

describe('Phase 6 – Advanced HS Code Assistant API, Ad-Hoc, Multi-Candidate & RBAC', () => {
  it('supports ad-hoc & product classification, missing info/ambiguous detection, unsupported destination, fallback, cross-company isolation, and saving to Product', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'HS6 Owner A', email: 'hs6a@test.com' });
    const opA = await createAuthenticatedActor(app, { name: 'HS6 Op A', email: 'hs6opa@test.com' });
    const revA = await createAuthenticatedActor(app, { name: 'HS6 Rev A', email: 'hs6reva@test.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'HS6 Owner B', email: 'hs6b@test.com' });

    const { company: companyA } = await createCompanyWorkspace(app, ownerA.accessToken, { companyName: 'HS6 Co A' });
    await addMemberToCompany(app, ownerA.accessToken, companyA._id, opA.user.email, COMPANY_ROLES.EXPORTER_OPERATOR);
    await addMemberToCompany(app, ownerA.accessToken, companyA._id, revA.user.email, COMPANY_ROLES.REVIEWER_APPROVER);
    const { company: companyB } = await createCompanyWorkspace(app, ownerB.accessToken, { companyName: 'HS6 Co B' });

    const prodARes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        productName: 'Industrial Brass Pressure Reducing Valve',
        SKU: 'BPRV-01',
        description: 'Forged brass valve for hydraulic pressure pipe systems',
        material: 'Brass',
        intendedUse: 'Pressure reduction in industrial hydraulic pipes',
        countryOfOrigin: 'India',
        unitOfMeasurement: 'PCS'
      });
    expect(prodARes.status).toBe(201);
    const prodA = prodARes.body.data.product;

    const prodBRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id)
      .send({
        productName: 'Company B Secret Flange',
        SKU: 'SEC-99',
        unitOfMeasurement: 'PCS'
      });
    const prodB = prodBRes.body.data.product;

    // 1. Unauthenticated blocked (401)
    const unauth = await request(app)
      .post('/api/v1/intelligence/hs-code/suggest')
      .send({ productName: 'Brass Valve' });
    expect(unauth.status).toBe(401);

    // 2. Reviewer lacks intelligence:hs:recommend (403)
    const revForbidden = await request(app)
      .post('/api/v1/intelligence/hs-code/suggest')
      .set('Authorization', `Bearer ${revA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ productName: 'Brass Valve' });
    expect(revForbidden.status).toBe(403);

    // 3. Validation blocks empty payload (422)
    const invalidPayload = await request(app)
      .post('/api/v1/intelligence/hs-code/suggest')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({});
    expect(invalidPayload.status).toBe(422);

    // 4. Cross-company productId rejected (404)
    const crossCompany = await request(app)
      .post('/api/v1/intelligence/hs-code/suggest')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ productId: prodB._id });
    expect(crossCompany.status).toBe(404);

    // 5. Ad-hoc classification with mocked OpenAI returning multi-candidate comparison
    setAiServiceClientOverride({
      suggestHsCodes: async (payload) => {
        expect(payload.productId).toBeNull();
        expect(payload.referenceCandidates.length).toBeGreaterThanOrEqual(2);
        return {
          available: true,
          status: 'AVAILABLE',
          data: {
            productSummary: {
              productId: null,
              productName: payload.productName,
              classificationCharacteristics: ['Material: Cotton', 'Process: Knitted'],
              destinationCountry: payload.destinationCountry
            },
            suggestedCodes: [
              {
                hsCode: '610910',
                description: 'T-shirts, knitted, of cotton',
                nomenclatureVersion: 'HS 2022',
                nomenclatureLevel: 'WCO_HS_6_DIGIT',
                jurisdiction: 'WCO_INTERNATIONAL',
                confidence: 0.72,
                reasoning: 'Knitted T-shirt matching cotton reference 610910.',
                supportingCharacteristics: ['cotton', 'knitted'],
                distinctionFromAlternatives: 'Cotton fiber predominates.',
                sourceName: 'WCO HS 2022',
                sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
                verificationStatus: 'VERIFIED_REFERENCE_MATCH',
                isPreliminary: false
              },
              {
                hsCode: '610990',
                description: 'T-shirts, knitted, of other textile materials',
                nomenclatureVersion: 'HS 2022',
                nomenclatureLevel: 'WCO_HS_6_DIGIT',
                jurisdiction: 'WCO_INTERNATIONAL',
                confidence: 0.58,
                reasoning: 'Applies if man-made fiber is >= 50%.',
                supportingCharacteristics: ['knitted', 'blend'],
                distinctionFromAlternatives: 'Polyester/synthetic blend predominates.',
                sourceName: 'WCO HS 2022',
                sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
                verificationStatus: 'VERIFIED_REFERENCE_MATCH',
                isPreliminary: false
              }
            ],
            codeDescription: 'T-shirts, knitted, of cotton',
            classificationReasoning: {
              summary: 'Competing candidates 610910 vs 610990 based on fiber percentage.',
              candidateComparison: [
                { hsCode: '610910', confidence: 0.72 },
                { hsCode: '610990', confidence: 0.58 }
              ]
            },
            missingInformation: ['compositionRatio'],
            confidence: 0.72,
            uncertainty: {
              level: 'MEDIUM',
              reasons: ['Composition ratio missing.'],
              specialistVerificationRequired: true
            },
            countrySpecificNotes: {
              destinationCountry: 'Germany',
              destinationSupportedInRegistry: true,
              bindingRulingStatus: 'NOT_A_BINDING_RULING'
            },
            officialSources: [
              { title: 'WCO HS 2022', url: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx' }
            ],
            verificationStatus: 'PRELIMINARY_SUGGESTION',
            followUpQuestions: ['What is the exact cotton vs polyester percentage?'],
            provider: 'openai',
            model: 'gpt-4o-mini',
            usage: { totalTokens: 190 },
            fallbackUsed: false
          }
        };
      }
    });

    const adHocRes = await request(app)
      .post('/api/v1/intelligence/hs-code/suggest')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        productName: 'Knitted Cotton Shirt',
        description: 'Casual knitted cotton shirt',
        material: 'Cotton',
        intendedUse: 'Retail apparel',
        manufacturingProcess: 'Knitted',
        countryOfOrigin: 'India',
        destinationCountry: 'Germany'
      });

    expect(adHocRes.status).toBe(201);
    const adHocData = adHocRes.body.data;
    expect(adHocData.inputMode).toBe('AD_HOC');
    expect(adHocData.productId).toBeNull();
    expect(adHocData.suggestedCodes.length).toBe(2);
    expect(adHocData.missingInformation).toContain('compositionRatio');
    expect(adHocData.followUpQuestions.length).toBeGreaterThanOrEqual(1);
    expect(adHocData.countrySpecificNotes.bindingRulingStatus).toBe('NOT_A_BINDING_RULING');

    // Audit log must NOT store raw sensitive descriptions
    const auditRec = await AuditLog.findOne({ companyId: companyA._id, resourceId: adHocData.recommendationId }).lean();
    expect(auditRec).toBeTruthy();
    expect(auditRec.metadata.inputMode).toBe('AD_HOC');
    expect(auditRec.metadata.description).toBeUndefined();

    // 6. Save/Approve ad-hoc suggestion onto existing Product (cross-company targetProductId blocked -> 404; same-company allowed for reviewer)
    const crossTargetSave = await request(app)
      .post(`/api/v1/intelligence/hs-codes/recommendations/${adHocData.recommendationId}/review`)
      .set('Authorization', `Bearer ${revA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        decision: 'APPROVED',
        selectedHsCode: '610910',
        targetProductId: prodB._id
      });
    expect(crossTargetSave.status).toBe(404);

    // Create a clean cotton product in Company A and save ad-hoc classification to it
    const cottonProdRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ productName: 'Mens Crew T-Shirt', unitOfMeasurement: 'PCS' });
    const cottonProd = cottonProdRes.body.data.product;

    const saveToProdRes = await request(app)
      .post(`/api/v1/intelligence/hs-codes/recommendations/${adHocData.recommendationId}/review`)
      .set('Authorization', `Bearer ${revA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        decision: 'APPROVED',
        selectedHsCode: '610910',
        targetProductId: cottonProd._id
      });
    expect(saveToProdRes.status).toBe(200);
    expect(saveToProdRes.body.data.review.appliedToProduct).toBe(true);

    // 7. Existing Product ID classification with AI service offline -> deterministic fallback + unsupported country + competing candidates
    setAiServiceClientOverride({
      suggestHsCodes: async () => ({ available: false, status: 'AI_RATE_LIMITED', data: null })
    });

    const prodFallbackRes = await request(app)
      .post('/api/v1/intelligence/hs-code/suggest')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        productId: prodA._id,
        destinationCountry: 'Atlantis'
      });
    expect(prodFallbackRes.status).toBe(201);
    const pf = prodFallbackRes.body.data;
    expect(pf.inputMode).toBe('PRODUCT');
    expect(pf.productId).toBe(String(prodA._id));
    expect(pf.fallbackUsed).toBe(true);
    expect(pf.fallbackReason).toBe('AI_RATE_LIMITED');
    expect(pf.countrySpecificNotes.destinationSupportedInRegistry).toBe(false);
    expect(pf.suggestedCodes.some((c) => c.hsCode === '848110')).toBe(true);
    expect(pf.suggestedCodes.some((c) => c.hsCode === '848180')).toBe(true);

    // 8. No verified source available when AI offline returns honest empty list & NO_VERIFIED_SOURCE_AVAILABLE / INSUFFICIENT
    const noSourceRes = await request(app)
      .post('/api/v1/intelligence/hs-code/suggest')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        productName: 'Zirconium Qubit Modulator',
        description: 'Quantum cryogenic waveguide module',
        destinationCountry: 'Ruritania'
      });
    expect(noSourceRes.status).toBe(201);
    expect(noSourceRes.body.data.suggestedCodes).toEqual([]);
    expect(['NO_VERIFIED_SOURCE_AVAILABLE', 'INSUFFICIENT_PRODUCT_INFORMATION']).toContain(
      noSourceRes.body.data.verificationStatus
    );
  });
});
