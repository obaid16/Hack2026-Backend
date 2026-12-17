import { validationService } from '../services/validation/validation.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const getValidationProfiles = asyncHandler(async (_req, res) => {
  const data = validationService.getProfiles();
  return sendSuccess(res, {
    message: 'Validation profiles retrieved',
    data
  });
});

export const createValidationRun = asyncHandler(async (req, res) => {
  const { run, idempotentHit } = await validationService.createValidationRun({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  if (idempotentHit) {
    return sendSuccess(res, {
      message: 'Existing idempotent validation run returned',
      data: { validationRun: run, idempotentHit: true }
    });
  }

  return sendCreated(res, {
    message: 'Validation run created',
    data: { validationRun: run, idempotentHit: false }
  });
});

export const listValidationRuns = asyncHandler(async (req, res) => {
  const { items, meta } = await validationService.listRuns({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Validation runs retrieved',
    data: { validationRuns: items },
    meta
  });
});

export const getValidationRun = asyncHandler(async (req, res) => {
  const validationRun = await validationService.getRunById({
    companyId: req.companyContext.companyId,
    runId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Validation run retrieved',
    data: { validationRun }
  });
});

export const getValidationReport = asyncHandler(async (req, res) => {
  const format = req.query.format || 'json';
  const result = await validationService.getValidationReport({
    companyId: req.companyContext.companyId,
    runId: req.params.id,
    format,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  if (format === 'html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(result.html);
  }

  return sendSuccess(res, {
    message:
      format === 'pdf'
        ? 'Validation PDF report generated and signed download URL issued'
        : 'Validation report retrieved',
    data: result
  });
});

export const listRunFindings = asyncHandler(async (req, res) => {
  const { items, meta } = await validationService.listRunFindings({
    companyId: req.companyContext.companyId,
    runId: req.params.id,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Validation findings retrieved',
    data: { findings: items },
    meta
  });
});

export const revalidateRun = asyncHandler(async (req, res) => {
  const validationRun = await validationService.revalidateRun({
    companyId: req.companyContext.companyId,
    runId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Revalidation run created and previous run superseded',
    data: { validationRun }
  });
});

export const cancelValidationRun = asyncHandler(async (req, res) => {
  const validationRun = await validationService.cancelRun({
    companyId: req.companyContext.companyId,
    runId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Validation run cancelled',
    data: { validationRun }
  });
});

export const getValidationFinding = asyncHandler(async (req, res) => {
  const finding = await validationService.getFindingById({
    companyId: req.companyContext.companyId,
    findingId: req.params.findingId
  });

  return sendSuccess(res, {
    message: 'Validation finding retrieved',
    data: { finding }
  });
});

export const acceptFindingDifference = asyncHandler(async (req, res) => {
  const finding = await validationService.acceptDifference({
    companyId: req.companyContext.companyId,
    findingId: req.params.findingId,
    userId: req.user.id,
    userPermissions: req.companyContext.permissions,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Discrepancy accepted with recorded reason',
    data: { finding }
  });
});

export const markFindingCorrected = asyncHandler(async (req, res) => {
  const finding = await validationService.markCorrected({
    companyId: req.companyContext.companyId,
    findingId: req.params.findingId,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Finding marked as corrected',
    data: { finding }
  });
});

export const rejectValidationFinding = asyncHandler(async (req, res) => {
  const finding = await validationService.rejectFinding({
    companyId: req.companyContext.companyId,
    findingId: req.params.findingId,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Finding rejected',
    data: { finding }
  });
});

export const waiveValidationFinding = asyncHandler(async (req, res) => {
  const finding = await validationService.waiveFinding({
    companyId: req.companyContext.companyId,
    findingId: req.params.findingId,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Finding waived by authorized approver',
    data: { finding }
  });
});

export const reopenValidationFinding = asyncHandler(async (req, res) => {
  const finding = await validationService.reopenFinding({
    companyId: req.companyContext.companyId,
    findingId: req.params.findingId,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Finding reopened for review',
    data: { finding }
  });
});

export const addFindingComment = asyncHandler(async (req, res) => {
  const finding = await validationService.addFindingComment({
    companyId: req.companyContext.companyId,
    findingId: req.params.findingId,
    userId: req.user.id,
    comment: req.body.comment
  });

  return sendCreated(res, {
    message: 'Comment added to finding',
    data: { finding }
  });
});

export const listValidationRules = asyncHandler(async (req, res) => {
  const rules = await validationService.listRules({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Validation rules retrieved',
    data: { rules }
  });
});

export const getValidationRule = asyncHandler(async (req, res) => {
  const rule = await validationService.getRuleById({
    companyId: req.companyContext.companyId,
    ruleId: req.params.ruleId
  });

  return sendSuccess(res, {
    message: 'Validation rule retrieved',
    data: { rule }
  });
});

export const createValidationRule = asyncHandler(async (req, res) => {
  const rule = await validationService.createRule({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Validation rule created',
    data: { rule }
  });
});

export const updateValidationRule = asyncHandler(async (req, res) => {
  const rule = await validationService.updateRule({
    companyId: req.companyContext.companyId,
    ruleId: req.params.ruleId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Validation rule updated',
    data: { rule }
  });
});

export const disableValidationRule = asyncHandler(async (req, res) => {
  const rule = await validationService.disableRule({
    companyId: req.companyContext.companyId,
    ruleId: req.params.ruleId,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Validation rule disabled for company',
    data: { rule }
  });
});

export const getEntityValidationHistory = asyncHandler(async (req, res) => {
  const { items, meta } = await validationService.getEntityHistory({
    companyId: req.companyContext.companyId,
    entityType: req.params.entityType,
    entityId: req.params.entityId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Entity validation history retrieved',
    data: { validationRuns: items },
    meta
  });
});
