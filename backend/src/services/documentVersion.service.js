import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { env } from '../config/environment.js';
import {
  DOCUMENT_STATUS,
  DOCUMENT_VERSION_STATUS
} from '../constants/documentStatuses.js';
import { Counter } from '../models/Counter.js';
import { documentRepository } from '../repositories/document.repository.js';
import { documentVersionRepository } from '../repositories/documentVersion.repository.js';
import { ApiError } from '../utils/ApiError.js';
import {
  buildDocumentStorageKey,
  validateAndSanitizeFilename
} from '../utils/fileSecurity.js';
import { runInTransaction } from '../utils/transaction.js';
import { auditService } from './audit.service.js';
import { getStorageProvider } from './storage/storage.factory.js';

class DocumentVersionService {
  /**
   * Atomically allocates the next sequential version number for a document.
   */
  async allocateNextVersionNumber(companyId, documentId, currentVersionNumber = 1, session = null) {
    const sequenceKey = `DOC_VER_${documentId}`;

    // Ensure counter is seeded at least at currentVersionNumber before incrementing
    await Counter.findOneAndUpdate(
      { companyId, sequenceKey },
      { $setOnInsert: { seq: currentVersionNumber } },
      { upsert: true, new: true, ...(session ? { session } : {}) }
    ).exec();

    const updated = await Counter.findOneAndUpdate(
      { companyId, sequenceKey },
      { $inc: { seq: 1 } },
      { new: true, ...(session ? { session } : {}) }
    ).exec();

    return updated.seq;
  }

  async listVersions({ companyId, documentId }) {
    const doc = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!doc) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }
    return documentVersionRepository.findVersionsByDocument(companyId, documentId);
  }

  /**
   * Creates an immutable new pending version for an existing document without overwriting prior versions.
   */
  async createNewVersionIntent({ companyId, documentId, userId, payload, requestMeta = {} }) {
    const doc = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!doc || doc.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    if (doc.status === DOCUMENT_STATUS.QUARANTINED) {
      throw ApiError.unprocessable(
        'Cannot upload a new version for a quarantined document',
        'DOCUMENT_QUARANTINED'
      );
    }

    if (payload.fileSize > env.maxDocumentSizeBytes) {
      throw ApiError.unprocessable(
        `File size exceeds maximum allowed limit of ${env.MAX_DOCUMENT_SIZE_MB} MB`,
        'FILE_TOO_LARGE'
      );
    }

    const fileMeta = validateAndSanitizeFilename(payload.originalFileName, payload.mimeType);
    const storage = getStorageProvider();

    const { versionDoc, nextVersion } = await runInTransaction(async (session) => {
      const nextVer = await this.allocateNextVersionNumber(
        companyId,
        documentId,
        doc.versionNumber,
        session
      );

      const storageKey = buildDocumentStorageKey({
        companyId,
        documentId,
        versionNumber: nextVer,
        storedFileName: fileMeta.storedFileName
      });

      const createdVersion = await documentVersionRepository.create(
        {
          companyId,
          documentId,
          versionNumber: nextVer,
          originalFileName: fileMeta.originalFileName,
          storedFileName: fileMeta.storedFileName,
          fileExtension: fileMeta.fileExtension,
          mimeType: fileMeta.mimeType,
          fileSize: payload.fileSize,
          storageProvider: storage.name,
          storageBucket: storage.bucket,
          storageKey,
          status: DOCUMENT_VERSION_STATUS.UPLOAD_PENDING,
          isLatestVersion: false,
          uploadedBy: userId,
          changeDescription: payload.changeDescription || `Version ${nextVer}`
        },
        session
      );

      await documentRepository.updateByIdForCompany(
        documentId,
        companyId,
        {
          updatedBy: userId,
          $push: {
            history: {
              action: 'VERSION_INTENT_CREATED',
              fromStatus: doc.status,
              toStatus: doc.status,
              versionNumber: nextVer,
              changedBy: userId,
              changedAt: new Date(),
              note: payload.changeDescription || `Prepared version ${nextVer}`
            }
          }
        },
        { session }
      );

      return { versionDoc: createdVersion, nextVersion: nextVer };
    });

    const upload = await storage.generateUploadUrl({
      storageKey: versionDoc.storageKey,
      contentType: fileMeta.mimeType,
      maxFileSize: payload.fileSize
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_VERSION_CREATED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        documentNumber: doc.documentNumber,
        versionNumber: nextVersion,
        fileExtension: fileMeta.fileExtension,
        fileSize: payload.fileSize
      }
    });

    return {
      document: doc,
      version: versionDoc,
      upload
    };
  }
}

export const documentVersionService = new DocumentVersionService();
