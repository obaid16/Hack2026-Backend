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
let waitForLocalAutomationJobs;
let setEmailProviderOverride;
let resetEmailProviderOverride;
let setCommunicationProviderOverride;
let resetCommunicationProviderOverride;
let setLogisticsProviderOverride;
let resetLogisticsProviderOverride;
let setAiServiceClientOverride;
let resetAiServiceClientOverride;
let ShipmentMilestone;
let Notification;

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ waitForLocalAutomationJobs } = await import('../../src/jobs/automation.jobs.js'));
  ({ setEmailProviderOverride, resetEmailProviderOverride } = await import(
    '../../src/integrations/automation/emailOAuth.provider.js'
  ));
  ({ setCommunicationProviderOverride, resetCommunicationProviderOverride } = await import(
    '../../src/services/automation/communication.service.js'
  ));
  ({ setLogisticsProviderOverride, resetLogisticsProviderOverride } = await import(
    '../../src/integrations/automation/logistics.provider.js'
  ));
  ({ setAiServiceClientOverride, resetAiServiceClientOverride } = await import(
    '../../src/integrations/ai/aiService.client.js'
  ));
  ({ ShipmentMilestone } = await import('../../src/models/ShipmentMilestone.js'));
  ({ Notification } = await import('../../src/models/Notification.js'));
  app = createApp();
});

beforeEach(async () => {
  await waitForLocalAutomationJobs();
  resetEmailProviderOverride();
  resetCommunicationProviderOverride();
  resetLogisticsProviderOverride();
  resetAiServiceClientOverride();
  await clearTestDatabase();
});

afterEach(async () => {
  await waitForLocalAutomationJobs();
  resetEmailProviderOverride();
  resetCommunicationProviderOverride();
  resetLogisticsProviderOverride();
  resetAiServiceClientOverride();
});

afterAll(async () => {
  await waitForLocalAutomationJobs();
  await disconnectTestDatabase();
});

async function seedBuyerAndProduct(token, companyId) {
  const buyerRes = await request(app)
    .post('/api/v1/buyers')
    .set('Authorization', `Bearer ${token}`)
    .set('x-company-id', companyId)
    .send({
      buyerName: 'Euro Trade GmbH',
      email: 'procurement@eurotrade.de',
      country: 'Germany',
      address: 'Hafenstrasse 12, Hamburg'
    });
  expect(buyerRes.status).toBe(201);

  const productRes = await request(app)
    .post('/api/v1/products')
    .set('Authorization', `Bearer ${token}`)
    .set('x-company-id', companyId)
    .send({
      productName: 'Industrial Brass Valve',
      SKU: 'BV-8481',
      countryOfOrigin: 'India',
      unitOfMeasurement: 'PCS'
    });
  expect(productRes.status).toBe(201);

  return {
    buyer: buyerRes.body.data.buyer,
    product: productRes.body.data.product
  };
}

