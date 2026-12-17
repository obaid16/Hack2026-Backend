import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../../config/environment.js';
import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { DOMAIN_EVENT_TYPES } from '../../constants/automation.js';
import { publishDomainEvent } from '../../events/domainEvents.js';
import { getCategoryMetadata } from '../../constants/documentCategories.js';
import {
  DOCUMENT_STATUS,
  DOCUMENT_VERSION_STATUS,
  MALWARE_SCAN_STATUS
} from '../../constants/documentStatuses.js';
import { PERMISSIONS } from '../../constants/roles.js';
import {
  FINDING_STATUS,
  RESOLVED_FINDING_STATUSES,
  SYSTEM_RULESET_VERSION,
  VALIDATION_OVERALL_RESULT,
  VALIDATION_RUN_STATUS,
  VALIDATION_SEVERITIES
} from '../../constants/validations.js';
import { getAiServiceClient } from '../../integrations/ai/aiService.client.js';
import { enqueueValidationJob, registerValidationExecutor } from '../../jobs/validation.jobs.js';
import { Counter } from '../../models/Counter.js';
import { companyRepository } from '../../repositories/company.repository.js';
import { documentRepository } from '../../repositories/document.repository.js';
import { documentVersionRepository } from '../../repositories/documentVersion.repository.js';
import { validationFindingRepository } from '../../repositories/validationFinding.repository.js';
import { validationRuleRepository } from '../../repositories/validationRule.repository.js';
import { validationRunRepository } from '../../repositories/validationRun.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { buildSearchRegex } from '../../utils/entityLookup.js';
import { buildDocumentStorageKey, computeSha256 } from '../../utils/fileSecurity.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { runInTransaction } from '../../utils/transaction.js';
import { auditService } from '../audit.service.js';
import { getPdfRenderer } from '../document-generation/renderers/pdf.renderer.js';
import { documentService } from '../document.service.js';
import { getStorageProvider } from '../storage/storage.factory.js';
import { buildJsonValidationReport, renderHtmlValidationReport } from './reportRenderer.js';
import { BUILTIN_VALIDATION_RULES, VALIDATION_PROFILE_DEFINITIONS } from './ruleCatalog.js';
import { executeValidationEngine } from './ruleEvaluator.js';
import { buildValidationDataset } from './sourceDatasetBuilder.js';
import { staleValidationService } from './staleValidation.service.js';

class ValidationService {
  constructor() {
    registerValidationExecutor(async ({ companyId, validationRunId }) => {
      await this._executeRun({ companyId, validationRunId });
    });
  }

  getProfiles() {
    return {
      ruleSetVersion: SYSTEM_RULESET_VERSION,
      profiles: Object.values(VALIDATION_PROFILE_DEFINITIONS)
    };
  }

  async createValidationRun({ companyId, userId, payload, requestMeta = {} }) {
    if (payload.idempotencyKey) {
      const existing = await validationRunRepository.findByIdempotencyKey(
        companyId,
        payload.idempotencyKey
      );
      if (existing) {
        return { run: existing, idempotentHit: true };
      }
    }

    // Verify source entities belong strictly to companyId BEFORE queuing
    const datasetPreview = await buildValidationDataset({
      companyId,
      sourceEntityType: payload.sourceEntityType,
      sourceEntityId: payload.sourceEntityId,
      explicitSourceIds: payload.explicitSourceIds || {}
    });

    const validationNumber = await generateBusinessNumber({ companyId, prefix: 'VAL' });

    const run = await validationRunRepository.create({
      companyId,
      validationNumber,
      validationProfile: payload.validationProfile,
      sourceEntityType: payload.sourceEntityType,
      sourceEntityId: payload.sourceEntityId,
      relatedEntities: datasetPreview.relatedEntities,
      explicitSourceIds: {
        documentIds: payload.explicitSourceIds?.documentIds || [],
        generatedDocumentIds: payload.explicitSourceIds?.generatedDocumentIds || [],
        processingIds: payload.explicitSourceIds?.processingIds || [],
        includeUnreviewedCandidates: Boolean(payload.explicitSourceIds?.includeUnreviewedCandidates)
      },
      sourceDocumentIds: datasetPreview.sourceDocumentIds,
      sourceDocumentVersions: datasetPreview.sourceDocumentVersions,
      ruleSetVersion: SYSTEM_RULESET_VERSION,
      status: VALIDATION_RUN_STATUS.QUEUED,
      overallResult: VALIDATION_OVERALL_RESULT.PENDING,
      aiAssistance: {
        requested: Boolean(payload.requestAiAssistance),
        status: payload.requestAiAssistance ? 'PENDING' : 'NOT_REQUESTED',
        summarySuggestion: ''
      },
      idempotencyKey: payload.idempotencyKey || null,
      parentRunId: payload.parentRunId || null,
      requestedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.VALIDATION_RUN_CREATED,
      resourceType: 'ValidationRun',
      resourceId: run._id,
      metadata: {
        ...requestMeta,
        validationNumber: run.validationNumber,
        validationProfile: run.validationProfile,
        sourceEntityType: run.sourceEntityType,
        sourceEntityId: String(run.sourceEntityId)
      }
    });

    if (payload.executeSynchronously) {
      const executed = await this._executeRun({
        companyId,
        validationRunId: run._id,
        userId,
        requestMeta
      });
      return { run: executed, idempotentHit: false };
    }

    const jobMeta = await enqueueValidationJob({ companyId, validationRunId: run._id });
    const updatedRun = await validationRunRepository.updateByIdForCompany(run._id, companyId, {
      executionMode: jobMeta.mode,
      jobId: jobMeta.jobId
    });

    return { run: updatedRun || run, idempotentHit: false };
  }

