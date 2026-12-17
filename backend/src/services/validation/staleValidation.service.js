import { logger } from '../../config/logger.js';
import { validationRunRepository } from '../../repositories/validationRun.repository.js';

class StaleValidationService {
  async markStaleForEntity({ companyId, entityType, entityId, reason }) {
    try {
      const count = await validationRunRepository.markStaleByEntity({
        companyId,
        entityType,
        entityId,
        reason
      });
      if (count > 0) {
        logger.debug(
          { companyId: String(companyId), entityType, entityId: String(entityId), count, reason },
          'Marked prior validation runs stale'
        );
      }
      return count;
    } catch (err) {
      logger.warn(
        { companyId: String(companyId), entityType, entityId: String(entityId), err: err.message },
        'Non-fatal failure marking validation runs stale'
      );
      return 0;
    }
  }

  async markStaleForCompanyRules({ companyId, reason }) {
    try {
      return await validationRunRepository.markAllActiveRunsStaleForCompany({ companyId, reason });
    } catch (err) {
      logger.warn({ companyId: String(companyId), err: err.message }, 'Non-fatal stale-mark failure');
      return 0;
    }
  }
}

export const staleValidationService = new StaleValidationService();