describe('Phase 8 – Email Integration, Buyer/Supplier Communication & Logistics Tracking', () => {
  it('supports OAuth state CSRF validation, encrypted token redaction, message deduplication, attachment validation, and enquiry draft creation', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Email Owner', email: 'p8email@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);
    const { buyer, product } = await seedBuyerAndProduct(owner.accessToken, company._id);

    setEmailProviderOverride({
      buildOAuthAuthorizeUrl: ({ state }) => ({
        configured: true,
        status: 'oauth_ready',
        authorizeUrl: `https://mock-oauth.example.com/auth?state=${encodeURIComponent(state)}`
      }),
      exchangeOAuthCode: async () => ({
        access_token: 'mock-secret-access-token',
        refresh_token: 'mock-secret-refresh-token',
        expires_in: 3600
      }),
      fetchProviderMessages: async () => [
        {
          providerMessageId: 'gmail-msg-001',
          fromAddress: buyer.email,
          fromName: buyer.buyerName,
          subject: 'RFQ for Industrial Brass Valve 500 pcs',
          bodyText: 'Please send us a quotation for 500 PCS FOB Mumbai to Germany.',
          attachments: [
            {
              providerAttachmentId: 'att-1',
              fileName: 'buyer-spec.pdf',
              mimeType: 'application/pdf',
              fileSize: 2048
            },
            {
              providerAttachmentId: 'att-2',
              fileName: 'malware.exe',
              mimeType: 'application/x-msdownload',
              fileSize: 1024
            },
            {
              providerAttachmentId: 'att-3',
              fileName: 'huge-file.pdf',
              mimeType: 'application/pdf',
              fileSize: 50 * 1024 * 1024
            }
          ]
        }
      ]
    });

    setAiServiceClientOverride({
      classifyEmail: async () => ({
        available: true,
        data: {
          intent: 'POTENTIAL_ENQUIRY',
          confidence: 0.91,
          extractedDestination: 'Germany',
          suggestedResponseType: 'ENQUIRY_ACKNOWLEDGEMENT',
          isSuggestionOnly: true
        }
      })
    });

    const connectRes = await request(app)
      .post('/api/v1/integrations/email/connect')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ provider: 'GMAIL', accountEmail: 'exports@globaltrade.com' });
    expect(connectRes.status).toBe(201);
    const connId = connectRes.body.data.connection._id;
    const validState = connectRes.body.data.oauth.state;

    // CSRF mismatch rejected
    const badCb = await request(app)
      .post(`/api/v1/integrations/email/connections/${connId}/oauth-callback`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ code: 'auth-code-123', state: 'forged-state' });
    expect(badCb.status).toBe(403);

    // Valid OAuth callback succeeds & redacts encrypted tokens in JSON
    const goodCb = await request(app)
      .post(`/api/v1/integrations/email/connections/${connId}/oauth-callback`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ code: 'auth-code-123', state: validState });
    expect(goodCb.status).toBe(200);
    expect(goodCb.body.data.connection.status).toBe('CONNECTED');
    expect(goodCb.body.data.connection.encryptedAccessToken).toBeUndefined();
    expect(goodCb.body.data.connection.encryptedRefreshToken).toBeUndefined();

    // First sync imports 1 message
    const sync1 = await request(app)
      .post(`/api/v1/integrations/email/connections/${connId}/sync`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(sync1.status).toBe(200);
    expect(sync1.body.data.importedCount).toBe(1);
    const messageId = sync1.body.data.messages[0]._id;

    // Second sync skips duplicate providerMessageId
    const sync2 = await request(app)
      .post(`/api/v1/integrations/email/connections/${connId}/sync`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(sync2.status).toBe(200);
    expect(sync2.body.data.importedCount).toBe(0);
    expect(sync2.body.data.skippedDuplicates).toBe(1);

    // Attachment validation status check
    const msgRes = await request(app)
      .get(`/api/v1/integrations/email/connections/${connId}/messages/${messageId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(msgRes.status).toBe(200);
    const attStatuses = msgRes.body.data.attachments.map((a) => ({
      fileName: a.fileName,
      validationStatus: a.validationStatus
    }));
    expect(attStatuses).toEqual(
      expect.arrayContaining([
        { fileName: 'buyer-spec.pdf', validationStatus: 'VALID' },
        { fileName: 'malware.exe', validationStatus: 'REJECTED_TYPE' },
        { fileName: 'huge-file.pdf', validationStatus: 'REJECTED_SIZE' }
      ])
    );

    // Create Enquiry Draft (never Order) and link message
    const draftRes = await request(app)
      .post(`/api/v1/integrations/email/messages/${messageId}/create-enquiry-draft`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        destinationCountry: 'Germany',
        products: [{ productId: product._id, requestedQuantity: 500, unitOfMeasurement: 'PCS' }]
      });
    expect(draftRes.status).toBe(201);
    expect(draftRes.body.data.enquiry.status).toBe('NEW');

    // Disconnect wipes tokens
    const discRes = await request(app)
      .delete(`/api/v1/integrations/email/connections/${connId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(discRes.status).toBe(200);
    expect(discRes.body.data.connection.status).toBe('DISCONNECTED');
  });

  it('enforces template placeholder validation and quotation approval gates in buyer communications', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Comm Owner', email: 'p8comm@test.com' });
    const reviewer = await createAuthenticatedActor(app, { name: 'Comm Rev', email: 'p8rev@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);
    await addMemberToCompany(app, owner.accessToken, company._id, reviewer.user.email, COMPANY_ROLES.REVIEWER_APPROVER);
    const { buyer, product } = await seedBuyerAndProduct(owner.accessToken, company._id);

    const qtRes = await request(app)
      .post('/api/v1/quotations')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerId: buyer._id,
        validUntil: new Date(Date.now() + 7 * 86400000).toISOString(),
        currency: 'USD',
        incoterm: 'FOB',
        lineItems: [{ productId: product._id, productName: product.productName, quantity: 100, unitPrice: 25 }]
      });
    expect(qtRes.status).toBe(201);
    const quotationId = qtRes.body.data.quotation._id;

    const tplRes = await request(app)
      .post('/api/v1/communications/templates')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        templateKey: 'QUOTATION_EMAIL_V1',
        templateType: 'QUOTATION_SUBMISSION',
        name: 'Quotation Submission Email',
        subjectTemplate: 'Quotation {{quotationNumber}} from {{companyName}}',
        bodyTemplate: 'Dear {{buyerName}}, please review quotation {{quotationNumber}} totaling {{totalAmount}}.',
        requiredPlaceholders: ['quotationNumber', 'buyerName', 'totalAmount'],
        status: 'APPROVED'
      });
    expect(tplRes.status).toBe(201);
    const templateId = tplRes.body.data.template._id;

    // Missing placeholder rejected with 422
    const badPreview = await request(app)
      .post('/api/v1/communications/preview')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        templateId,
        variables: { quotationNumber: 'QT-1' }
      });
    expect(badPreview.status).toBe(422);

    // Sending unapproved Quotation is blocked (422)
    const blockedSend = await request(app)
      .post('/api/v1/communications/send')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        recipientEmail: buyer.email,
        recipientType: 'BUYER',
        templateId,
        variables: {
          quotationNumber: qtRes.body.data.quotation.quotationNumber,
          buyerName: buyer.buyerName,
          totalAmount: '2500 USD'
        },
        relatedEntityType: 'Quotation',
        relatedEntityId: quotationId,
        approvalGranted: true
      });
    expect(blockedSend.status).toBe(422);

    // Approve quotation, mock provider, then send succeeds
    const appRes = await request(app)
      .post(`/api/v1/quotations/${quotationId}/approve`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id)
      .send({ comment: 'Approved for dispatch' });
    expect(appRes.status).toBe(200);

    setCommunicationProviderOverride({
      name: 'resend',
      sendEmail: async () => ({
        sent: true,
        status: 'sent',
        provider: 'resend',
        messageId: 'resend-mock-123'
      })
    });

    const okSend = await request(app)
      .post('/api/v1/communications/send')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        recipientEmail: buyer.email,
        recipientType: 'BUYER',
        templateId,
        variables: {
          quotationNumber: qtRes.body.data.quotation.quotationNumber,
          buyerName: buyer.buyerName,
          totalAmount: '2500 USD'
        },
        relatedEntityType: 'Quotation',
        relatedEntityId: quotationId,
        approvalGranted: true
      });
    expect(okSend.status).toBe(201);
    expect(okSend.body.data.communication.status).toBe('SENT');
    expect(okSend.body.data.communication.providerMessageId).toBe('resend-mock-123');
  });

  it('normalizes logistics tracking UTC timestamps, deduplicates events, creates CARRIER milestones, and emits delay notifications', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Log Owner', email: 'p8log@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);
    const { buyer, product } = await seedBuyerAndProduct(owner.accessToken, company._id);

    const shipRes = await request(app)
      .post('/api/v1/shipments')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerId: buyer._id,
        originCountry: 'India',
        destinationCountry: 'Germany',
        transportMode: 'SEA',
        products: [{ productId: product._id, productName: product.productName, quantity: 50, unitOfMeasurement: 'PCS' }]
      });
    expect(shipRes.status).toBe(201);
    const shipmentId = shipRes.body.data.shipment._id;

    const regRes = await request(app)
      .post('/api/v1/integrations/logistics/trackings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        shipmentId,
        provider: 'PROJECT44',
        trackingNumber: 'MAEU123456789',
        transportMode: 'SEA'
      });
    expect(regRes.status).toBe(201);
    const trackingId = regRes.body.data.tracking._id;

    // Without configured provider returns honest 503
    const unconfSync = await request(app)
      .post(`/api/v1/integrations/logistics/trackings/${trackingId}/sync`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(unconfSync.status).toBe(503);

    setLogisticsProviderOverride({
      fetchTracking: async () => ({
        status: 'DELAYED',
        isDelayed: true,
        delayHours: 18,
        estimatedArrival: '2026-07-10T14:30:00+05:30',
        events: [
          {
            eventCode: 'PORT_DEPARTURE',
            description: 'Vessel departed Nhava Sheva',
            location: 'INNSA',
            timestamp: '2026-07-01T10:00:00+05:30',
            isActual: true
          },
          {
            eventCode: 'TRANSSHIPMENT_DELAY',
            description: 'Port congestion delay at Jebel Ali',
            location: 'AEJEA',
            timestamp: '2026-07-04T12:00:00Z',
            isActual: true
          }
        ]
      })
    });

    const sync1 = await request(app)
      .post(`/api/v1/integrations/logistics/trackings/${trackingId}/sync`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(sync1.status).toBe(200);
    expect(sync1.body.data.newEventsCount).toBe(2);
    expect(sync1.body.data.tracking.isDelayed).toBe(true);
    // +05:30 normalized cleanly to UTC 09:00:00.000Z
    expect(sync1.body.data.tracking.estimatedArrival).toBe('2026-07-10T09:00:00.000Z');

    await waitForLocalAutomationJobs();

    // Syncing again deduplicates both events
    const sync2 = await request(app)
      .post(`/api/v1/integrations/logistics/trackings/${trackingId}/sync`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(sync2.status).toBe(200);
    expect(sync2.body.data.newEventsCount).toBe(0);
    expect(sync2.body.data.duplicateEventsSkipped).toBe(2);

    const milestones = await ShipmentMilestone.find({ companyId: company._id, shipmentId }).exec();
    expect(milestones.length).toBe(2);
    expect(milestones.every((m) => m.source === 'CARRIER')).toBe(true);

    const delayNotifications = await Notification.find({
      companyId: company._id,
      userId: owner.user._id,
      category: 'SHIPMENT_DELAY'
    }).exec();
    expect(delayNotifications.length).toBe(1);
  });
});
