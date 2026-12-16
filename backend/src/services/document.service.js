import mongoose from 'mongoose';
import { env } from '../config/environment.js';
import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { DOMAIN_EVENT_TYPES } from '../constants/automation.js';
import { publishDomainEvent } from '../events/domainEvents.js';
import { getCategoryMetadata } from '../constants/documentCategories.js';
import {
  DOCUMENT_DOWNLOADABLE_STATUSES,
  DOCUMENT_STATUS,
  DOCUMENT_STATUS_TRANSITIONS,
  DOCUMENT_VERSION_STATUS,
  MALWARE_SCAN_STATUS
} from '../constants/documentStatuses.js';
import { enqueueDocumentVerification, enqueueStorageCleanup } from '../jobs/document.jobs.js';
import { Counter } from '../models/Counter.js';
import { auditLogRepository } from '../repositories/auditLog.repository.js';
import { documentRepository } from '../repositories/document.repository.js';
import { documentVersionRepository } from '../repositories/documentVersion.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { verifyEntityInCompany } from '../utils/companyRefs.js';
import { buildSearchRegex } from '../utils/entityLookup.js';
import {
  buildDocumentStorageKey,
  computeSha256,
  inspectFileBuffer,
  validateAndSanitizeFilename
} from '../utils/fileSecurity.js';
import { generateBusinessNumber } from '../utils/numberGenerator.js';
import { parsePagination } from '../utils/pagination.js';
import { runInTransaction } from '../utils/transaction.js';
import { auditService } from './audit.service.js';
import { malwareScannerService } from './security/malwareScanner.service.js';
import { getStorageProvider } from './storage/storage.factory.js';
import { staleValidationService } from './validation/staleValidation.service.js';

class DocumentService {
  _formatDocumentResponse(doc) {
    const obj = typeof doc.toJSON === 'function' ? doc.toJSON() : { ...doc };
    const catMeta = getCategoryMetadata(obj.category);
    if (catMeta.officialDraftWarning) {
      obj.regulatoryNotice =
        'Draft or user-uploaded compliance records in ExportMate AI are not officially certified or government-issued unless verified by an issuing authority.';
    }
    return obj;
  }

