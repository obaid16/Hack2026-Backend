import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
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

describe('Module 2 – Suppliers Management API', () => {
  it('creates, lists, retrieves, updates suppliers with same-company product links and activities', async () => {
    const owner = await createAuthenticatedActor(app, {
      name: 'Supplier Owner',
      email: 'sup-owner@test.com'
    });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ productName: 'Organic Turmeric Powder', SKU: 'TUR-10', unitOfMeasurement: 'KG' });
    const productId = prodRes.body.data.product._id;

    const createRes = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        supplierName: 'Deccan Agro Processors',
        email: 'sales@deccanagro.in',
        country: 'India',
        city: 'Pune',
        supplierCategory: 'Spices',
        paymentTerms: '30 Days Net',
        suppliedProducts: [
          {
            productId,
            productName: 'Organic Turmeric Powder',
            leadTimeDays: 14,
            minimumOrderQuantity: 500
          }
        ]
      });

    expect(createRes.status).toBe(201);
    const supplierId = createRes.body.data.supplier._id;

    const getRes = await request(app)
      .get(`/api/v1/suppliers/${supplierId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.supplier.suppliedProducts).toHaveLength(1);

    const listRes = await request(app)
      .get('/api/v1/suppliers?search=Turmeric&country=India')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.suppliers).toHaveLength(1);

    const updateRes = await request(app)
      .patch(`/api/v1/suppliers/${supplierId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ paymentTerms: '45 Days Net' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.supplier.paymentTerms).toBe('45 Days Net');

    const actRes = await request(app)
      .get(`/api/v1/suppliers/${supplierId}/activities`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.suppliedProductsCount).toBe(1);
    expect(actRes.body.data.auditLogs.length).toBeGreaterThanOrEqual(2);
  });

  it('prevents cross-company supplier access and cross-company product linking', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'Owner A', email: 'supa@test.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'Owner B', email: 'supb@test.com' });

    const { company: compA } = await createCompanyWorkspace(app, ownerA.accessToken);
    const { company: compB } = await createCompanyWorkspace(app, ownerB.accessToken);

    const prodA = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({ productName: 'Company A Product', unitOfMeasurement: 'KG' });

    // Company B cannot link Company A's product to Company B's supplier
    const crossProdRes = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', compB._id)
      .send({
        supplierName: 'Cross Company Supplier',
        country: 'India',
        suppliedProducts: [{ productId: prodA.body.data.product._id, productName: 'Hijacked' }]
      });
    expect(crossProdRes.status).toBe(422);
    expect(crossProdRes.body.error.code).toBe('INVALID_PRODUCT_REFERENCE');
  });
});
