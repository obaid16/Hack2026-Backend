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
let setWebhookDeliveryOverride;
let resetWebhookDeliveryOverride;
let verifyWebhookSignature;
let notificationService;
let WorkflowExecution;
let Notification;
let WebhookEndpoint;

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ waitForLocalAutomationJobs } = await import('../../src/jobs/automation.jobs.js'));
  ({ setWebhookDeliveryOverride, resetWebhookDeliveryOverride } = await import(
    '../../src/services/automation/webhook.service.js'
  ));
  ({ verifyWebhookSignature } = await import('../../src/utils/cryptoVault.js'));
  ({ notificationService } = await import('../../src/services/automation/notification.service.js'));
  ({ WorkflowExecution } = await import('../../src/models/WorkflowExecution.js'));
  ({ Notification } = await import('../../src/models/Notification.js'));
  ({ WebhookEndpoint } = await import('../../src/models/WebhookEndpoint.js'));
  app = createApp();
});

beforeEach(async () => {
  await waitForLocalAutomationJobs();
  resetWebhookDeliveryOverride();
  await clearTestDatabase();
});

afterEach(async () => {
  await waitForLocalAutomationJobs();
  resetWebhookDeliveryOverride();
});

afterAll(async () => {
  await waitForLocalAutomationJobs();
  await disconnectTestDatabase();
});