  async createUploadIntent({ companyId, userId, payload, requestMeta = {} }) {
    if (payload.fileSize > env.maxDocumentSizeBytes) {
      throw ApiError.unprocessable(
        `File size exceeds maximum allowed limit of ${env.MAX_DOCUMENT_SIZE_MB} MB`,
        'FILE_TOO_LARGE'
      );
    }

    const fileMeta = validateAndSanitizeFilename(payload.originalFileName, payload.mimeType);

    // Verify primary entity and any relatedEntities strictly belong to companyId
    await verifyEntityInCompany(companyId, payload.entityType, payload.entityId);

    const uniqueRelated = [];
    const seen = new Set([`${payload.entityType}:${payload.entityId}`]);
    for (const rel of payload.relatedEntities || []) {
      const key = `${rel.entityType}:${rel.entityId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      await verifyEntityInCompany(companyId, rel.entityType, rel.entityId);
      uniqueRelated.push(rel);
    }

    if (payload.expectedChecksumSHA256 && !payload.allowDuplicate) {
      const existingDup = await documentRepository.findDuplicateByChecksum({
        companyId,
        checksumSHA256: payload.expectedChecksumSHA256.toLowerCase(),
        entityType: payload.entityType,
        entityId: payload.entityId
      });
      if (existingDup) {
        throw ApiError.conflict(
          `A document with identical SHA-256 checksum already exists for this ${payload.entityType} (${existingDup.documentNumber})`,
          'DUPLICATE_DOCUMENT_CHECKSUM'
        );
      }
    }

    const storage = getStorageProvider();
    const catMeta = getCategoryMetadata(payload.category);

    const { document, version } = await runInTransaction(async (session) => {
      const documentId = new mongoose.Types.ObjectId();
      const documentNumber = await generateBusinessNumber({
        companyId,
        prefix: 'DOC',
        session
      });
      const storageKey = buildDocumentStorageKey({
        companyId,
        documentId: String(documentId),
        versionNumber: 1,
        storedFileName: fileMeta.storedFileName
      });

      const createdDoc = await documentRepository.create(
        {
          _id: documentId,
          companyId,
          documentNumber,
          originalFileName: fileMeta.originalFileName,
          storedFileName: fileMeta.storedFileName,
          fileExtension: fileMeta.fileExtension,
          mimeType: fileMeta.mimeType,
          fileSize: payload.fileSize,
          checksumSHA256: null,
          storageProvider: storage.name,
          storageBucket: storage.bucket,
          storageKey,
          category: payload.category,
          categoryGroup: catMeta.group,
          documentTitle: payload.documentTitle || fileMeta.sanitizedOriginal,
          description: payload.description || '',
          entityType: payload.entityType,
          entityId: payload.entityId,
          relatedEntities: uniqueRelated,
          versionNumber: 1,
          isLatestVersion: true,
          status: DOCUMENT_STATUS.UPLOAD_PENDING,
          malwareScan: {
            status: MALWARE_SCAN_STATUS.PENDING,
            provider: malwareScannerService.getStatus().provider,
            scannedAt: null,
            details: 'Awaiting upload completion'
          },
          uploadedBy: userId,
          updatedBy: userId,
          expiryDate: payload.expiryDate || null,
          tags: payload.tags || [],
          metadata: payload.metadata || {},
          history: [
            {
              action: 'UPLOAD_INTENT_CREATED',
              fromStatus: null,
              toStatus: DOCUMENT_STATUS.UPLOAD_PENDING,
              versionNumber: 1,
              changedBy: userId,
              changedAt: new Date(),
              note: 'Upload intent initialized'
            }
          ]
        },
        session
      );

      const createdVer = await documentVersionRepository.create(
        {
          companyId,
          documentId: createdDoc._id,
          versionNumber: 1,
          originalFileName: fileMeta.originalFileName,
          storedFileName: fileMeta.storedFileName,
          fileExtension: fileMeta.fileExtension,
          mimeType: fileMeta.mimeType,
          fileSize: payload.fileSize,
          storageProvider: storage.name,
          storageBucket: storage.bucket,
          storageKey,
          status: DOCUMENT_VERSION_STATUS.UPLOAD_PENDING,
          malwareScan: {
            status: MALWARE_SCAN_STATUS.PENDING,
            provider: malwareScannerService.getStatus().provider,
            scannedAt: null,
            details: 'Awaiting upload completion'
          },
          isLatestVersion: true,
          uploadedBy: userId,
          changeDescription: 'Initial version'
        },
        session
      );

      // Initialize atomic version counter at 1
      await Counter.findOneAndUpdate(
        { companyId, sequenceKey: `DOC_VER_${createdDoc._id}` },
        { $setOnInsert: { seq: 1 } },
        { upsert: true, new: true, ...(session ? { session } : {}) }
      ).exec();

      return { document: createdDoc, version: createdVer };
    });

    const upload = await storage.generateUploadUrl({
      storageKey: document.storageKey,
      contentType: fileMeta.mimeType,
      maxFileSize: payload.fileSize
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_UPLOAD_INTENT_CREATED,
      resourceType: 'Document',
      resourceId: document._id,
      metadata: {
        ...requestMeta,
        documentNumber: document.documentNumber,
        category: document.category,
        entityType: document.entityType,
        entityId: String(document.entityId),
        fileExtension: document.fileExtension,
        fileSize: document.fileSize
      }
    });

    return {
      document: this._formatDocumentResponse(document),
      version,
      upload
    };
  }

  /**
   * Handles authenticated multipart upload directly to the pending version's backend-owned storage key.
   */
  async uploadContentMultipart({ companyId, documentId, userId, file, versionNumber = null }) {
    const doc = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!doc || doc.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const targetVerNum = versionNumber || doc.versionNumber;
    const versionDoc = await documentVersionRepository.findVersionForDocument(
      companyId,
      documentId,
      targetVerNum
    );

    if (!versionDoc) {
      throw ApiError.notFound('Document version not found', 'DOCUMENT_VERSION_NOT_FOUND');
    }

    if (versionDoc.status !== DOCUMENT_VERSION_STATUS.UPLOAD_PENDING) {
      throw ApiError.unprocessable(
        `Version ${targetVerNum} is not awaiting upload (current status: ${versionDoc.status})`,
        'VERSION_NOT_PENDING_UPLOAD'
      );
    }

    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw ApiError.unprocessable('File buffer is required', 'EMPTY_FILE');
    }

    if (file.buffer.length > env.maxDocumentSizeBytes) {
      throw ApiError.unprocessable(
        `File size exceeds maximum allowed limit of ${env.MAX_DOCUMENT_SIZE_MB} MB`,
        'FILE_TOO_LARGE'
      );
    }

    const storage = getStorageProvider();
    await storage.upload({
      storageKey: versionDoc.storageKey,
      buffer: file.buffer,
      contentType: versionDoc.mimeType
    });

    return {
      documentId: String(doc._id),
      versionNumber: targetVerNum,
      uploadedBytes: file.buffer.length,
      uploadedBy: userId
    };
  }

  /**
   * Verifies uploaded storage object metadata, file signature, SHA-256 checksum,
   * duplicate rules, and malware scan status before marking AVAILABLE.
   */
  async completeUpload({ companyId, documentId, userId, payload = {}, requestMeta = {} }) {
    const doc = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!doc || doc.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const targetVersion = payload.versionNumber || doc.versionNumber;
    const versionDoc = await documentVersionRepository.findVersionForDocument(
      companyId,
      documentId,
      targetVersion
    );

    if (!versionDoc) {
      throw ApiError.notFound('Document version not found', 'DOCUMENT_VERSION_NOT_FOUND');
    }

    if (versionDoc.status !== DOCUMENT_VERSION_STATUS.UPLOAD_PENDING) {
      throw ApiError.unprocessable(
        `Version ${targetVersion} upload has already been finalized (${versionDoc.status})`,
        'UPLOAD_ALREADY_FINALIZED'
      );
    }

    const storage = getStorageProvider();
    const exists = await storage.headObject(versionDoc.storageKey);
    if (!exists) {
      await auditService.record({
        companyId,
        userId,
        action: AUDIT_ACTIONS.DOCUMENT_UPLOAD_FAILED,
        resourceType: 'Document',
        resourceId: documentId,
        metadata: {
          ...requestMeta,
          versionNumber: targetVersion,
          reason: 'Storage object not found during completion'
        }
      });
      throw ApiError.unprocessable(
        'Uploaded file was not found in private storage. Upload the file before completing.',
        'STORAGE_OBJECT_MISSING'
      );
    }

    const objectMeta = await storage.getObjectMetadata(versionDoc.storageKey);
    if (objectMeta.contentLength <= 0 || objectMeta.contentLength > env.maxDocumentSizeBytes) {
      await this._failVersionUpload({
        companyId,
        documentId,
        doc,
        versionDoc,
        userId,
        reason: `Invalid stored object size (${objectMeta.contentLength} bytes)`,
        requestMeta
      });
      throw ApiError.unprocessable(
        'Stored file size is empty or exceeds maximum allowed size',
        'INVALID_STORED_FILE_SIZE'
      );
    }

    const buffer = await storage.getObjectBuffer(versionDoc.storageKey);

    let verifiedMimeType;
    try {
      verifiedMimeType = inspectFileBuffer(buffer, versionDoc.fileExtension);
    } catch (err) {
      await storage.delete(versionDoc.storageKey).catch(() => {});
      await this._failVersionUpload({
        companyId,
        documentId,
        doc,
        versionDoc,
        userId,
        reason: err.message,
        requestMeta
      });
      throw err;
    }

    const checksumSHA256 = computeSha256(buffer);

    if (
      payload.expectedChecksumSHA256 &&
      payload.expectedChecksumSHA256.toLowerCase() !== checksumSHA256
    ) {
      await storage.delete(versionDoc.storageKey).catch(() => {});
      await this._failVersionUpload({
        companyId,
        documentId,
        doc,
        versionDoc,
        userId,
        reason: 'Checksum mismatch against expectedChecksumSHA256',
        requestMeta
      });
      throw ApiError.unprocessable(
        'Uploaded file checksum does not match expectedChecksumSHA256',
        'CHECKSUM_MISMATCH'
      );
    }

    if (!payload.allowDuplicate) {
      const duplicate = await documentRepository.findDuplicateByChecksum({
        companyId,
        checksumSHA256,
        entityType: doc.entityType,
        entityId: doc.entityId,
        excludeDocumentId: doc._id
      });
      if (duplicate) {
        await storage.delete(versionDoc.storageKey).catch(() => {});
        await this._failVersionUpload({
          companyId,
          documentId,
          doc,
          versionDoc,
          userId,
          reason: `Duplicate checksum matching ${duplicate.documentNumber}`,
          requestMeta
        });
        throw ApiError.conflict(
          `Duplicate file detected: identical checksum already exists on document ${duplicate.documentNumber}`,
          'DUPLICATE_DOCUMENT_CHECKSUM'
        );
      }
    }

    const scanResult = await malwareScannerService.scan(buffer, {
      fileName: versionDoc.originalFileName,
      mimeType: verifiedMimeType,
      checksumSHA256
    });

    const isInfected = scanResult.status === MALWARE_SCAN_STATUS.INFECTED;
    const isUnverifiedScan =
      Boolean(env.QUARANTINE_UNSCANNED_FILES) && scanResult.status !== MALWARE_SCAN_STATUS.CLEAN;
    const shouldQuarantine = isInfected || isUnverifiedScan;

    const finalVersionStatus = shouldQuarantine
      ? DOCUMENT_VERSION_STATUS.QUARANTINED
      : DOCUMENT_VERSION_STATUS.AVAILABLE;
    const finalDocStatus = shouldQuarantine ? DOCUMENT_STATUS.QUARANTINED : DOCUMENT_STATUS.AVAILABLE;

    const updatedDoc = await runInTransaction(async (session) => {
      await documentVersionRepository.markPreviousVersionsNotLatest(
        companyId,
        documentId,
        targetVersion,
        session
      );

      await documentVersionRepository.updateByIdForCompany(
        versionDoc._id,
        companyId,
        {
          fileSize: objectMeta.contentLength,
          mimeType: verifiedMimeType,
          checksumSHA256,
          status: finalVersionStatus,
          malwareScan: scanResult,
          isLatestVersion: true
        },
        { session }
      );

      const docUpdate = {
        originalFileName: versionDoc.originalFileName,
        storedFileName: versionDoc.storedFileName,
        fileExtension: versionDoc.fileExtension,
        mimeType: verifiedMimeType,
        fileSize: objectMeta.contentLength,
        checksumSHA256,
        storageProvider: versionDoc.storageProvider,
        storageBucket: versionDoc.storageBucket,
        storageKey: versionDoc.storageKey,
        versionNumber: targetVersion,
        isLatestVersion: true,
        status: finalDocStatus,
        malwareScan: scanResult,
        updatedBy: userId,
        $push: {
          history: {
            action: shouldQuarantine ? 'QUARANTINED' : 'UPLOAD_COMPLETED',
            fromStatus: doc.status,
            toStatus: finalDocStatus,
            versionNumber: targetVersion,
            changedBy: userId,
            changedAt: new Date(),
            note: isInfected
              ? 'File quarantined by malware scanner'
              : isUnverifiedScan
                ? `File quarantined (${scanResult.status}) by strict unscanned quarantine policy`
                : `Verified v${targetVersion} (${objectMeta.contentLength} bytes)`
          }
        }
      };

      return documentRepository.updateByIdForCompany(documentId, companyId, docUpdate, { session });
    });

    const queueResult = await enqueueDocumentVerification({
      companyId,
      documentId: String(documentId),
      versionNumber: targetVersion
    });

    await auditService.record({
      companyId,
      userId,
      action: shouldQuarantine ? AUDIT_ACTIONS.DOCUMENT_UPLOAD_FAILED : AUDIT_ACTIONS.DOCUMENT_UPLOADED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        documentNumber: doc.documentNumber,
        versionNumber: targetVersion,
        checksumSHA256,
        fileSize: objectMeta.contentLength,
        malwareScanStatus: scanResult.status,
        quarantinedReason: isInfected
          ? 'INFECTED'
          : isUnverifiedScan
            ? `UNSCANNED_${scanResult.status}`
            : null,
        queueMode: queueResult.mode
      }
    });

    if (shouldQuarantine) {
      throw ApiError.unprocessable(
        isInfected
          ? 'Uploaded file failed security scan and has been quarantined'
          : 'Uploaded file could not be verified malware-free and has been quarantined',
        'DOCUMENT_QUARANTINED'
      );
    }

    await staleValidationService.markStaleForEntity({
      companyId,
      entityType: updatedDoc.entityType,
      entityId: updatedDoc.entityId,
      reason: `Document ${updatedDoc.documentNumber} v${targetVersion} uploaded`
    });

    await publishDomainEvent({
      companyId,
      eventType: DOMAIN_EVENT_TYPES.DOCUMENT_UPLOADED,
      resourceType: 'Document',
      resourceId: updatedDoc._id,
      actorId: userId,
      payload: {
        documentNumber: updatedDoc.documentNumber,
        category: updatedDoc.category,
        entityType: updatedDoc.entityType,
        entityId: String(updatedDoc.entityId || ''),
        versionNumber: targetVersion
      },
      idempotencyKey: `document.uploaded:${updatedDoc._id}:v${targetVersion}`
    });

    return {
      document: this._formatDocumentResponse(updatedDoc),
      verificationQueue: queueResult
    };
  }

  async _failVersionUpload({
    companyId,
    documentId,
    doc,
    versionDoc,
    userId,
    reason,
    requestMeta
  }) {
    await documentVersionRepository.updateByIdForCompany(versionDoc._id, companyId, {
      status: DOCUMENT_VERSION_STATUS.FAILED
    });

    // Only set parent document to FAILED if v1 failed; preserve prior AVAILABLE doc for v2+ failures
    const docUpdate = {
      updatedBy: userId,
      $push: {
        history: {
          action: 'UPLOAD_FAILED',
          fromStatus: doc.status,
          toStatus: doc.versionNumber === 1 && versionDoc.versionNumber === 1
            ? DOCUMENT_STATUS.FAILED
            : doc.status,
          versionNumber: versionDoc.versionNumber,
          changedBy: userId,
          changedAt: new Date(),
          note: reason
        }
      }
    };
    if (doc.versionNumber === 1 && versionDoc.versionNumber === 1) {
      docUpdate.status = DOCUMENT_STATUS.FAILED;
    }

    await documentRepository.updateByIdForCompany(documentId, companyId, docUpdate);

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_UPLOAD_FAILED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        versionNumber: versionDoc.versionNumber,
        reason
      }
    });
  }

  async listDocuments({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = {};

    if (query.category) filter.category = query.category;
    if (query.entityType) filter.entityType = query.entityType;
    if (query.entityId) filter.entityId = query.entityId;
    if (query.status) {
      filter.status = query.status;
    } else {
      filter.status = { $ne: DOCUMENT_STATUS.DELETED };
    }
    if (query.uploadedBy) filter.uploadedBy = query.uploadedBy;
    if (query.fileExtension) filter.fileExtension = query.fileExtension.toLowerCase();
    if (query.tag) filter.tags = query.tag.trim();

    if (query.fromDate || query.toDate) {
      filter.createdAt = {};
      if (query.fromDate) filter.createdAt.$gte = new Date(query.fromDate);
      if (query.toDate) filter.createdAt.$lte = new Date(query.toDate);
    }

    if (query.search) {
      const regex = buildSearchRegex(query.search);
      filter.$or = [
        { documentNumber: regex },
        { documentTitle: regex },
        { originalFileName: regex },
        { description: regex },
        { tags: regex }
      ];
    }

    const allowedSortFields = new Set(['createdAt', 'updatedAt', 'documentTitle', 'fileSize', 'status']);
    const sortField = allowedSortFields.has(query.sortBy) ? query.sortBy : 'createdAt';
    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;

    const result = await documentRepository.findPaginatedForCompany(companyId, {
      filter,
      page,
      limit,
      sort: { [sortField]: sortOrder },
      populate: [
        { path: 'uploadedBy', select: 'name email' },
        { path: 'approvedBy', select: 'name email' }
      ]
    });

    return {
      items: result.items.map((d) => this._formatDocumentResponse(d)),
      meta: result.meta
    };
  }

  async getDocumentById({ companyId, documentId }) {
    const doc = await documentRepository.findByIdForCompany(documentId, companyId, {
      populate: [
        { path: 'uploadedBy', select: 'name email' },
        { path: 'approvedBy', select: 'name email' }
      ]
    });

    if (!doc || doc.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const versions = await documentVersionRepository.findVersionsByDocument(companyId, documentId);
    return {
      document: this._formatDocumentResponse(doc),
      versions
    };
  }

  async generateDownloadUrl({
    companyId,
    documentId,
    userId,
    versionNumber = null,
    requestMeta = {}
  }) {
    const doc = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!doc || doc.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    if (!DOCUMENT_DOWNLOADABLE_STATUSES.has(doc.status)) {
      throw ApiError.unprocessable(
        `Document in status ${doc.status} cannot be downloaded`,
        'DOCUMENT_NOT_DOWNLOADABLE'
      );
    }

    const targetVerNum = versionNumber || doc.versionNumber;
    const versionDoc = await documentVersionRepository.findVersionForDocument(
      companyId,
      documentId,
      targetVerNum
    );

    if (!versionDoc) {
      throw ApiError.notFound('Requested document version not found', 'DOCUMENT_VERSION_NOT_FOUND');
    }

    if (
      versionDoc.status === DOCUMENT_VERSION_STATUS.UPLOAD_PENDING ||
      versionDoc.status === DOCUMENT_VERSION_STATUS.FAILED ||
      versionDoc.status === DOCUMENT_VERSION_STATUS.QUARANTINED
    ) {
      throw ApiError.unprocessable(
        `Document version v${targetVerNum} is ${versionDoc.status} and cannot be downloaded`,
        'VERSION_NOT_DOWNLOADABLE'
      );
    }

    const storage = getStorageProvider();
    const exists = await storage.headObject(versionDoc.storageKey);
    if (!exists) {
      throw ApiError.notFound('Document binary object missing in storage', 'STORAGE_OBJECT_NOT_FOUND');
    }

    const download = await storage.generateDownloadUrl({
      storageKey: versionDoc.storageKey,
      fileName: versionDoc.originalFileName,
      contentType: versionDoc.mimeType
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_DOWNLOADED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        documentNumber: doc.documentNumber,
        versionNumber: targetVerNum
      }
    });

    return {
      documentId: String(doc._id),
      documentNumber: doc.documentNumber,
      versionNumber: targetVerNum,
      originalFileName: versionDoc.originalFileName,
      mimeType: versionDoc.mimeType,
      fileSize: versionDoc.fileSize,
      ...download
    };
  }

  async updateDocument({ companyId, documentId, userId, updates, requestMeta = {} }) {
    const existing = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!existing || existing.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const nextUpdates = { updatedBy: userId };
    const allowedFields = [
      'documentTitle',
      'description',
      'category',
      'expiryDate',
      'tags',
      'metadata'
    ];

    for (const f of allowedFields) {
      if (updates[f] !== undefined) nextUpdates[f] = updates[f];
    }

    if (updates.category) {
      nextUpdates.categoryGroup = getCategoryMetadata(updates.category).group;
    }

    if (updates.status && updates.status !== existing.status) {
      const allowedNext = DOCUMENT_STATUS_TRANSITIONS[existing.status] || [];
      if (!allowedNext.includes(updates.status)) {
        throw ApiError.unprocessable(
          `Invalid document status transition from ${existing.status} to ${updates.status}`,
          'INVALID_STATUS_TRANSITION'
        );
      }
      if ([DOCUMENT_STATUS.APPROVED, DOCUMENT_STATUS.REJECTED, DOCUMENT_STATUS.ARCHIVED].includes(updates.status)) {
        throw ApiError.unprocessable(
          `Use dedicated lifecycle endpoint to transition document to ${updates.status}`,
          'USE_LIFECYCLE_ENDPOINT'
        );
      }
      nextUpdates.status = updates.status;
    }

    nextUpdates.$push = {
      history: {
        action: 'UPDATED',
        fromStatus: existing.status,
        toStatus: nextUpdates.status || existing.status,
        versionNumber: existing.versionNumber,
        changedBy: userId,
        changedAt: new Date(),
        note: `Updated fields: ${Object.keys(updates).join(', ')}`
      }
    };

    const updated = await documentRepository.updateByIdForCompany(
      documentId,
      companyId,
      nextUpdates
    );

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_UPDATED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        documentNumber: updated.documentNumber,
        updatedFields: Object.keys(updates)
      }
    });

    return this._formatDocumentResponse(updated);
  }

  async approveDocument({ companyId, documentId, userId, comment = '', requestMeta = {} }) {
    const existing = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!existing || existing.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    if (
      ![DOCUMENT_STATUS.AVAILABLE, DOCUMENT_STATUS.UNDER_REVIEW].includes(existing.status)
    ) {
      throw ApiError.unprocessable(
        `Document in status ${existing.status} cannot be approved`,
        'DOCUMENT_NOT_APPROVABLE'
      );
    }

    const updated = await documentRepository.updateByIdForCompany(documentId, companyId, {
      status: DOCUMENT_STATUS.APPROVED,
      approvedBy: userId,
      approvedAt: new Date(),
      rejectionReason: '',
      updatedBy: userId,
      $push: {
        history: {
          action: 'APPROVED',
          fromStatus: existing.status,
          toStatus: DOCUMENT_STATUS.APPROVED,
          versionNumber: existing.versionNumber,
          changedBy: userId,
          changedAt: new Date(),
          note: comment || 'Document approved'
        }
      }
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_APPROVED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        documentNumber: updated.documentNumber,
        versionNumber: updated.versionNumber
      }
    });

    return this._formatDocumentResponse(updated);
  }

  async rejectDocument({ companyId, documentId, userId, reason, requestMeta = {} }) {
    const existing = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!existing || existing.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    if (
      ![DOCUMENT_STATUS.AVAILABLE, DOCUMENT_STATUS.UNDER_REVIEW].includes(existing.status)
    ) {
      throw ApiError.unprocessable(
        `Document in status ${existing.status} cannot be rejected`,
        'DOCUMENT_NOT_REJECTABLE'
      );
    }

    const updated = await documentRepository.updateByIdForCompany(documentId, companyId, {
      status: DOCUMENT_STATUS.REJECTED,
      rejectionReason: reason,
      updatedBy: userId,
      $push: {
        history: {
          action: 'REJECTED',
          fromStatus: existing.status,
          toStatus: DOCUMENT_STATUS.REJECTED,
          versionNumber: existing.versionNumber,
          changedBy: userId,
          changedAt: new Date(),
          note: reason
        }
      }
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_REJECTED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        documentNumber: updated.documentNumber,
        reason
      }
    });

    return this._formatDocumentResponse(updated);
  }

  async archiveDocument({ companyId, documentId, userId, reason = '', requestMeta = {} }) {
    const existing = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!existing || existing.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const allowedNext = DOCUMENT_STATUS_TRANSITIONS[existing.status] || [];
    if (!allowedNext.includes(DOCUMENT_STATUS.ARCHIVED)) {
      throw ApiError.unprocessable(
        `Document in status ${existing.status} cannot be archived`,
        'DOCUMENT_NOT_ARCHIVABLE'
      );
    }

    const updated = await documentRepository.updateByIdForCompany(documentId, companyId, {
      status: DOCUMENT_STATUS.ARCHIVED,
      updatedBy: userId,
      $push: {
        history: {
          action: 'ARCHIVED',
          fromStatus: existing.status,
          toStatus: DOCUMENT_STATUS.ARCHIVED,
          versionNumber: existing.versionNumber,
          changedBy: userId,
          changedAt: new Date(),
          note: reason || 'Document archived'
        }
      }
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_ARCHIVED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        documentNumber: updated.documentNumber
      }
    });

    return this._formatDocumentResponse(updated);
  }

  async deleteDocument({ companyId, documentId, userId, requestMeta = {} }) {
    const existing = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!existing || existing.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    await documentRepository.updateByIdForCompany(documentId, companyId, {
      status: DOCUMENT_STATUS.DELETED,
      deletedAt: new Date(),
      updatedBy: userId,
      $push: {
        history: {
          action: 'DELETED',
          fromStatus: existing.status,
          toStatus: DOCUMENT_STATUS.DELETED,
          versionNumber: existing.versionNumber,
          changedBy: userId,
          changedAt: new Date(),
          note: 'Document soft-deleted'
        }
      }
    });

    await enqueueStorageCleanup({
      companyId,
      documentId: String(documentId),
      storageKey: existing.storageKey,
      reason: 'document_soft_deleted'
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_DELETED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        documentNumber: existing.documentNumber
      }
    });
  }

  async linkEntity({ companyId, documentId, userId, entityType, entityId, requestMeta = {} }) {
    const existing = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!existing || existing.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    await verifyEntityInCompany(companyId, entityType, entityId);

    const isPrimary =
      existing.entityType === entityType && String(existing.entityId) === String(entityId);
    const alreadyLinked = (existing.relatedEntities || []).some(
      (re) => re.entityType === entityType && String(re.entityId) === String(entityId)
    );

    if (isPrimary || alreadyLinked) {
      throw ApiError.conflict(
        'Document is already linked to this business entity',
        'ENTITY_ALREADY_LINKED'
      );
    }

    const updated = await documentRepository.updateByIdForCompany(documentId, companyId, {
      updatedBy: userId,
      $push: {
        relatedEntities: { entityType, entityId },
        history: {
          action: 'ENTITY_LINKED',
          fromStatus: existing.status,
          toStatus: existing.status,
          versionNumber: existing.versionNumber,
          changedBy: userId,
          changedAt: new Date(),
          note: `Linked to ${entityType}:${entityId}`
        }
      }
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_LINKED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        documentNumber: existing.documentNumber,
        linkedEntityType: entityType,
        linkedEntityId: String(entityId)
      }
    });

    return this._formatDocumentResponse(updated);
  }

  async unlinkEntity({ companyId, documentId, userId, entityType, entityId, requestMeta = {} }) {
    const existing = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!existing || existing.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    if (existing.entityType === entityType && String(existing.entityId) === String(entityId)) {
      throw ApiError.unprocessable(
        'Cannot unlink the primary entity from a document',
        'PRIMARY_ENTITY_PROTECTED'
      );
    }

    const wasLinked = (existing.relatedEntities || []).some(
      (re) => re.entityType === entityType && String(re.entityId) === String(entityId)
    );
    if (!wasLinked) {
      throw ApiError.notFound('Entity link not found on this document', 'ENTITY_LINK_NOT_FOUND');
    }

    const updated = await documentRepository.updateByIdForCompany(documentId, companyId, {
      updatedBy: userId,
      $pull: {
        relatedEntities: { entityType, entityId }
      },
      $push: {
        history: {
          action: 'ENTITY_UNLINKED',
          fromStatus: existing.status,
          toStatus: existing.status,
          versionNumber: existing.versionNumber,
          changedBy: userId,
          changedAt: new Date(),
          note: `Unlinked ${entityType}:${entityId}`
        }
      }
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.DOCUMENT_UNLINKED,
      resourceType: 'Document',
      resourceId: documentId,
      metadata: {
        ...requestMeta,
        documentNumber: existing.documentNumber,
        unlinkedEntityType: entityType,
        unlinkedEntityId: String(entityId)
      }
    });

    return this._formatDocumentResponse(updated);
  }

  async listDocumentsByEntity({ companyId, entityType, entityId, query = {} }) {
    await verifyEntityInCompany(companyId, entityType, entityId);
    const { page, limit } = parsePagination(query);

    const filter = {
      status: { $ne: DOCUMENT_STATUS.DELETED },
      $or: [
        { entityType, entityId },
        { relatedEntities: { $elemMatch: { entityType, entityId } } }
      ]
    };

    if (query.category) filter.category = query.category;

    const result = await documentRepository.findPaginatedForCompany(companyId, {
      filter,
      page,
      limit,
      sort: { createdAt: -1 }
    });

    return {
      items: result.items.map((d) => this._formatDocumentResponse(d)),
      meta: result.meta
    };
  }

  async getDocumentActivities({ companyId, documentId, query = {} }) {
    const doc = await documentRepository.findByIdForCompany(documentId, companyId);
    if (!doc || doc.status === DOCUMENT_STATUS.DELETED) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const { page, limit } = parsePagination(query);

    const [versions, auditLogs] = await Promise.all([
      documentVersionRepository.findVersionsByDocument(companyId, documentId),
      auditLogRepository.findPaginated({
        filter: { companyId, resourceType: 'Document', resourceId: String(documentId) },
        page,
        limit,
        sort: { timestamp: -1 }
      })
    ]);

    return {
      document: this._formatDocumentResponse(doc),
      versions,
      history: doc.history || [],
      auditLogs: auditLogs.items,
      auditMeta: auditLogs.meta
    };
  }
}

export const documentService = new DocumentService();
