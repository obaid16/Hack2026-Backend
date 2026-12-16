import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { TRIGGER_TO_DOMAIN_EVENT } from '../../constants/automation.js';
import { AUTOMATION_QUEUES, enqueueAutomationJob } from '../../jobs/automation.jobs.js';
import { Enquiry } from '../../models/Enquiry.js';
import { Workflow } from '../../models/Workflow.js';
import { WorkflowExecution } from '../../models/WorkflowExecution.js';
import { WorkflowExecutionStep } from '../../models/WorkflowExecutionStep.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';
import { communicationService } from './communication.service.js';
import { logisticsService } from './logistics.service.js';
import { notificationService } from './notification.service.js';

export function getNestedValue(obj, fieldPath) {
  if (!obj || !fieldPath) return undefined;
  const parts = String(fieldPath).split('.').filter(Boolean);
  let cur = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

export function evaluateSingleCondition(condition, context) {
  const actual = getNestedValue(context, condition.field);
  const expected = condition.value;

  switch (condition.operator) {
    case 'eq':
      return actual === expected;
    case 'neq':
      return actual !== expected;
    case 'gt':
      return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case 'gte':
      return typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
    case 'lt':
      return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
    case 'lte':
      return typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
    case 'in':
      return Array.isArray(expected) && expected.includes(actual);
    case 'contains':
      if (Array.isArray(actual)) return actual.includes(expected);
      if (typeof actual === 'string') return actual.toLowerCase().includes(String(expected || '').toLowerCase());
      return false;
    default:
      return false;
  }
}

export function evaluateConditions(conditions = [], context = {}) {
  const details = conditions.map((c) => {
    const matched = evaluateSingleCondition(c, context);
    return {
      field: c.field,
      operator: c.operator,
      expected: c.value,
      actual: getNestedValue(context, c.field),
      matched
    };
  });
  return {
    passed: details.every((d) => d.matched),
    details
  };
}

class WorkflowService {
  async listWorkflows({ companyId, query = {} }) {
    const { page, limit, skip } = parsePagination(query);
    const filter = { companyId };
    if (query.status) filter.status = query.status;
    if (query.trigger) filter.trigger = query.trigger;

    const [items, total] = await Promise.all([
      Workflow.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      Workflow.countDocuments(filter)
    ]);

    return {
      items,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    };
  }

  async createWorkflow({ companyId, userId, payload, requestMeta = {} }) {
    const workflowKey = String(
      payload.workflowKey || `WF_${payload.trigger}_${Date.now()}`
    ).toUpperCase();

    const latest = await Workflow.findOne({ companyId, workflowKey }).sort({ version: -1 }).exec();
    const version = latest ? latest.version + 1 : 1;

    const policy = payload.executionPolicy || {};
    const workflow = await Workflow.create({
      companyId,
      workflowKey,
      name: payload.name,
      description: payload.description || '',
      trigger: payload.trigger,
      conditions: payload.conditions || [],
      actions: payload.actions,
      executionPolicy: {
        preAuthorizedBy: policy.preAuthorized ? userId : policy.preAuthorizedBy || null,
        maxExecutionsPerHour: policy.maxExecutionsPerHour ?? 60,
        maxChainDepth: policy.maxChainDepth ?? 2,
        eligibleRecipientEmails: policy.eligibleRecipientEmails || []
      },
      status: 'DRAFT',
      version,
      createdBy: userId,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.WORKFLOW_CREATED,
      resourceType: 'Workflow',
      resourceId: workflow._id,
      metadata: { ...requestMeta, trigger: workflow.trigger, version: workflow.version }
    });

    return workflow;
  }

  async getWorkflowById({ companyId, workflowId }) {
    const wf = await Workflow.findOne({ _id: workflowId, companyId }).exec();
    if (!wf) throw ApiError.notFound('Workflow not found', 'WORKFLOW_NOT_FOUND');
    return wf;
  }

  async updateWorkflow({ companyId, workflowId, userId, payload }) {
    const wf = await this.getWorkflowById({ companyId, workflowId });
    if (payload.name !== undefined) wf.name = payload.name;
    if (payload.description !== undefined) wf.description = payload.description;
    if (payload.conditions !== undefined) wf.conditions = payload.conditions;
    if (payload.actions !== undefined) wf.actions = payload.actions;
    if (payload.executionPolicy !== undefined) {
      wf.executionPolicy = {
        ...wf.executionPolicy,
        ...payload.executionPolicy,
        preAuthorizedBy: payload.executionPolicy.preAuthorized
          ? userId
          : payload.executionPolicy.preAuthorizedBy ?? wf.executionPolicy?.preAuthorizedBy ?? null
      };
    }
    wf.updatedBy = userId;
    await wf.save();
    return wf;
  }

  async activateWorkflow({ companyId, workflowId, userId, requestMeta = {} }) {
    const wf = await this.getWorkflowById({ companyId, workflowId });
    wf.status = 'ACTIVE';
    wf.updatedBy = userId;
    if (!wf.executionPolicy?.preAuthorizedBy) {
      wf.executionPolicy = {
        ...wf.executionPolicy,
        preAuthorizedBy: userId
      };
    }
    await wf.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.WORKFLOW_ACTIVATED,
      resourceType: 'Workflow',
      resourceId: wf._id,
      metadata: { ...requestMeta, workflowKey: wf.workflowKey, version: wf.version }
    });

    return wf;
  }

  async pauseWorkflow({ companyId, workflowId, userId, requestMeta = {} }) {
    const wf = await this.getWorkflowById({ companyId, workflowId });
    wf.status = 'PAUSED';
    wf.updatedBy = userId;
    await wf.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.WORKFLOW_PAUSED,
      resourceType: 'Workflow',
      resourceId: wf._id,
      metadata: { ...requestMeta, workflowKey: wf.workflowKey }
    });

    return wf;
  }

  async testWorkflow({ companyId, workflowId, sampleContext = {} }) {
    const wf = await this.getWorkflowById({ companyId, workflowId });
    const evaluation = evaluateConditions(wf.conditions || [], sampleContext);
    return {
      workflowId: wf._id,
      workflowKey: wf.workflowKey,
      trigger: wf.trigger,
      dryRun: true,
      conditionsPassed: evaluation.passed,
      conditionDetails: evaluation.details,
      plannedActions: evaluation.passed ? wf.actions.map((a) => a.actionType) : []
    };
  }

  async executeWorkflow({
    companyId,
    workflowId,
    userId = null,
    triggerEventId = null,
    context = {},
    chainDepth = 0,
    asyncEnqueue = false
  }) {
    const wf = await this.getWorkflowById({ companyId, workflowId });
    if (wf.status !== 'ACTIVE') {
      throw ApiError.unprocessable('Only ACTIVE workflows can be executed', 'WORKFLOW_NOT_ACTIVE');
    }

    const maxDepth = Number(wf.executionPolicy?.maxChainDepth ?? 2);
    if (chainDepth > maxDepth) {
      throw ApiError.unprocessable(
        `Workflow loop prevention triggered (chainDepth ${chainDepth} exceeds limit ${maxDepth})`,
        'WORKFLOW_LOOP_PREVENTED'
      );
    }

    const oneHourAgo = new Date(Date.now() - 3600 * 1000);
    const recentRuns = await WorkflowExecution.countDocuments({
      companyId,
      workflowId: wf._id,
      createdAt: { $gte: oneHourAgo }
    });
    const maxPerHour = Number(wf.executionPolicy?.maxExecutionsPerHour ?? 60);
    if (recentRuns >= maxPerHour) {
      throw ApiError.tooManyRequests(
        'Workflow hourly execution rate limit exceeded',
        'WORKFLOW_RATE_LIMITED'
      );
    }

    const effectiveTriggerEventId =
      triggerEventId || `manual:${wf._id}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

    const existing = await WorkflowExecution.findOne({
      companyId,
      workflowId: wf._id,
      triggerEventId: effectiveTriggerEventId
    }).exec();
    if (existing) {
      const steps = await WorkflowExecutionStep.find({ companyId, executionId: existing._id })
        .sort({ stepIndex: 1 })
        .exec();
      return { execution: existing, steps, duplicate: true };
    }

    const executionNumber = await generateBusinessNumber({ companyId, prefix: 'WFX' });
    const execution = await WorkflowExecution.create({
      companyId,
      workflowId: wf._id,
      workflowVersion: wf.version,
      triggerEventId: effectiveTriggerEventId,
      triggerType: wf.trigger,
      executionNumber,
      contextSnapshot: context,
      chainDepth,
      status: 'QUEUED',
      triggeredBy: userId
    });

    if (asyncEnqueue) {
      await enqueueAutomationJob({
        queueName: AUTOMATION_QUEUES.WORKFLOW_EXECUTION,
        jobName: 'run-workflow-execution',
        jobId: `wfx:${companyId}:${execution._id}`,
        payload: {
          companyId: String(companyId),
          executionId: String(execution._id),
          actorId: userId ? String(userId) : null
        }
      });
      return { execution, steps: [], duplicate: false };
    }

    return this.runExecutionById({ companyId, executionId: execution._id, actorId: userId });
  }

  async runExecutionById({ companyId, executionId, actorId = null }) {
    const execution = await WorkflowExecution.findOne({ _id: executionId, companyId }).exec();
    if (!execution) throw ApiError.notFound('Workflow execution not found', 'WORKFLOW_EXECUTION_NOT_FOUND');

    if (execution.status === 'CANCELLED' || execution.status === 'COMPLETED') {
      const steps = await WorkflowExecutionStep.find({ companyId, executionId: execution._id })
        .sort({ stepIndex: 1 })
        .exec();
      return { execution, steps };
    }

    const wf = await this.getWorkflowById({ companyId, workflowId: execution.workflowId });
    execution.status = 'RUNNING';
    execution.startedAt = new Date();
    await execution.save();

    const evalResult = evaluateConditions(wf.conditions || [], execution.contextSnapshot || {});
    if (!evalResult.passed) {
      execution.status = 'SKIPPED_CONDITION';
      execution.completedAt = new Date();
      await execution.save();
      return { execution, steps: [], conditionDetails: evalResult.details };
    }

    const steps = [];
    let hasErrors = false;

    for (let i = 0; i < (wf.actions || []).length; i += 1) {
      // Re-check cancellation before every action step
      const freshExec = await WorkflowExecution.findById(execution._id).select('status').exec();
      if (freshExec?.status === 'CANCELLED') {
        break;
      }

      const action = wf.actions[i];
      let stepStatus = 'COMPLETED';
      let stepOutput = {};
      let errorMessage = '';

      try {
        const res = await this._executeAction({
          companyId,
          workflow: wf,
          action,
          context: execution.contextSnapshot || {},
          actorId: actorId || execution.triggeredBy || wf.createdBy
        });
        stepStatus = res.status || 'COMPLETED';
        stepOutput = res.output || {};
      } catch (err) {
        hasErrors = true;
        stepStatus = 'FAILED';
        errorMessage = err.message || 'Action execution failed';
      }

      const step = await WorkflowExecutionStep.create({
        companyId,
        executionId: execution._id,
        stepIndex: i,
        actionType: action.actionType,
        status: stepStatus,
        output: stepOutput,
        errorMessage,
        executedAt: new Date()
      });
      steps.push(step);
    }

    const finalCheck = await WorkflowExecution.findById(execution._id).exec();
    if (finalCheck && finalCheck.status !== 'CANCELLED') {
      finalCheck.status = hasErrors ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED';
      finalCheck.completedAt = new Date();
      await finalCheck.save();
      wf.lastExecutedAt = new Date();
      await wf.save();

      await auditService.record({
        companyId,
        userId: actorId || wf.createdBy,
        action: hasErrors ? AUDIT_ACTIONS.WORKFLOW_FAILED : AUDIT_ACTIONS.WORKFLOW_EXECUTED,
        resourceType: 'WorkflowExecution',
        resourceId: finalCheck._id,
        metadata: {
          workflowId: String(wf._id),
          executionNumber: finalCheck.executionNumber,
          status: finalCheck.status
        }
      });

      return { execution: finalCheck, steps };
    }

    return { execution: finalCheck || execution, steps };
  }

  async _executeAction({ companyId, workflow, action, context, actorId }) {
    const cfg = action.config || {};
    const targetUserId = cfg.userId || context.assignedTo || context.actorId || actorId || workflow.createdBy;

    switch (action.actionType) {
      case 'CREATE_NOTIFICATION': {
        const out = await notificationService.createNotification({
          companyId,
          userId: targetUserId,
          category: cfg.category || 'NEW_ENQUIRY',
          priority: cfg.priority || 'NORMAL',
          title: cfg.title || `Workflow alert: ${workflow.name}`,
          message: cfg.message || `Triggered by ${workflow.trigger}`,
          channel: cfg.channel || 'IN_APP',
          relatedEntityType: cfg.relatedEntityType || context.resourceType || '',
          relatedEntityId: cfg.relatedEntityId || context.resourceId || '',
          dedupKey: cfg.dedupKey ? `${cfg.dedupKey}:${context.resourceId || ''}` : '',
          actorId
        });
        return { status: 'COMPLETED', output: { skipped: out.skipped, notificationId: out.notification?._id } };
      }

      case 'CREATE_REMINDER':
      case 'CREATE_FOLLOW_UP_TASK': {
        const hours = Number(cfg.hoursFromNow ?? 24);
        const dueAt = cfg.dueAt ? new Date(cfg.dueAt) : new Date(Date.now() + hours * 3600 * 1000);
        const rem = await notificationService.createReminder({
          companyId,
          userId: targetUserId,
          payload: {
            reminderType: cfg.reminderType || 'GENERAL_FOLLOW_UP',
            title: cfg.title || `Follow-up: ${workflow.name}`,
            notes: cfg.notes || '',
            dueAt,
            relatedEntityType: cfg.relatedEntityType || context.resourceType || '',
            relatedEntityId: cfg.relatedEntityId || context.resourceId || '',
            dedupKey: cfg.dedupKey ? `${cfg.dedupKey}:${context.resourceId || ''}` : ''
          },
          actorId
        });
        return { status: 'COMPLETED', output: { reminderId: rem._id } };
      }

      case 'SEND_APPROVED_TEMPLATE': {
        const preAuth = workflow.executionPolicy?.preAuthorizedBy;
        if (action.requiresPreAuthorization && !preAuth) {
          return {
            status: 'SKIPPED_APPROVAL_REQUIRED',
            output: { reason: 'Workflow action requires explicit pre-authorization before external email send' }
          };
        }
        const to = cfg.recipientEmail || context.recipientEmail;
        if (!to) {
          return { status: 'SKIPPED_APPROVAL_REQUIRED', output: { reason: 'Missing recipientEmail' } };
        }
        const allowList = workflow.executionPolicy?.eligibleRecipientEmails || [];
        if (allowList.length > 0 && !allowList.includes(to)) {
          return {
            status: 'SKIPPED_APPROVAL_REQUIRED',
            output: { reason: 'Recipient email is not on workflow pre-authorized recipient list' }
          };
        }
        const log = await communicationService.sendCommunication({
          companyId,
          userId: preAuth || actorId,
          payload: {
            recipientEmail: to,
            recipientType: cfg.recipientType || 'BUYER',
            recipientName: cfg.recipientName || '',
            templateId: cfg.templateId,
            subject: cfg.subject,
            body: cfg.body,
            variables: { ...context, ...(cfg.variables || {}) },
            relatedEntityType: cfg.relatedEntityType || context.resourceType || '',
            relatedEntityId: cfg.relatedEntityId || context.resourceId || '',
            approvalGranted: Boolean(preAuth)
          }
        });
        return { status: 'COMPLETED', output: { communicationLogId: log._id, status: log.status } };
      }

      case 'ASSIGN_RECORD': {
        if ((context.resourceType === 'Enquiry' || cfg.entityType === 'Enquiry') && cfg.assignedTo) {
          const enq = await Enquiry.findOne({
            _id: cfg.entityId || context.resourceId,
            companyId,
            deletedAt: null
          }).exec();
          if (enq) {
            enq.assignedTo = cfg.assignedTo;
            await enq.save();
            return { status: 'COMPLETED', output: { enquiryId: enq._id, assignedTo: cfg.assignedTo } };
          }
        }
        return { status: 'COMPLETED', output: { note: 'No matching assignable record updated' } };
      }

      case 'TRIGGER_SHIPMENT_SYNC': {
        const trackingId = cfg.trackingId || context.trackingId;
        if (!trackingId) {
          return { status: 'COMPLETED', output: { note: 'No trackingId provided' } };
        }
        const res = await logisticsService.syncTracking({ companyId, trackingId, userId: actorId });
        return { status: 'COMPLETED', output: { syncedCount: res.syncedCount } };
      }

      default:
        return {
          status: 'SKIPPED_APPROVAL_REQUIRED',
          output: { reason: `Action ${action.actionType} queued for operator confirmation` }
        };
    }
  }

  async listExecutions({ companyId, workflowId = null, query = {} }) {
    const { page, limit, skip } = parsePagination(query);
    const filter = { companyId };
    if (workflowId) filter.workflowId = workflowId;
    if (query.status) filter.status = query.status;

    const [items, total] = await Promise.all([
      WorkflowExecution.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      WorkflowExecution.countDocuments(filter)
    ]);

    return {
      items,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    };
  }

  async cancelExecution({ companyId, executionId }) {
    const execDoc = await WorkflowExecution.findOne({ _id: executionId, companyId }).exec();
    if (!execDoc) throw ApiError.notFound('Workflow execution not found', 'WORKFLOW_EXECUTION_NOT_FOUND');

    if (!['QUEUED', 'RUNNING'].includes(execDoc.status)) {
      throw ApiError.unprocessable(
        `Cannot cancel workflow execution in status ${execDoc.status}`,
        'WORKFLOW_EXECUTION_FINAL'
      );
    }
    execDoc.status = 'CANCELLED';
    execDoc.completedAt = new Date();
    await execDoc.save();
    return execDoc;
  }

  async handleDomainEvent(triggerEvent) {
    const matchingTriggers = Object.entries(TRIGGER_TO_DOMAIN_EVENT)
      .filter(([, evType]) => evType === triggerEvent.eventType)
      .map(([trigger]) => trigger);

    if (matchingTriggers.length === 0) return [];

    const activeWorkflows = await Workflow.find({
      companyId: triggerEvent.companyId,
      status: 'ACTIVE',
      trigger: { $in: matchingTriggers }
    }).exec();

    const executions = [];
    for (const wf of activeWorkflows) {
      const maxDepth = Number(wf.executionPolicy?.maxChainDepth ?? 2);
      if ((triggerEvent.chainDepth || 0) > maxDepth) {
        continue;
      }

      const res = await this.executeWorkflow({
        companyId: triggerEvent.companyId,
        workflowId: wf._id,
        userId: triggerEvent.actorId || wf.createdBy,
        triggerEventId: triggerEvent.eventId,
        context: {
          ...(triggerEvent.payload || {}),
          eventType: triggerEvent.eventType,
          resourceType: triggerEvent.resourceType,
          resourceId: triggerEvent.resourceId,
          actorId: triggerEvent.actorId ? String(triggerEvent.actorId) : null
        },
        chainDepth: (triggerEvent.chainDepth || 0) + 1,
        asyncEnqueue: true
      });
      executions.push(res.execution);
    }

    return executions;
  }
}

export const workflowService = new WorkflowService();
