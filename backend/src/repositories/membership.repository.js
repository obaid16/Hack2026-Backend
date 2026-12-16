import { BaseRepository } from './base.repository.js';
import { Membership } from '../models/Membership.js';
import { COMPANY_ROLES } from '../constants/roles.js';
import { MEMBERSHIP_STATUS } from '../constants/statuses.js';

class MembershipRepository extends BaseRepository {
  constructor() {
    super(Membership, { supportsSoftDelete: true });
  }

  async findByUserAndCompany(userId, companyId, { session = null } = {}) {
    return this.findOne({ userId, companyId }, { session });
  }

  async findActiveByUserAndCompany(userId, companyId) {
    return this.findOne({
      userId,
      companyId,
      status: MEMBERSHIP_STATUS.ACTIVE
    });
  }

  async findUserMemberships(userId) {
    return this.model
      .find(this._withActiveFilter({ userId }))
      .populate('companyId', 'companyName country status logo settings')
      .sort({ createdAt: -1 })
      .exec();
  }

  async countActiveOwners(companyId, session = null) {
    const query = this.model.countDocuments(
      this._withActiveFilter({
        companyId,
        role: COMPANY_ROLES.COMPANY_OWNER,
        status: MEMBERSHIP_STATUS.ACTIVE
      })
    );
    if (session) query.session(session);
    return query.exec();
  }
}

export const membershipRepository = new MembershipRepository();
