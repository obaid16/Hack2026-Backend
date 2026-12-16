import { ShipmentMilestone } from '../models/ShipmentMilestone.js';
import { BaseRepository } from './base.repository.js';

class ShipmentMilestoneRepository extends BaseRepository {
  constructor() {
    super(ShipmentMilestone, { supportsSoftDelete: false });
  }

  async findByShipmentForCompany(companyId, shipmentId) {
    return this.model
      .find({ companyId, shipmentId })
      .sort({ plannedDate: 1, createdAt: 1 })
      .exec();
  }
}

export const shipmentMilestoneRepository = new ShipmentMilestoneRepository();
