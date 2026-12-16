import { Shipment } from '../models/Shipment.js';
import { BaseRepository } from './base.repository.js';

class ShipmentRepository extends BaseRepository {
  constructor() {
    super(Shipment, { supportsSoftDelete: true });
  }
}

export const shipmentRepository = new ShipmentRepository();
