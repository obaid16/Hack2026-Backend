import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/environment.js';
import { ApiError } from '../../utils/ApiError.js';
import { StorageProvider } from './storage.interface.js';

/**
 * Local filesystem storage provider for development and automated testing.
 * Uses HMAC-SHA256 signed tokens for short-lived upload and download URLs and
 * strictly enforces directory containment to block path traversal.
 */
export class LocalStorageProvider extends StorageProvider {
  constructor({ baseDir = env.LOCAL_STORAGE_PATH, signingSecret = env.JWT_SECRET } = {}) {
    super();
    this.baseDir = path.resolve(baseDir);
    this.signingSecret = signingSecret;
  }

  get name() {
    return 'local';
  }

  get bucket() {
    return 'local-filesystem';
  }

  _resolveSafePath(storageKey) {
    if (!storageKey || typeof storageKey !== 'string' || storageKey.includes('\0')) {
      throw ApiError.badRequest('Invalid storage key', 'INVALID_STORAGE_KEY');
    }
    const resolved = path.resolve(this.baseDir, storageKey);
    const relative = path.relative(this.baseDir, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw ApiError.forbidden('Storage path traversal blocked', 'STORAGE_PATH_TRAVERSAL');
    }
    return resolved;
  }

  _signToken(payload) {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  verifySignedToken(token, expectedAction) {
    if (!token || typeof token !== 'string' || !token.includes('.')) {
      throw ApiError.unauthorized('Invalid or missing storage transfer token', 'INVALID_STORAGE_TOKEN');
    }
    const [encoded, providedSig] = token.split('.');
    const expectedSig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw ApiError.unauthorized('Invalid storage transfer signature', 'INVALID_STORAGE_TOKEN');
    }

    let payload;
    try {
      payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    } catch {
      throw ApiError.unauthorized('Malformed storage transfer token', 'INVALID_STORAGE_TOKEN');
    }

    if (payload.action !== expectedAction) {
      throw ApiError.unauthorized('Storage token action mismatch', 'INVALID_STORAGE_TOKEN');
    }
    if (!payload.exp || Date.now() > payload.exp) {
      throw ApiError.unauthorized('Storage transfer URL has expired', 'STORAGE_URL_EXPIRED');
    }

    return payload;
  }

  async upload({ storageKey, buffer, contentType = 'application/octet-stream' }) {
    const filePath = this._resolveSafePath(storageKey);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, buffer);
    await fs.writeFile(
      `${filePath}.meta.json`,
      JSON.stringify({ contentType, size: buffer.length, uploadedAt: new Date().toISOString() }),
      'utf8'
    );
    return {
      storageKey,
      bucket: this.bucket,
      size: buffer.length,
      contentType
    };
  }

  async generateUploadUrl({ storageKey, contentType, maxFileSize, ttlSeconds = env.STORAGE_PRESIGNED_URL_TTL }) {
    const exp = Date.now() + ttlSeconds * 1000;
    const token = this._signToken({
      action: 'upload',
      storageKey,
      contentType,
      maxFileSize,
      exp
    });

    return {
      uploadUrl: `${env.APP_BASE_URL}/api/v1/documents/storage/upload?token=${encodeURIComponent(token)}`,
      uploadPath: `/api/v1/documents/storage/upload?token=${encodeURIComponent(token)}`,
      method: 'PUT',
      expiresIn: ttlSeconds,
      expiresAt: new Date(exp).toISOString(),
      headers: {
        'Content-Type': contentType
      }
    };
  }

  async generateDownloadUrl({
    storageKey,
    fileName,
    contentType,
    ttlSeconds = env.STORAGE_PRESIGNED_URL_TTL
  }) {
    const exp = Date.now() + ttlSeconds * 1000;
    const token = this._signToken({
      action: 'download',
      storageKey,
      fileName,
      contentType,
      exp
    });

    return {
      downloadUrl: `${env.APP_BASE_URL}/api/v1/documents/storage/download?token=${encodeURIComponent(token)}`,
      downloadPath: `/api/v1/documents/storage/download?token=${encodeURIComponent(token)}`,
      method: 'GET',
      expiresIn: ttlSeconds,
      expiresAt: new Date(exp).toISOString()
    };
  }

  async headObject(storageKey) {
    const filePath = this._resolveSafePath(storageKey);
    try {
      const stat = await fs.stat(filePath);
      return stat.isFile();
    } catch {
      return false;
    }
  }

  async getObjectMetadata(storageKey) {
    const filePath = this._resolveSafePath(storageKey);
    try {
      const stat = await fs.stat(filePath);
      let meta = {};
      try {
        const raw = await fs.readFile(`${filePath}.meta.json`, 'utf8');
        meta = JSON.parse(raw);
      } catch {
        // Metadata sidecar optional
      }
      return {
        exists: true,
        contentLength: stat.size,
        contentType: meta.contentType || 'application/octet-stream',
        lastModified: stat.mtime
      };
    } catch {
      return {
        exists: false,
        contentLength: 0,
        contentType: null,
        lastModified: null
      };
    }
  }

  async getObjectBuffer(storageKey) {
    const filePath = this._resolveSafePath(storageKey);
    try {
      return await fs.readFile(filePath);
    } catch {
      throw ApiError.notFound('Stored file object not found', 'STORAGE_OBJECT_NOT_FOUND');
    }
  }

  async delete(storageKey) {
    const filePath = this._resolveSafePath(storageKey);
    await fs.rm(filePath, { force: true });
    await fs.rm(`${filePath}.meta.json`, { force: true });
    return true;
  }
}
