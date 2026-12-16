import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  activateWorkflow,
  cancelWorkflowExecution,
  createWorkflow,
  executeWorkflow,
  getWorkflow,
  listWorkflowExecutions,
  listWorkflows,
  pauseWorkflow,
  testWorkflow,
  updateWorkflow
} from '../controllers/automation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  createWorkflowSchema,
  idParamSchema,
  listExecutionsSchema,
  listWorkflowsSchema,
  testOrExecuteWorkflowSchema,
  updateWorkflowSchema
} from '../validators/automation.validator.js';

const router = Router();
router.use(authenticate, resolveTenantContext({ source: 'header' }));

router.get('/executions', requirePermissions(PERMISSIONS.AUTOMATION_VIEW), validate(listExecutionsSchema), listWorkflowExecutions);
router.post('/executions/:id/cancel', requirePermissions(PERMISSIONS.AUTOMATION_MANAGE), validate(idParamSchema), cancelWorkflowExecution);

router.get('/', requirePermissions(PERMISSIONS.AUTOMATION_VIEW), validate(listWorkflowsSchema), listWorkflows);
router.post('/', requirePermissions(PERMISSIONS.AUTOMATION_CREATE), validate(createWorkflowSchema), createWorkflow);
router.get('/:id', requirePermissions(PERMISSIONS.AUTOMATION_VIEW), validate(idParamSchema), getWorkflow);
router.patch('/:id', requirePermissions(PERMISSIONS.AUTOMATION_UPDATE), validate(updateWorkflowSchema), updateWorkflow);
router.post('/:id/activate', requirePermissions(PERMISSIONS.AUTOMATION_MANAGE), validate(idParamSchema), activateWorkflow);
router.post('/:id/pause', requirePermissions(PERMISSIONS.AUTOMATION_MANAGE), validate(idParamSchema), pauseWorkflow);
router.post('/:id/test', requirePermissions(PERMISSIONS.AUTOMATION_VIEW), validate(testOrExecuteWorkflowSchema), testWorkflow);
router.post('/:id/execute', requirePermissions(PERMISSIONS.AUTOMATION_EXECUTE), validate(testOrExecuteWorkflowSchema), executeWorkflow);
router.get('/:id/executions', requirePermissions(PERMISSIONS.AUTOMATION_VIEW), validate(idParamSchema), listWorkflowExecutions);

export default router;
