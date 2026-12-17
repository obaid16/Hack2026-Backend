import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  connectEmailAccount,
  createEnquiryDraftFromEmail,
  disconnectEmailConnection,
  getEmailMessage,
  getEmailProviders,
  handleEmailOAuthCallback,
  linkEmailMessage,
  listEmailConnections,
  listEmailMessages,
  syncEmailConnection
} from '../controllers/automation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  connectEmailSchema,
  connectionMessageParamSchema,
  createEnquiryDraftFromEmailSchema,
  emailOAuthCallbackSchema,
  idParamSchema,
  linkEmailMessageSchema,
  listEmailMessagesSchema,
  syncEmailSchema
} from '../validators/automation.validator.js';

const router = Router();
router.use(authenticate, resolveTenantContext({ source: 'header' }));

router.get('/providers', requirePermissions(PERMISSIONS.EMAIL_CONNECTION_VIEW), getEmailProviders);
router.post('/connect', requirePermissions(PERMISSIONS.EMAIL_CONNECTION_MANAGE), validate(connectEmailSchema), connectEmailAccount);
router.post('/connections/:id/oauth-callback', requirePermissions(PERMISSIONS.EMAIL_CONNECTION_MANAGE), validate(emailOAuthCallbackSchema), handleEmailOAuthCallback);
router.get('/connections', requirePermissions(PERMISSIONS.EMAIL_CONNECTION_VIEW), listEmailConnections);
router.delete('/connections/:id', requirePermissions(PERMISSIONS.EMAIL_CONNECTION_MANAGE), validate(idParamSchema), disconnectEmailConnection);
router.post('/connections/:id/sync', requirePermissions(PERMISSIONS.EMAIL_CONNECTION_MANAGE), validate(syncEmailSchema), syncEmailConnection);
router.get('/connections/:id/messages', requirePermissions(PERMISSIONS.EMAIL_MESSAGES_VIEW), validate(listEmailMessagesSchema), listEmailMessages);
router.get('/connections/:id/messages/:messageId', requirePermissions(PERMISSIONS.EMAIL_MESSAGES_VIEW), validate(connectionMessageParamSchema), getEmailMessage);
router.post('/messages/:id/link', requirePermissions(PERMISSIONS.EMAIL_MESSAGES_LINK), validate(linkEmailMessageSchema), linkEmailMessage);
router.post('/messages/:id/create-enquiry-draft', requirePermissions(PERMISSIONS.EMAIL_MESSAGES_LINK, PERMISSIONS.ENQUIRIES_WRITE), validate(createEnquiryDraftFromEmailSchema), createEnquiryDraftFromEmail);

export default router;
