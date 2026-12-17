import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { env } from '../config/environment.js';
import { openApiSpec } from '../config/swagger.js';
import auditRoutes from './audit.routes.js';
import authRoutes from './auth.routes.js';
import buyerRoutes from './buyer.routes.js';
import companyRoutes from './company.routes.js';
import documentGenerationRoutes from './documentGeneration.routes.js';
import documentProcessingRoutes from './documentProcessing.routes.js';
import documentRoutes from './document.routes.js';
import enquiryRoutes from './enquiry.routes.js';
import healthRoutes from './health.routes.js';
import integrationManagerRoutes from './integrationManager.routes.js';
import intelligenceRoutes from './intelligence.routes.js';
import logisticsRoutes from './logistics.routes.js';
import notificationRoutes from './notification.routes.js';
import orderRoutes from './order.routes.js';
import productRoutes from './product.routes.js';
import quotationRoutes from './quotation.routes.js';
import reminderRoutes from './reminder.routes.js';
import shipmentRoutes from './shipment.routes.js';
import supplierRoutes from './supplier.routes.js';
import userRoutes from './user.routes.js';
import validationRoutes from './validation.routes.js';
import webhookRoutes from './webhook.routes.js';
import workflowRoutes from './workflow.routes.js';
import emailIntegrationRoutes from './emailIntegration.routes.js';
import communicationRoutes from './communication.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/companies', companyRoutes);
router.use('/audit-logs', auditRoutes);
router.use('/buyers', buyerRoutes);
router.use('/suppliers', supplierRoutes);
router.use('/products', productRoutes);
router.use('/enquiries', enquiryRoutes);
router.use('/quotations', quotationRoutes);
router.use('/orders', orderRoutes);
router.use('/shipments', shipmentRoutes);
router.use('/documents', documentRoutes);
router.use('/document-processing', documentProcessingRoutes);
router.use('/document-generation', documentGenerationRoutes);
router.use('/validations', validationRoutes);
router.use('/intelligence', intelligenceRoutes);
// Phase 8 routes (mount specific /integrations/* prefixes BEFORE /integrations)
router.use('/integrations/email', emailIntegrationRoutes);
router.use('/integrations/logistics', logisticsRoutes);
router.use('/integrations/webhooks', webhookRoutes);
router.use('/integrations', integrationManagerRoutes);
router.use('/communications', communicationRoutes);
router.use('/notifications', notificationRoutes);
router.use('/reminders', reminderRoutes);
router.use('/automation/workflows', workflowRoutes);

if (!env.isProduction || env.ENABLE_SWAGGER_DOCS) {
  router.get('/docs.json', (_req, res) => {
    res.json(openApiSpec);
  });
  router.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
}

export default router;
