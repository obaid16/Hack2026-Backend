import { BaseRepository } from './base.repository.js';
import { ValidationRun } from '../models/ValidationRun.js';
import { VALIDATION_RUN_STATUS } from '../constants/validations.js';

class ValidationRunRepository extends BaseRepository {
  constructor() {
    super(ValidationRun, { supportsSoftDelete: true });
  }

  async findByIdempotencyKey(companyId, idempotencyKey) {
    if (!idempotencyKey) return null;
    return this.findOneForCompany(companyId, { idempotencyKey });
  }

  async markStaleByEntity({ companyId, entityType, entityId, reason }) {
    const filter = {
      companyId,
      deletedAt: null,
      status: {
        $in: [
          VALIDATION_RUN_STATUS.COMPLETED,
          VALIDATION_RUN_STATUS.COMPLETED_WITH_ISSUES
        ]
      },
      $or: [
        { sourceEntityType: entityType, sourceEntityId: entityId },
        { 'relatedEntities.entityId': entityId },
        { 'sourceSnapshots.entityId': String(entityId) },
        { 'sourceDocumentVersions.entityId': String(entityId) },
        { 'sourceDocumentVersions.documentId': String(entityId) }
      ]
    };

    const res = await this.model
      .updateMany(filter, {
        $set: {
          isStale: true,
          staleReason: reason,
          staleMarkedAt: new Date()
        }
      })
      .exec();

    return res.modifiedCount || 0;
  }

  async markAllActiveRunsStaleForCompany({ companyId, reason }) {
    const res = await this.model
      .updateMany(
        {
          companyId,
          deletedAt: null,
          status: {
            $in: [
              VALIDATION_RUN_STATUS.COMPLETED,
              VALIDATION_RUN_STATUS.COMPLETED_WITH_ISSUES
            ]
          }
        },
        {
          $set: {
            isStale: true,
            staleReason: reason,
            staleMarkedAt: new Date()
          }
        }
      )
      .exec();
    return res.modifiedCount || 0;
  }

  async findEntityHistory(companyId, entityType, entityId, { page = 1, limit = 20 } = {}) {
    return this.findPaginated({
      filter: {
        companyId,
        $or: [
          { sourceEntityType: entityType, sourceEntityId: entityId },
          { 'relatedEntities.entityType': entityType, 'relatedEntities.entityId': entityId }
        ]
      },
      page,
      limit,
      sort: { createdAt: -1 }
    });
  }
}

export const validationRunRepository = new ValidationRunRepository();
