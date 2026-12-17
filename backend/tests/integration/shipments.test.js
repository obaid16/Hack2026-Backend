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

describe('Module 7 – Shipment & Milestones Management API', () => {
  it('links confirmed order, rejects draft order, manages milestones and statuses, and tracks activity history', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Owner S', email: 'owners@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Singapore Imports Pte', country: 'Singapore' });
    const buyerId = buyerRes.body.data.buyer._id;

    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerId,
        currency: 'USD',
        incoterm: 'FOB',
        lineItems: [{ productName: 'CNC Machined Parts', quantity: 100, unitPrice: 45 }]
      });
    const orderId = orderRes.body.data.order._id;

    // Cannot create shipment from unconfirmed DRAFT order
    const draftShipRes = await request(app)
      .post('/api/v1/shipments')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ orderId, originPort: 'Nhava Sheva', destinationPort: 'Singapore' });
    expect(draftShipRes.status).toBe(422);
    expect(draftShipRes.body.error.code).toBe('ORDER_NOT_ELIGIBLE_FOR_SHIPMENT');

    // Confirm order first
    await request(app)
      .post(`/api/v1/orders/${orderId}/confirm`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});

    // Create shipment from confirmed order
    const shipRes = await request(app)
      .post('/api/v1/shipments')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        orderId,
        originPort: 'Nhava Sheva',
        destinationPort: 'Port of Singapore',
        transportMode: 'SEA',
        packageDetails: { totalPackages: 10, packageType: 'Wooden Crates', totalGrossWeight: 1200 }
      });

    expect(shipRes.status).toBe(201);
    const shipment = shipRes.body.data.shipment;
    expect(shipment.shipmentNumber).toMatch(/^SHP-\d{4}-\d{5}$/);
    expect(shipment.destinationCountry).toBe('Singapore');
    expect(shipment.products).toHaveLength(1);

    // Add milestone
    const msRes = await request(app)
      .post(`/api/v1/shipments/${shipment._id}/milestones`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        milestoneType: 'CARGO_PACKED',
        description: 'All 10 crates packed and labeled',
        status: 'IN_PROGRESS'
      });
    expect(msRes.status).toBe(201);
    const milestoneId = msRes.body.data.milestone._id;

    // Update milestone to COMPLETED
    const msUpdate = await request(app)
      .patch(`/api/v1/shipments/${shipment._id}/milestones/${milestoneId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ status: 'COMPLETED' });
    expect(msUpdate.status).toBe(200);
    expect(msUpdate.body.data.milestone.actualDate).toBeTruthy();

    // Update shipment status (valid transition DRAFT -> DOCUMENTATION_PENDING)
    const statusRes = await request(app)
      .patch(`/api/v1/shipments/${shipment._id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ shipmentStatus: 'DOCUMENTATION_PENDING' });
    expect(statusRes.status).toBe(200);

    // Invalid jump DRAFT/DOCUMENTATION_PENDING -> DELIVERED rejected
    const badStatusRes = await request(app)
      .patch(`/api/v1/shipments/${shipment._id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ shipmentStatus: 'DELIVERED' });
    expect(badStatusRes.status).toBe(422);

    // Shipment activities & buyer activities & order shipments linkage
    const actRes = await request(app)
      .get(`/api/v1/shipments/${shipment._id}/activities`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.milestones).toHaveLength(1);
    expect(actRes.body.data.auditLogs.length).toBeGreaterThanOrEqual(3);

    const orderShipmentsRes = await request(app)
      .get(`/api/v1/orders/${orderId}/shipments`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(orderShipmentsRes.status).toBe(200);
    expect(orderShipmentsRes.body.data.shipments).toHaveLength(1);

    const buyerActRes = await request(app)
      .get(`/api/v1/buyers/${buyerId}/activities`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(buyerActRes.status).toBe(200);
    expect(buyerActRes.body.data.orders).toHaveLength(1);
    expect(buyerActRes.body.data.shipments).toHaveLength(1);
  });

  it('prevents cross-company order/buyer references and generates unique shipment numbers under concurrency', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'Owner SA', email: 'osa@test.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'Owner SB', email: 'osb@test.com' });
    const { company: compA } = await createCompanyWorkspace(app, ownerA.accessToken);
    const { company: compB } = await createCompanyWorkspace(app, ownerB.accessToken);

    const buyerA = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({ buyerName: 'Buyer A', country: 'UAE' });

    const buyerB = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', compB._id)
      .send({ buyerName: 'Buyer B', country: 'UAE' });

    // Company B cannot create shipment referencing Company A's buyer
    const crossBuyerShip = await request(app)
      .post('/api/v1/shipments')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', compB._id)
      .send({
        buyerId: buyerA.body.data.buyer._id,
        originCountry: 'India',
        destinationCountry: 'UAE',
        products: [{ productName: 'Test Item', quantity: 5 }]
      });
    expect(crossBuyerShip.status).toBe(422);
    expect(crossBuyerShip.body.error.code).toBe('INVALID_BUYER_REFERENCE');

    // Concurrent shipment creation generates distinct sequential numbers
    const concurrentResults = await Promise.all([
      request(app)
        .post('/api/v1/shipments')
        .set('Authorization', `Bearer ${ownerB.accessToken}`)
        .set('x-company-id', compB._id)
        .send({
          buyerId: buyerB.body.data.buyer._id,
          originCountry: 'India',
          destinationCountry: 'UAE',
          products: [{ productName: 'Item 1', quantity: 5 }]
        }),
      request(app)
        .post('/api/v1/shipments')
        .set('Authorization', `Bearer ${ownerB.accessToken}`)
        .set('x-company-id', compB._id)
        .send({
          buyerId: buyerB.body.data.buyer._id,
          originCountry: 'India',
          destinationCountry: 'UAE',
          products: [{ productName: 'Item 2', quantity: 10 }]
        })
    ]);

    expect(concurrentResults[0].status).toBe(201);
    expect(concurrentResults[1].status).toBe(201);
    const n1 = concurrentResults[0].body.data.shipment.shipmentNumber;
    const n2 = concurrentResults[1].body.data.shipment.shipmentNumber;
    expect(n1).not.toBe(n2);
  });
});
