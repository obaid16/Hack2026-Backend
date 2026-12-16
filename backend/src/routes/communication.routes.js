import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  createCommunicationTemplate,
  getCommunication,
  listCommunications,
  listCommunicationTemplates,
  previewCommunication,
  sendCommunication,
  updateCommunicationTemplate
} from '../controllers/automation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  createCommunicationTemplateSchema,
  idParamSchema,
  listCommunicationsSchema,
  previewCommunicationSchema,
  sendCommunicationSchema,
  updateCommunicationTemplateSchema
} from '../validators/automation.validator.js';

const router = Router();
router.use(authenticate, resolveTenantContext({ source: 'header' }));

router.get('/templates', requirePermissions(PERMISSIONS.COMMUNICATION_VIEW), listCommunicationTemplates);
router.post('/templates', requirePermissions(PERMISSIONS.COMMUNICATION_TEMPLATE_MANAGE), validate(createCommunicationTemplateSchema), createCommunicationTemplate);
router.patch('/templates/:id', requirePermissions(PERMISSIONS.COMMUNICATION_TEMPLATE_MANAGE), validate(updateCommunicationTemplateSchema), updateCommunicationTemplate);
router.post('/preview', requirePermissions(PERMISSIONS.COMMUNICATION_VIEW), validate(previewCommunicationSchema), previewCommunication);
router.post('/send', requirePermissions(PERMISSIONS.COMMUNICATION_SEND), validate(sendCommunicationSchema), sendCommunication);
router.get('/', requirePermissions(PERMISSIONS.COMMUNICATION_VIEW), validate(listCommunicationsSchema), listCommunications);
router.get('/:id', requirePermissions(PERMISSIONS.COMMUNICATION_VIEW), validate(idParamSchema), getCommunication);

export default router;