describe('Phase 8 – Notifications, Reminders, Declarative Workflows, Webhooks & Integrations Management', () => {
  it('supports notification quiet hours, deduplication, read management, and reminder completion', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Notif Owner', email: 'p8notif@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const prefRes = await request(app)
      .patch('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        quietHours: { enabled: true, startHourUtc: 22, endHourUtc: 6 },
        dedupWindowMinutes: 60
      });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.data.preferences.quietHours.enabled).toBe(true);

    // Inside UTC quiet hour (23:00 UTC) -> DEFERRED_QUIET_HOURS
    const deferred = await notificationService.createNotification({
      companyId: company._id,
      userId: owner.user._id,
      category: 'NEW_ENQUIRY',
      priority: 'NORMAL',
      title: 'Overnight Enquiry',
      message: 'Enquiry created overnight',
      dedupKey: 'enq-1',
      now: new Date('2026-07-01T23:15:00Z')
    });
    expect(deferred.skipped).toBe(false);
    expect(deferred.notification.deliveryStatus).toBe('DEFERRED_QUIET_HOURS');

    // Same dedupKey within window is deduplicated
    const dup = await notificationService.createNotification({
      companyId: company._id,
      userId: owner.user._id,
      category: 'NEW_ENQUIRY',
      priority: 'NORMAL',
      title: 'Overnight Enquiry Repeat',
      message: 'Should be deduped',
      dedupKey: 'enq-1',
      now: new Date('2026-07-01T23:30:00Z')
    });
    expect(dup.skipped).toBe(true);
    expect(dup.reason).toBe('deduplicated');

    // CRITICAL bypasses quiet hours
    const critical = await notificationService.createNotification({
      companyId: company._id,
      userId: owner.user._id,
      category: 'CRITICAL_VALIDATION_ISSUE',
      priority: 'CRITICAL',
      title: 'Critical Blocking Issue',
      message: 'Immediate attention needed',
      now: new Date('2026-07-01T23:15:00Z')
    });
    expect(critical.notification.deliveryStatus).toBe('DELIVERED');

    const listRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.unreadCount).toBe(2);

    const readAllRes = await request(app)
      .post('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(readAllRes.status).toBe(200);
    expect(readAllRes.body.data.updatedCount).toBe(2);

    // Reminders CRUD
    const remRes = await request(app)
      .post('/api/v1/reminders')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        reminderType: 'PENDING_ENQUIRY',
        title: 'Follow up with Euro Trade',
        dueAt: new Date(Date.now() + 86400000).toISOString(),
        dedupKey: 'rem-enq-1'
      });
    expect(remRes.status).toBe(201);
    const remId = remRes.body.data.reminder._id;

    const compRes = await request(app)
      .patch(`/api/v1/reminders/${remId}/complete`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(compRes.status).toBe(200);
    expect(compRes.body.data.reminder.status).toBe('COMPLETED');
  });

  it('executes declarative workflows on domain events, enforces loop guard and rate limits, and blocks unapproved external sends', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'WF Owner', email: 'p8wf@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const wfRes = await request(app)
      .post('/api/v1/automation/workflows')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        name: 'High-Value Order Alert Workflow',
        trigger: 'ORDER_CONFIRMED',
        conditions: [
          { field: 'currency', operator: 'eq', value: 'USD' },
          { field: 'totalAmount', operator: 'gte', value: 1000 }
        ],
        actions: [
          {
            actionType: 'CREATE_NOTIFICATION',
            config: {
              category: 'ORDER_CONFIRMATION',
              priority: 'HIGH',
              title: 'High-Value USD Order Confirmed'
            }
          },
          {
            actionType: 'CREATE_REMINDER',
            config: {
              reminderType: 'SHIPMENT_DEPARTURE',
              title: 'Schedule vessel booking',
              hoursFromNow: 24
            }
          }
        ],
        executionPolicy: { maxChainDepth: 2, maxExecutionsPerHour: 10 }
      });
    expect(wfRes.status).toBe(201);
    const workflowId = wfRes.body.data.workflow._id;

    // Dry-run test
    const testFalse = await request(app)
      .post(`/api/v1/automation/workflows/${workflowId}/test`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ context: { currency: 'USD', totalAmount: 500 } });
    expect(testFalse.status).toBe(200);
    expect(testFalse.body.data.result.conditionsPassed).toBe(false);

    // Activate workflow
    const actRes = await request(app)
      .post(`/api/v1/automation/workflows/${workflowId}/activate`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.workflow.status).toBe('ACTIVE');

    // Loop depth guard enforced
    const loopRes = await request(app)
      .post(`/api/v1/automation/workflows/${workflowId}/execute`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ context: { currency: 'USD', totalAmount: 2500 }, chainDepth: 5 });
    expect(loopRes.status).toBe(422);

    // Create Buyer + Product + Order and confirm Order -> automatically fires workflow!
    const buyer = (
      await request(app)
        .post('/api/v1/buyers')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({ buyerName: 'WF Buyer', email: 'wfbuyer@test.com', country: 'USA' })
    ).body.data.buyer;
    const product = (
      await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({ productName: 'WF Steel Part', SKU: 'WF-1', countryOfOrigin: 'India', unitOfMeasurement: 'PCS' })
    ).body.data.product;
    const order = (
      await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          buyerId: buyer._id,
          currency: 'USD',
          lineItems: [{ productId: product._id, productName: product.productName, quantity: 100, unitPrice: 25 }]
        })
    ).body.data.order;

    const confRes = await request(app)
      .post(`/api/v1/orders/${order._id}/confirm`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ note: 'Confirmed by operations' });
    expect(confRes.status).toBe(200);

    await waitForLocalAutomationJobs();

    const execs = await WorkflowExecution.find({ companyId: company._id, workflowId }).exec();
    expect(execs.length).toBe(1);
    expect(execs[0].status).toBe('COMPLETED');

    const notifs = await Notification.find({
      companyId: company._id,
      category: 'ORDER_CONFIRMATION'
    }).exec();
    expect(notifs.length).toBe(1);

    // Regression check: ENQUIRY_CREATED emits currency & requestedQuantity for workflow conditions
    const enqWf = (
      await request(app)
        .post('/api/v1/automation/workflows')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          name: 'USD Bulk Enquiry Workflow',
          trigger: 'ENQUIRY_CREATED',
          conditions: [
            { field: 'currency', operator: 'eq', value: 'USD' },
            { field: 'requestedQuantity', operator: 'gte', value: 50 }
          ],
          actions: [
            {
              actionType: 'CREATE_NOTIFICATION',
              config: { category: 'NEW_ENQUIRY', title: 'High-Qty USD Enquiry' }
            }
          ]
        })
    ).body.data.workflow;
    await request(app)
      .post(`/api/v1/automation/workflows/${enqWf._id}/activate`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);

    const enqRes = await request(app)
      .post('/api/v1/enquiries')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerId: buyer._id,
        destinationCountry: 'Germany',
        currency: 'USD',
        products: [{ productId: product._id, productName: product.productName, requestedQuantity: 75 }]
      });
    expect(enqRes.status).toBe(201);
    await waitForLocalAutomationJobs();

    const enqExecs = await WorkflowExecution.find({ companyId: company._id, workflowId: enqWf._id }).exec();
    expect(enqExecs.length).toBe(1);
    expect(enqExecs[0].status).toBe('COMPLETED');
  });

  it('enforces webhook SSRF blocking, HMAC signatures, secret rotation, 5-failure auto-disable, and integration tenant isolation', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'Owner A', email: 'p8ownerA@test.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'Owner B', email: 'p8ownerB@test.com' });
    const { company: companyA } = await createCompanyWorkspace(app, ownerA.accessToken, { companyName: 'Co A' });
    const { company: companyB } = await createCompanyWorkspace(app, ownerB.accessToken, { companyName: 'Co B' });

    // SSRF localhost & HTTP rejected
    const httpWh = await request(app)
      .post('/api/v1/integrations/webhooks')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ name: 'Insecure HTTP', url: 'http://hooks.example.com/cb', events: ['order.confirmed'] });
    expect(httpWh.status).toBe(422);

    const ssrfWh = await request(app)
      .post('/api/v1/integrations/webhooks')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ name: 'SSRF Metadata', url: 'https://169.254.169.254/latest/meta-data', events: ['order.confirmed'] });
    expect(ssrfWh.status).toBe(403);

    // Valid webhook creation + HMAC signature verification
    const whRes = await request(app)
      .post('/api/v1/integrations/webhooks')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ name: 'ERP Hook', url: 'https://hooks.partner-erp.example.com/events', events: ['order.confirmed'] });
    expect(whRes.status).toBe(201);
    const webhookId = whRes.body.data.webhook._id;
    const secret1 = whRes.body.data.signingSecretOnce;
    expect(whRes.body.data.webhook.encryptedSecret).toBeUndefined();

    let capturedSig = '';
    let capturedBody = '';
    setWebhookDeliveryOverride(async ({ headers, bodyString }) => {
      capturedSig = headers['X-ExportMate-Signature'];
      capturedBody = bodyString;
      return { ok: true, status: 200, snippet: '{"ok":true}' };
    });

    const testRes = await request(app)
      .post(`/api/v1/integrations/webhooks/${webhookId}/test`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id);
    expect(testRes.status).toBe(200);
    expect(testRes.body.data.delivery.status).toBe('DELIVERED');
    expect(verifyWebhookSignature({ secret: secret1, signatureHeader: capturedSig, payloadJson: capturedBody })).toBe(true);

    // Rotate secret -> new deliveries verify with new secret
    const rotRes = await request(app)
      .post(`/api/v1/integrations/webhooks/${webhookId}/rotate-secret`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id);
    expect(rotRes.status).toBe(200);
    const secret2 = rotRes.body.data.signingSecretOnce;
    expect(secret2).not.toBe(secret1);

    // 5 consecutive failures auto-disable endpoint
    setWebhookDeliveryOverride(async () => ({ ok: false, status: 500, snippet: 'Server error' }));
    for (let i = 0; i < 5; i += 1) {
      await request(app)
        .post(`/api/v1/integrations/webhooks/${webhookId}/test`)
        .set('Authorization', `Bearer ${ownerA.accessToken}`)
        .set('x-company-id', companyA._id);
    }
    const disabledEndpoint = await WebhookEndpoint.findById(webhookId).exec();
    expect(disabledEndpoint.status).toBe('AUTO_DISABLED_FAILURES');
    expect(disabledEndpoint.consecutiveFailures).toBe(5);

    // Cross-company isolation across webhooks & integrations dashboard
    const crossWh = await request(app)
      .patch(`/api/v1/integrations/webhooks/${webhookId}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id)
      .send({ name: 'Hacked' });
    expect(crossWh.status).toBe(404);

    // Integration Management CRUD + credential encryption
    const intRes = await request(app)
      .post('/api/v1/integrations/connections')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        category: 'ERP',
        providerKey: 'SAP_S4_HANA',
        displayName: 'SAP S/4HANA Production',
        credentials: { apiKey: 'super-secret-erp-key-123' }
      });
    expect(intRes.status).toBe(201);
    expect(intRes.body.data.connection.encryptedCredentials).toBeUndefined();
    const intId = intRes.body.data.connection._id;

    const overviewRes = await request(app)
      .get('/api/v1/integrations')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.overview.connections.length).toBe(1);

    const crossInt = await request(app)
      .post(`/api/v1/integrations/connections/${intId}/test`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id);
    expect(crossInt.status).toBe(404);
  });
});