  async _executeRun({ companyId, validationRunId, userId = null, requestMeta = {} }) {
    const run = await validationRunRepository.findByIdForCompany(validationRunId, companyId);
    if (!run) return null;

    if ([VALIDATION_RUN_STATUS.CANCELLED, VALIDATION_RUN_STATUS.SUPERSEDED].includes(run.status)) {
      return run;
    }

    const actorId = userId || run.requestedBy;

    await validationRunRepository.updateByIdForCompany(run._id, companyId, {
      status: VALIDATION_RUN_STATUS.RUNNING,
      startedAt: new Date()
    });

    await auditService.record({
      companyId,
      userId: actorId,
      action: AUDIT_ACTIONS.VALIDATION_RUN_STARTED,
      resourceType: 'ValidationRun',
      resourceId: run._id,
      metadata: {
        ...requestMeta,
        validationNumber: run.validationNumber,
        validationProfile: run.validationProfile
      }
    });

    try {
      const latestCheck = await validationRunRepository.findByIdForCompany(run._id, companyId);
      if (latestCheck?.status === VALIDATION_RUN_STATUS.CANCELLED) {
        return latestCheck;
      }

      const [dataset, customRules] = await Promise.all([
        buildValidationDataset({
          companyId,
          sourceEntityType: run.sourceEntityType,
          sourceEntityId: run.sourceEntityId,
          explicitSourceIds: run.explicitSourceIds || {}
        }),
        validationRuleRepository.findEffectiveForCompany(companyId, { includeDisabled: true })
      ]);

      const evaluation = executeValidationEngine({
        validationProfile: run.validationProfile,
        dataset,
        customRules
      });

      // Optional non-authoritative AI discrepancy explanation
      let aiAssistance = {
        requested: Boolean(run.aiAssistance?.requested),
        status: run.aiAssistance?.requested ? 'SKIPPED_OR_DISABLED' : 'NOT_REQUESTED',
        summarySuggestion: ''
      };

      const findingSuggestionMap = new Map();
      if (run.aiAssistance?.requested || env.VALIDATION_AI_ASSIST_ENABLED) {
        aiAssistance.requested = true;
        if (evaluation.findings.length === 0) {
          aiAssistance.status = 'NO_ISSUES_TO_EXPLAIN';
        } else {
          const assistRes = await getAiServiceClient().assistValidation({
            validationProfile: run.validationProfile,
            findings: evaluation.findings.map((f) => ({
              ruleId: f.ruleId,
              fieldLabel: f.fieldLabel,
              severity: f.severity,
              valueA: f.valueA,
              valueB: f.valueB,
              explanation: f.explanation
            }))
          });
          aiAssistance.status = assistRes.status;
          aiAssistance.summarySuggestion = assistRes.summarySuggestion || '';
          for (const fs of assistRes.findingSuggestions || []) {
            if (fs.ruleId && fs.suggestion) {
              findingSuggestionMap.set(fs.ruleId, fs.suggestion);
            }
          }
        }
      }

      const preCancelCheck = await validationRunRepository.findByIdForCompany(run._id, companyId);
      if (preCancelCheck?.status === VALIDATION_RUN_STATUS.CANCELLED) {
        return preCancelCheck;
      }

      const findingsDocs = evaluation.findings.map((f) => ({
        ...f,
        companyId,
        validationRunId: run._id,
        aiSuggestion: findingSuggestionMap.has(f.ruleId)
          ? {
              explanation: findingSuggestionMap.get(f.ruleId),
              isSuggestionOnly: true,
              generatedAt: new Date()
            }
          : undefined
      }));

      const savedRun = await runInTransaction(async (session) => {
        if (findingsDocs.length > 0) {
          await validationFindingRepository.insertMany(findingsDocs, session);
        }
        return validationRunRepository.updateByIdForCompany(
          run._id,
          companyId,
          {
            sourceDocumentIds: dataset.sourceDocumentIds,
            sourceDocumentVersions: dataset.sourceDocumentVersions,
            relatedEntities: dataset.relatedEntities,
            status: evaluation.status,
            overallResult: evaluation.overallResult,
            summary: evaluation.summary,
            totalChecks: evaluation.totalChecks,
            passedChecks: evaluation.passedChecks,
            failedChecks: evaluation.failedChecks,
            warningChecks: evaluation.warningChecks,
            unresolvedChecks: evaluation.unresolvedChecks,
            blockingIssueCount: evaluation.blockingIssueCount,
            comparisonCoverage: evaluation.comparisonCoverage,
            aiAssistance,
            completedAt: new Date(),
            errorCode: null,
            errorMessage: null
          },
          { session }
        );
      });

      for (const f of findingsDocs) {
        await auditService.record({
          companyId,
          userId: actorId,
          action: AUDIT_ACTIONS.VALIDATION_FINDING_CREATED,
          resourceType: 'ValidationFinding',
          resourceId: null,
          metadata: {
            validationRunId: String(run._id),
            ruleId: f.ruleId,
            severity: f.severity,
            fieldPath: f.fieldPath
          }
        });
      }

      await auditService.record({
        companyId,
        userId: actorId,
        action: AUDIT_ACTIONS.VALIDATION_RUN_COMPLETED,
        resourceType: 'ValidationRun',
        resourceId: run._id,
        metadata: {
          ...requestMeta,
          validationNumber: run.validationNumber,
          overallResult: evaluation.overallResult,
          totalChecks: evaluation.totalChecks,
          unresolvedChecks: evaluation.unresolvedChecks,
          blockingIssueCount: evaluation.blockingIssueCount
        }
      });

      await publishDomainEvent({
        companyId,
        eventType: DOMAIN_EVENT_TYPES.VALIDATION_COMPLETED,
        resourceType: 'ValidationRun',
        resourceId: run._id,
        actorId,
        payload: {
          validationNumber: run.validationNumber,
          overallResult: evaluation.overallResult,
          blockingIssueCount: evaluation.blockingIssueCount
        },
        idempotencyKey: `validation.completed:${run._id}`
      });

      if (evaluation.blockingIssueCount > 0) {
        await publishDomainEvent({
          companyId,
          eventType: DOMAIN_EVENT_TYPES.CRITICAL_FINDING_CREATED,
          resourceType: 'ValidationRun',
          resourceId: run._id,
          actorId,
          payload: {
            validationNumber: run.validationNumber,
            blockingIssueCount: evaluation.blockingIssueCount
          },
          idempotencyKey: `validation.critical:${run._id}`
        });
      }

      return savedRun;
    } catch (err) {
      await validationRunRepository.updateByIdForCompany(run._id, companyId, {
        status: VALIDATION_RUN_STATUS.FAILED,
        overallResult: VALIDATION_OVERALL_RESULT.FAILED,
        errorCode: err.errorCode || 'VALIDATION_EXECUTION_ERROR',
        errorMessage: err.message,
        completedAt: new Date()
      });

      await auditService.record({
        companyId,
        userId: actorId,
        action: AUDIT_ACTIONS.VALIDATION_RUN_FAILED,
        resourceType: 'ValidationRun',
        resourceId: run._id,
        metadata: {
          ...requestMeta,
          validationNumber: run.validationNumber,
          errorMessage: err.message
        }
      });
      throw err;
    }
  }

