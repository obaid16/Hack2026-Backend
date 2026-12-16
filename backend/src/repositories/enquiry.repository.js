import { Enquiry } from '../models/Enquiry.js';
import { BaseRepository } from './base.repository.js';

class EnquiryRepository extends BaseRepository {
  constructor() {
    super(Enquiry, { supportsSoftDelete: true });
  }
}

export const enquiryRepository = new EnquiryRepository();
