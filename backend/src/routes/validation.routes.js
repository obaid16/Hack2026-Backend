import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  acceptFindingDifference,
  addFindingComment,
  cancelValidationRun,
  createValidationRule,
  createValidationRun,
  disableValidationRule,
  getEntityValidationHistory,
  getValidationFinding,
  getValidationProfiles,
  getValidationReport,
  getValidationRule,
  getValidationRun,
  listRunFindings,
  listValidationRules,
  listValidationRuns,
  markFindingCorrected,
  rejectValidationFinding,
  reopenValidationFinding,
  revalidateRun,
  updateValidationRule,
  waiveValidationFinding
} from '../controllers/validation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  addFindingCommentSchema,
  createRuleSchema,
  createValidationRunSchema,
  entityHistorySchema,
  findingIdParamSchema,
  getReportSchema,
  listRulesSchema,
  listRunFindingsSchema,
  listValidationRunsSchema,
  resolveFindingSchema,
  revalidateRunSchema,
  ruleIdParamSchema,
  runIdParamSchema,
  updateRuleSchema
} from '../validators/validation.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

// Validation Profiles & Runs
router.get(
  '/profiles',
  requirePermissions(PERMISSIONS.VALIDATIONS_VIEW),
  getValidationProfiles
);

router.post(
  '/runs',
  requirePermissions(PERMISSIONS.VALIDATIONS_CREATE),
  validate(createValidationRunSchema),
  createValidationRun
);

router.get(
  '/runs',
  requirePermissions(PERMISSIONS.VALIDATIONS_VIEW),
  validate(listValidationRunsSchema),
  listValidationRuns
);

router.get(
  '/runs/:id',
  requirePermissions(PERMISSIONS.VALIDATIONS_VIEW),
  validate(runIdParamSchema),
  getValidationRun
);

router.get(
  '/runs/:id/report',
  requirePermissions(PERMISSIONS.VALIDATION_REPORTS_DOWNLOAD),
  validate(getReportSchema),
  getValidationReport
);

router.get(
  '/runs/:id/findings',
  requirePermissions(PERMISSIONS.VALIDATIONS_VIEW),
  validate(listRunFindingsSchema),
  listRunFindings
);

router.post(
  '/runs/:id/revalidate',
  requirePermissions(PERMISSIONS.VALIDATIONS_CREATE),
  validate(revalidateRunSchema),
  revalidateRun
);

router.post(
  '/runs/:id/cancel',
  requirePermissions(PERMISSIONS.VALIDATIONS_CANCEL),
  validate(runIdParamSchema),
  cancelValidationRun
);

// Findings & Discrepancy Resolution
router.get(
  '/findings/:findingId',
  requirePermissions(PERMISSIONS.VALIDATIONS_VIEW),
  validate(findingIdParamSchema),
  getValidationFinding
);

router.post(
  '/findings/:findingId/accept-difference',
  requirePermissions(PERMISSIONS.VALIDATIONS_ACCEPT_DIFFERENCE),
  validate(resolveFindingSchema),
  acceptFindingDifference
);

router.post(
  '/findings/:findingId/mark-corrected',
  requirePermissions(PERMISSIONS.VALIDATIONS_RESOLVE),
  validate(resolveFindingSchema),
  markFindingCorrected
);

router.post(
  '/findings/:findingId/reject',
  requirePermissions(PERMISSIONS.VALIDATIONS_RESOLVE),
  validate(resolveFindingSchema),
  rejectValidationFinding
);

router.post(
  '/findings/:findingId/waive',
  requirePermissions(PERMISSIONS.VALIDATIONS_WAIVE),
  validate(resolveFindingSchema),
  waiveValidationFinding
);

router.post(
  '/findings/:findingId/reopen',
  requirePermissions(PERMISSIONS.VALIDATIONS_RESOLVE),
  validate(resolveFindingSchema),
  reopenValidationFinding
);

router.post(
  '/findings/:findingId/comments',
  requirePermissions(PERMISSIONS.VALIDATIONS_RESOLVE),
  validate(addFindingCommentSchema),
  addFindingComment
);

// Validation Rules
router.get(
  '/rules',
  requirePermissions(PERMISSIONS.VALIDATION_RULES_VIEW),
  validate(listRulesSchema),
  listValidationRules
);

router.get(
  '/rules/:ruleId',
  requirePermissions(PERMISSIONS.VALIDATION_RULES_VIEW),
  validate(ruleIdParamSchema),
  getValidationRule
);

router.post(
  '/rules',
  requirePermissions(PERMISSIONS.VALIDATION_RULES_MANAGE),
  validate(createRuleSchema),
  createValidationRule
);

router.patch(
  '/rules/:ruleId',
  requirePermissions(PERMISSIONS.VALIDATION_RULES_MANAGE),
  validate(updateRuleSchema),
  updateValidationRule
);

router.post(
  '/rules/:ruleId/disable',
  requirePermissions(PERMISSIONS.VALIDATION_RULES_MANAGE),
  validate(ruleIdParamSchema),
  disableValidationRule
);

// Entity Validation History
router.get(
  '/entities/:entityType/:entityId/history',
  requirePermissions(PERMISSIONS.VALIDATIONS_VIEW),
  validate(entityHistorySchema),
  getEntityValidationHistory
);

export default router;
