import { Supplier } from '../models/Supplier.js';
import { BaseRepository } from './base.repository.js';

class SupplierRepository extends BaseRepository {
  constructor() {
    super(Supplier, { supportsSoftDelete: true });
  }
}

export const supplierRepository = new SupplierRepository();
