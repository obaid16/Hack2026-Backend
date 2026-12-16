import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COMPANY_ROLES } from '../../src/constants/roles.js';
import {
  addMemberToCompany,
  createAuthenticatedActor,
  createCompanyWorkspace
} from '../helpers/testAuth.js';
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from '../setup.js';

let app;

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  app = createApp();
});

beforeEach(async () => {
  await clearTestDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe('Module 3 – Products Management API', () => {
  it('creates, searches, filters, updates, soft-deletes products and separates HS suggestions from verified codes', async () => {
    const owner = await createAuthenticatedActor(app, {
      name: 'Product Owner',
      email: 'prod-owner@test.com'
    });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    // Rejects VERIFIED without selectedHsCode
    const badHsRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        productName: 'Refined Castor Oil',
        unitOfMeasurement: 'KG',
        hsCodeReviewStatus: 'VERIFIED'
      });
    expect(badHsRes.status).toBe(422);

    // Create with HS code candidate (stays PENDING_REVIEW, never auto-verified)
    const createRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        productName: 'Refined Castor Oil',
        SKU: 'rco-001',
        description: 'Industrial grade castor oil',
        category: 'Chemicals',
        countryOfOrigin: 'India',
        unitOfMeasurement: 'DRUM',
        productSpecifications: { purity: '99.5%', grade: 'Industrial' },
        packagingDetails: { packagingType: 'HDPE Drum', unitsPerPackage: 1, packageMaterial: 'HDPE' },
        weight: { netWeight: 200, grossWeight: 210, unit: 'KG' },
        hsCodeCandidates: [
          { code: '15153090', description: 'Castor oil and fractions', confidence: 0.91, source: 'ai' }
        ]
      });

    expect(createRes.status).toBe(201);
    const product = createRes.body.data.product;
    expect(product.SKU).toBe('RCO-001');
    expect(product.hsCodeReviewStatus).toBe('PENDING_REVIEW');
    expect(product.selectedHsCode).toBeNull();

    // Duplicate SKU within same company blocked
    const dupSkuRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        productName: 'Duplicate SKU Product',
        SKU: 'RCO-001',
        unitOfMeasurement: 'KG'
      });
    expect(dupSkuRes.status).toBe(409);

    // Search & filter
    const searchRes = await request(app)
      .get('/api/v1/products?search=RCO-001&category=Chemicals&countryOfOrigin=India')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.products).toHaveLength(1);

    // Explicit human HS review
    const updateRes = await request(app)
      .patch(`/api/v1/products/${product._id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        selectedHsCode: '15153090',
        hsCodeReviewStatus: 'VERIFIED'
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.product.hsCodeReviewStatus).toBe('VERIFIED');
    expect(updateRes.body.data.product.selectedHsCode).toBe('15153090');

    // Soft delete
    const delRes = await request(app)
      .delete(`/api/v1/products/${product._id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(delRes.status).toBe(200);
  });

  it('prevents cross-company and unauthorized write access to products', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Owner P', email: 'ownerp@test.com' });
    const reviewer = await createAuthenticatedActor(app, { name: 'Rev P', email: 'revp@test.com' });
    const outsider = await createAuthenticatedActor(app, { name: 'Out P', email: 'outp@test.com' });

    const { company } = await createCompanyWorkspace(app, owner.accessToken);
    await addMemberToCompany(
      app,
      owner.accessToken,
      company._id,
      reviewer.user.email,
      COMPANY_ROLES.REVIEWER_APPROVER
    );

    const createRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ productName: 'Cotton Yarn 40s', unitOfMeasurement: 'KG' });
    const productId = createRes.body.data.product._id;

    // Reviewer can read, cannot write
    const revRead = await request(app)
      .get(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id);
    expect(revRead.status).toBe(200);

    const revWrite = await request(app)
      .patch(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id)
      .send({ description: 'Unauthorized edit' });
    expect(revWrite.status).toBe(403);

    // Outsider cannot access
    const outRead = await request(app)
      .get(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${outsider.accessToken}`)
      .set('x-company-id', company._id);
    expect(outRead.status).toBe(403);
  });
});
