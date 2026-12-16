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

describe('Module 1 – Buyers Management API', () => {
  it('creates, retrieves, searches, filters, updates, and soft-deletes buyers with audit logging', async () => {
    const owner = await createAuthenticatedActor(app, {
      name: 'Owner',
      email: 'owner-buyer@test.com'
    });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const createRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerName: 'EuroChem Imports GmbH',
        companyName: 'EuroChem Group',
        email: 'procurement@eurochem.de',
        phone: '+49 40 123456',
        country: 'Germany',
        city: 'Hamburg',
        taxIdentificationNumber: 'DE99887766',
        contactPerson: { name: 'Lukas Weber', email: 'lukas@eurochem.de' }
      });

    expect(createRes.status).toBe(201);
    const buyerId = createRes.body.data.buyer._id;
    expect(createRes.body.data.buyer.companyId).toBe(company._id);

    // Prevent duplicate identity within same company (even via tax ID without email)
    const dupRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerName: 'EuroChem Duplicate',
        country: 'Germany',
        taxIdentificationNumber: 'DE99887766'
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_BUYER');

    // Get by ID
    const getRes = await request(app)
      .get(`/api/v1/buyers/${buyerId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.buyer.buyerName).toBe('EuroChem Imports GmbH');

    // Search & filter
    const listRes = await request(app)
      .get('/api/v1/buyers?search=EuroChem&country=Germany&page=1&limit=10')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.buyers).toHaveLength(1);
    expect(listRes.body.meta.total).toBe(1);

    // Update
    const updateRes = await request(app)
      .patch(`/api/v1/buyers/${buyerId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ city: 'Bremen' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.buyer.city).toBe('Bremen');

    // Activities
    const actRes = await request(app)
      .get(`/api/v1/buyers/${buyerId}/activities`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.auditLogs.length).toBeGreaterThanOrEqual(2);

    // Soft delete
    const delRes = await request(app)
      .delete(`/api/v1/buyers/${buyerId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(delRes.status).toBe(200);

    const afterDel = await request(app)
      .get(`/api/v1/buyers/${buyerId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(afterDel.status).toBe(404);
  });

  it('prevents cross-company buyer access and enforces delete RBAC', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'Owner A', email: 'a@comp.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'Owner B', email: 'b@comp.com' });
    const operatorA = await createAuthenticatedActor(app, { name: 'OpA', email: 'op@comp.com' });

    const { company: compA } = await createCompanyWorkspace(app, ownerA.accessToken, {
      companyName: 'Company A'
    });
    const { company: compB } = await createCompanyWorkspace(app, ownerB.accessToken, {
      companyName: 'Company B'
    });
    await addMemberToCompany(
      app,
      ownerA.accessToken,
      compA._id,
      operatorA.user.email,
      COMPANY_ROLES.EXPORTER_OPERATOR
    );

    const createRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({ buyerName: 'Nordic Trade AB', country: 'Sweden' });
    const buyerId = createRes.body.data.buyer._id;

    // Cross-company header access blocked
    const crossHeader = await request(app)
      .get(`/api/v1/buyers/${buyerId}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', compA._id);
    expect(crossHeader.status).toBe(403);

    // Company B user querying with Company B header cannot see Company A's buyer
    const crossScoped = await request(app)
      .get(`/api/v1/buyers/${buyerId}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', compB._id);
    expect(crossScoped.status).toBe(404);

    // Operator cannot delete buyer (only Owner/Admin)
    const opDelete = await request(app)
      .delete(`/api/v1/buyers/${buyerId}`)
      .set('Authorization', `Bearer ${operatorA.accessToken}`)
      .set('x-company-id', compA._id);
    expect(opDelete.status).toBe(403);
  });
});
