import { DocumentAnalysis } from '../models/DocumentAnalysis.js';
import { BaseRepository } from './base.repository.js';

class DocumentAnalysisRepository extends BaseRepository {
  constructor() {
    super(DocumentAnalysis, { supportsSoftDelete: true });
  }
}

export const documentAnalysisRepository = new DocumentAnalysisRepository();