  async listRuns({ companyId, query }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId };
    if (query.validationProfile) filter.validationProfile = query.validationProfile;
    if (query.status) filter.status = query.status;
    if (query.overallResult) filter.overallResult = query.overallResult;
    if (query.sourceEntityType) filter.sourceEntityType = query.sourceEntityType;
    if (query.sourceEntityId) filter.sourceEntityId = query.sourceEntityId;
    if (query.isStale === 'true') filter.isStale = true;
    if (query.isStale === 'false') filter.isStale = false;
    if (query.search) {
      const regex = buildSearchRegex(query.search);
      if (regex) {
        filter.$or = [{ validationNumber: regex }, { staleReason: regex }];
      }
    }

    return validationRunRepository.findPaginated({
      filter,
      page,
      limit,
      sort: { createdAt: -1 }
    });
  }

  async getRunById({ companyId, runId }) {
    const run = await validationRunRepository.findByIdForCompany(runId, companyId);
    if (!run) {
      throw ApiError.notFound('Validation run not found', 'VALIDATION_RUN_NOT_FOUND');
    }
    return run;
  }

  async listRunFindings({ companyId, runId, query = {} }) {
    await this.getRunById({ companyId, runId });
    const { page, limit } = parsePagination(query);
    const filter = { companyId, validationRunId: runId };
    if (query.severity) filter.severity = query.severity;
    if (query.status) filter.status = query.status;
    if (query.comparisonPair) filter.comparisonPair = query.comparisonPair;
    if (query.blocking === 'true') filter.blocking = true;
    if (query.blocking === 'false') filter.blocking = false;

    return validationFindingRepository.findPaginated({
      filter,
      page,
      limit,
      sort: { blocking: -1, createdAt: 1 }
    });
  }

  async revalidateRun({ companyId, runId, userId, payload = {}, requestMeta = {} }) {
    const priorRun = await this.getRunById({ companyId, runId });

    const { run: newRun } = await this.createValidationRun({
      companyId,
      userId,
      payload: {
        validationProfile: payload.validationProfile || priorRun.validationProfile,
        sourceEntityType: priorRun.sourceEntityType,
        sourceEntityId: priorRun.sourceEntityId,
        explicitSourceIds: payload.explicitSourceIds || priorRun.explicitSourceIds || {},
        requestAiAssistance: payload.requestAiAssistance ?? priorRun.aiAssistance?.requested,
        executeSynchronously: payload.executeSynchronously ?? false,
        parentRunId: priorRun._id
      },
      requestMeta
    });

    await validationRunRepository.updateByIdForCompany(priorRun._id, companyId, {
      status: VALIDATION_RUN_STATUS.SUPERSEDED,
      supersededByRunId: newRun._id
    });

    return newRun;
  }

  async cancelRun({ companyId, runId, userId, requestMeta = {} }) {
    const run = await this.getRunById({ companyId, runId });
    if (![VALIDATION_RUN_STATUS.QUEUED, VALIDATION_RUN_STATUS.RUNNING].includes(run.status)) {
      throw ApiError.unprocessable(
        `Cannot cancel validation run in status ${run.status}`,
        'VALIDATION_RUN_NOT_CANCELLABLE'
      );
    }

    const cancelled = await validationRunRepository.updateByIdForCompany(run._id, companyId, {
      status: VALIDATION_RUN_STATUS.CANCELLED,
      overallResult: VALIDATION_OVERALL_RESULT.CANCELLED,
      cancelledBy: userId,
      cancelledAt: new Date(),
      completedAt: new Date()
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.VALIDATION_RUN_CANCELLED,
      resourceType: 'ValidationRun',
      resourceId: run._id,
      metadata: {
        ...requestMeta,
        validationNumber: run.validationNumber
      }
    });

    return cancelled;
  }

  async getFindingById({ companyId, findingId }) {
    const finding = await validationFindingRepository.findByIdForCompany(findingId, companyId);
    if (!finding) {
      throw ApiError.notFound('Validation finding not found', 'VALIDATION_FINDING_NOT_FOUND');
    }
    return finding;
  }

  async _recomputeRunResolutionAggregates({ companyId, validationRunId }) {
    const run = await validationRunRepository.findByIdForCompany(validationRunId, companyId);
    if (!run) return;

    const allFindings = await validationFindingRepository.findAllForRun(companyId, validationRunId);
    const unresolved = allFindings.filter((f) => !RESOLVED_FINDING_STATUSES.has(f.status));
    const activeBlocking = unresolved.filter((f) => f.blocking || f.severity === VALIDATION_SEVERITIES.CRITICAL);
    const unresolvedReview = unresolved.filter((f) => f.severity === VALIDATION_SEVERITIES.REVIEW_REQUIRED);

    const acceptedDifferenceCount = allFindings.filter(
      (f) => f.status === FINDING_STATUS.ACCEPTED_DIFFERENCE
    ).length;
    const waivedCount = allFindings.filter((f) => f.status === FINDING_STATUS.WAIVED).length;
    const correctedCount = allFindings.filter((f) => f.status === FINDING_STATUS.CORRECTED).length;

    let overallResult = VALIDATION_OVERALL_RESULT.PASSED;
    if (activeBlocking.length > 0) {
      overallResult = VALIDATION_OVERALL_RESULT.FAILED_BLOCKING;
    } else if (unresolvedReview.length > 0) {
      overallResult = VALIDATION_OVERALL_RESULT.REVIEW_REQUIRED;
    } else if (unresolved.length > 0) {
      overallResult = VALIDATION_OVERALL_RESULT.PASSED_WITH_WARNINGS;
    }

    await validationRunRepository.updateByIdForCompany(validationRunId, companyId, {
      unresolvedChecks: unresolved.length,
      blockingIssueCount: activeBlocking.length,
      overallResult,
      'summary.acceptedDifferenceCount': acceptedDifferenceCount,
      'summary.waivedCount': waivedCount,
      'summary.correctedCount': correctedCount
    });
  }

  async _transitionFinding({
    companyId,
    findingId,
    userId,
    toStatus,
    auditAction,
    actionLabel,
    reason,
    requestMeta = {}
  }) {
    const finding = await this.getFindingById({ companyId, findingId });
    const previousStatus = finding.status;

    const updated = await validationFindingRepository.updateByIdForCompany(findingId, companyId, {
      previousStatus,
      status: toStatus,
      resolvedBy: toStatus === FINDING_STATUS.REOPENED ? null : userId,
      resolvedAt: toStatus === FINDING_STATUS.REOPENED ? null : new Date(),
      resolutionReason: reason,
      $push: {
        resolutionHistory: {
          action: actionLabel,
          fromStatus: previousStatus,
          toStatus,
          reason,
          changedBy: userId,
          changedAt: new Date()
        }
      }
    });

    await this._recomputeRunResolutionAggregates({
      companyId,
      validationRunId: finding.validationRunId
    });

    await auditService.record({
      companyId,
      userId,
      action: auditAction,
      resourceType: 'ValidationFinding',
      resourceId: finding._id,
      metadata: {
        ...requestMeta,
        validationRunId: String(finding.validationRunId),
        ruleId: finding.ruleId,
        fromStatus: previousStatus,
        toStatus,
        reason
      }
    });

    return updated;
  }

  async acceptDifference({
    companyId,
    findingId,
    userId,
    userPermissions = null,
    reason,
    requestMeta = {}
  }) {
    const finding = await this.getFindingById({ companyId, findingId });
    if (
      finding.severity === VALIDATION_SEVERITIES.CRITICAL &&
      userPermissions &&
      !userPermissions.has(PERMISSIONS.VALIDATIONS_WAIVE)
    ) {
      throw ApiError.forbidden(
        'Accepting or waiving CRITICAL discrepancies requires reviewer/approver waive permission',
        'CRITICAL_FINDING_PERMISSION_REQUIRED'
      );
    }
    return this._transitionFinding({
      companyId,
      findingId: finding._id,
      userId,
      toStatus: FINDING_STATUS.ACCEPTED_DIFFERENCE,
      auditAction: AUDIT_ACTIONS.VALIDATION_FINDING_ACCEPTED,
      actionLabel: 'ACCEPT_DIFFERENCE',
      reason,
      requestMeta
    });
  }

  async markCorrected({ companyId, findingId, userId, reason, requestMeta = {} }) {
    return this._transitionFinding({
      companyId,
      findingId,
      userId,
      toStatus: FINDING_STATUS.CORRECTED,
      auditAction: AUDIT_ACTIONS.VALIDATION_FINDING_CORRECTED,
      actionLabel: 'MARK_CORRECTED',
      reason,
      requestMeta
    });
  }

  async rejectFinding({ companyId, findingId, userId, reason, requestMeta = {} }) {
    return this._transitionFinding({
      companyId,
      findingId,
      userId,
      toStatus: FINDING_STATUS.REJECTED,
      auditAction: AUDIT_ACTIONS.VALIDATION_FINDING_REJECTED,
      actionLabel: 'REJECT_FINDING',
      reason,
      requestMeta
    });
  }

  async waiveFinding({ companyId, findingId, userId, reason, requestMeta = {} }) {
    return this._transitionFinding({
      companyId,
      findingId,
      userId,
      toStatus: FINDING_STATUS.WAIVED,
      auditAction: AUDIT_ACTIONS.VALIDATION_FINDING_WAIVED,
      actionLabel: 'WAIVE_FINDING',
      reason,
      requestMeta
    });
  }

  async reopenFinding({ companyId, findingId, userId, reason, requestMeta = {} }) {
    return this._transitionFinding({
      companyId,
      findingId,
      userId,
      toStatus: FINDING_STATUS.REOPENED,
      auditAction: AUDIT_ACTIONS.VALIDATION_FINDING_REOPENED,
      actionLabel: 'REOPEN_FINDING',
      reason,
      requestMeta
    });
  }

  async addFindingComment({ companyId, findingId, userId, comment }) {
    await this.getFindingById({ companyId, findingId });
    return validationFindingRepository.updateByIdForCompany(findingId, companyId, {
      $push: {
        comments: {
          authorId: userId,
          comment,
          createdAt: new Date()
        }
      }
    });
  }

  async getValidationReport({ companyId, runId, format = 'json', userId, requestMeta = {} }) {
    const run = await this.getRunById({ companyId, runId });
    const [findings, company] = await Promise.all([
      validationFindingRepository.findAllForRun(companyId, run._id),
      companyRepository.findById(companyId)
    ]);

    const jsonReport = buildJsonValidationReport({ run, findings, company });

    if (format === 'json') {
      return { format: 'json', report: jsonReport };
    }

    const html = renderHtmlValidationReport(jsonReport);
    if (format === 'html') {
      return { format: 'html', html, report: jsonReport };
    }

    // format === 'pdf': Render via Phase 5 Playwright renderer & store privately in Phase 3
    const pdfBuffer = await getPdfRenderer().renderHtmlToPdf({
      html,
      documentNumber: run.validationNumber,
      footerText: `${company.companyName} — Validation Report ${run.validationNumber}`
    });

    let reportDocumentId = run.reportDocumentId;
    const storage = getStorageProvider();
    const checksumSHA256 = computeSha256(pdfBuffer);
    const originalFileName = `${run.validationNumber}-validation-report.pdf`;
    const storedFileName = `${crypto.randomUUID()}-${originalFileName}`;
    const catMeta = getCategoryMetadata('OTHER');

    if (!reportDocumentId) {
      const documentId = new mongoose.Types.ObjectId();
      const documentNumber = await generateBusinessNumber({ companyId, prefix: 'DOC' });
      const storageKey = buildDocumentStorageKey({
        companyId,
        documentId: String(documentId),
        versionNumber: 1,
        storedFileName
      });

      await storage.upload({
        storageKey,
        buffer: pdfBuffer,
        contentType: 'application/pdf'
      });

      const doc = await runInTransaction(async (session) => {
        const created = await documentRepository.create(
          {
            _id: documentId,
            companyId,
            documentNumber,
            originalFileName,
            storedFileName,
            fileExtension: 'pdf',
            mimeType: 'application/pdf',
            fileSize: pdfBuffer.length,
            checksumSHA256,
            storageProvider: storage.name,
            storageBucket: storage.bucket,
            storageKey,
            category: 'OTHER',
            categoryGroup: catMeta.group,
            documentTitle: `Validation Report — ${run.validationNumber}`,
            description: `Informational cross-document validation report for ${run.validationProfile}`,
            entityType: 'COMPANY',
            entityId: companyId,
            relatedEntities: run.relatedEntities || [],
            versionNumber: 1,
            isLatestVersion: true,
            status: DOCUMENT_STATUS.AVAILABLE,
            malwareScan: {
              status: MALWARE_SCAN_STATUS.CLEAN,
              provider: 'internal-pdf-renderer',
              scannedAt: new Date(),
              details: 'Generated internally by ExportMate PDF renderer'
            },
            uploadedBy: userId,
            updatedBy: userId
          },
          session
        );

        await documentVersionRepository.create(
          {
            companyId,
            documentId: created._id,
            versionNumber: 1,
            originalFileName,
            storedFileName,
            fileExtension: 'pdf',
            mimeType: 'application/pdf',
            fileSize: pdfBuffer.length,
            checksumSHA256,
            storageProvider: storage.name,
            storageBucket: storage.bucket,
            storageKey,
            status: DOCUMENT_VERSION_STATUS.AVAILABLE,
            malwareScan: {
              status: MALWARE_SCAN_STATUS.CLEAN,
              provider: 'internal-pdf-renderer',
              scannedAt: new Date(),
              details: 'Generated internally by ExportMate PDF renderer'
            },
            isLatestVersion: true,
            uploadedBy: userId,
            changeDescription: `Validation report for ${run.validationNumber}`
          },
          session
        );

        await Counter.findOneAndUpdate(
          { companyId, sequenceKey: `DOC_VER_${created._id}` },
          { $setOnInsert: { seq: 1 } },
          { upsert: true, new: true, ...(session ? { session } : {}) }
        ).exec();

        return created;
      });

      reportDocumentId = doc._id;
      await validationRunRepository.updateByIdForCompany(run._id, companyId, { reportDocumentId });
    } else {
      const counter = await Counter.findOneAndUpdate(
        { companyId, sequenceKey: `DOC_VER_${reportDocumentId}` },
        { $inc: { seq: 1 } },
        { upsert: true, new: true }
      ).exec();
      const nextVer = counter.seq;
      const storageKey = buildDocumentStorageKey({
        companyId,
        documentId: String(reportDocumentId),
        versionNumber: nextVer,
        storedFileName
      });

      await storage.upload({
        storageKey,
        buffer: pdfBuffer,
        contentType: 'application/pdf'
      });

      await runInTransaction(async (session) => {
        await documentVersionRepository.markPreviousVersionsNotLatest(
          companyId,
          reportDocumentId,
          nextVer,
          session
        );
        await documentVersionRepository.create(
          {
            companyId,
            documentId: reportDocumentId,
            versionNumber: nextVer,
            originalFileName,
            storedFileName,
            fileExtension: 'pdf',
            mimeType: 'application/pdf',
            fileSize: pdfBuffer.length,
            checksumSHA256,
            storageProvider: storage.name,
            storageBucket: storage.bucket,
            storageKey,
            status: DOCUMENT_VERSION_STATUS.AVAILABLE,
            malwareScan: {
              status: MALWARE_SCAN_STATUS.CLEAN,
              provider: 'internal-pdf-renderer',
              scannedAt: new Date(),
              details: 'Generated internally by ExportMate PDF renderer'
            },
            isLatestVersion: true,
            uploadedBy: userId,
            changeDescription: `Updated validation report for ${run.validationNumber}`
          },
          session
        );
        await documentRepository.updateByIdForCompany(
          reportDocumentId,
          companyId,
          {
            originalFileName,
            storedFileName,
            fileSize: pdfBuffer.length,
            checksumSHA256,
            storageKey,
            versionNumber: nextVer,
            updatedBy: userId
          },
          { session }
        );
      });
    }

    const download = await documentService.generateDownloadUrl({
      companyId,
      documentId: reportDocumentId,
      userId,
      requestMeta
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.VALIDATION_REPORT_DOWNLOADED,
      resourceType: 'ValidationRun',
      resourceId: run._id,
      metadata: {
        ...requestMeta,
        validationNumber: run.validationNumber,
        reportDocumentId: String(reportDocumentId)
      }
    });

    return {
      format: 'pdf',
      validationNumber: run.validationNumber,
      reportDocumentId: String(reportDocumentId),
      ...download
    };
  }

  async getEntityHistory({ companyId, entityType, entityId, query }) {
    const { page, limit } = parsePagination(query);
    return validationRunRepository.findEntityHistory(companyId, entityType, entityId, {
      page,
      limit
    });
  }

  // ── Rules Management ───────────────────────────────────────────────────────
  async listRules({ companyId, query = {} }) {
    const customRules = await validationRuleRepository.findEffectiveForCompany(companyId, {
      comparisonPair: query.comparisonPair || null,
      includeDisabled: true
    });

    const merged = new Map();
    for (const r of BUILTIN_VALIDATION_RULES) {
      merged.set(r.ruleId, { ...r, companyId: null, isSystemDefault: true, isEnabled: true });
    }
    for (const cr of customRules) {
      const plain = cr.toObject();
      const base = merged.get(plain.ruleId);
      merged.set(plain.ruleId, base ? { ...base, ...plain } : plain);
    }

    let rules = [...merged.values()];
    if (query.comparisonPair) {
      rules = rules.filter((r) => r.comparisonPair === query.comparisonPair);
    }
    if (query.isEnabled === 'true') {
      rules = rules.filter((r) => r.isEnabled !== false);
    } else if (query.isEnabled === 'false') {
      rules = rules.filter((r) => r.isEnabled === false);
    }

    return rules;
  }

  async getRuleById({ companyId, ruleId }) {
    const upper = String(ruleId).toUpperCase();
    const dbRule = await validationRuleRepository.findByRuleIdForCompany(companyId, upper);
    const builtin = BUILTIN_VALIDATION_RULES.find((r) => r.ruleId === upper);

    if (!dbRule && !builtin) {
      throw ApiError.notFound('Validation rule not found', 'VALIDATION_RULE_NOT_FOUND');
    }

    if (dbRule && builtin) {
      return { ...builtin, ...dbRule.toObject() };
    }
    return dbRule ? dbRule.toObject() : { ...builtin, companyId: null, isSystemDefault: true, isEnabled: true };
  }

  async createRule({ companyId, userId, payload, requestMeta = {} }) {
    const ruleId = String(payload.ruleId).toUpperCase();
    const existing = await validationRuleRepository.findOne({
      companyId,
      ruleId,
      ruleVersion: payload.ruleVersion || '1.0.0'
    });
    if (existing) {
      throw ApiError.conflict(
        `Validation rule ${ruleId} v${payload.ruleVersion || '1.0.0'} already exists for this company`,
        'DUPLICATE_VALIDATION_RULE'
      );
    }

    const created = await validationRuleRepository.create({
      ...payload,
      ruleId,
      companyId,
      isSystemDefault: false,
      createdBy: userId,
      updatedBy: userId
    });

    await staleValidationService.markStaleForCompanyRules({
      companyId,
      reason: `Validation rule ${ruleId} created`
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.VALIDATION_RULE_CREATED,
      resourceType: 'ValidationRule',
      resourceId: created._id,
      metadata: { ...requestMeta, ruleId: created.ruleId, ruleVersion: created.ruleVersion }
    });

    return created;
  }

  async updateRule({ companyId, ruleId, userId, payload, requestMeta = {} }) {
    const upper = String(ruleId).toUpperCase();
    const existingCompanyRule = await validationRuleRepository.findOne({ companyId, ruleId: upper });
    const builtin = BUILTIN_VALIDATION_RULES.find((r) => r.ruleId === upper);

    if (!existingCompanyRule && !builtin) {
      throw ApiError.notFound('Validation rule not found', 'VALIDATION_RULE_NOT_FOUND');
    }

    let updated;
    if (existingCompanyRule) {
      updated = await validationRuleRepository.updateById(existingCompanyRule._id, {
        ...payload,
        updatedBy: userId
      });
    } else {
      // Fork builtin rule cleanly as a company-specific override without mutating global baseline
      updated = await validationRuleRepository.create({
        ...builtin,
        ...payload,
        companyId,
        ruleId: upper,
        isSystemDefault: false,
        createdBy: userId,
        updatedBy: userId
      });
    }

    await staleValidationService.markStaleForCompanyRules({
      companyId,
      reason: `Validation rule ${upper} updated`
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.VALIDATION_RULE_UPDATED,
      resourceType: 'ValidationRule',
      resourceId: updated._id,
      metadata: { ...requestMeta, ruleId: upper }
    });

    return updated;
  }

  async disableRule({ companyId, ruleId, userId, requestMeta = {} }) {
    const updated = await this.updateRule({
      companyId,
      ruleId,
      userId,
      payload: { isEnabled: false },
      requestMeta
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.VALIDATION_RULE_DISABLED,
      resourceType: 'ValidationRule',
      resourceId: updated._id,
      metadata: { ...requestMeta, ruleId: updated.ruleId }
    });

    return updated;
  }
}

export const validationService = new ValidationService();
