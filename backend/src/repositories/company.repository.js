import { BaseRepository } from './base.repository.js';
import { Company } from '../models/Company.js';

class CompanyRepository extends BaseRepository {
  constructor() {
    super(Company, { supportsSoftDelete: true });
  }
}

export const companyRepository = new CompanyRepository();
