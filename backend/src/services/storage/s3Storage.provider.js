import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../config/environment.js';
import { ApiError } from '../../utils/ApiError.js';
import { StorageProvider } from './storage.interface.js';

/**
 * Private S3-compatible object storage provider supporting AWS S3 and Cloudflare R2.
 */
export class S3StorageProvider extends StorageProvider {
  constructor(s3Config = env.s3Config) {
    super();
    this._bucket = s3Config.bucket;
    this.client = new S3Client({
      region: s3Config.region || 'auto',
      endpoint: s3Config.endpoint || undefined,
      forcePathStyle: Boolean(s3Config.forcePathStyle),
      credentials: {
        accessKeyId: s3Config.accessKeyId,
        secretAccessKey: s3Config.secretAccessKey
      }
    });
  }

  get name() {
    return 's3';
  }

  get bucket() {
    return this._bucket;
  }

  async upload({ storageKey, buffer, contentType = 'application/octet-stream' }) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this._bucket,
        Key: storageKey,
        Body: buffer,
        ContentType: contentType
      })
    );

    return {
      storageKey,
      bucket: this._bucket,
      size: buffer.length,
      contentType
    };
  }

  async generateUploadUrl({
    storageKey,
    contentType,
    ttlSeconds = env.STORAGE_PRESIGNED_URL_TTL
  }) {
    const command = new PutObjectCommand({
      Bucket: this._bucket,
      Key: storageKey,
      ContentType: contentType
    });

    const uploadUrl = await getSignedUrl(this.client, command, { expiresIn: ttlSeconds });

    return {
      uploadUrl,
      method: 'PUT',
      expiresIn: ttlSeconds,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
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
    const safeDispositionName = String(fileName || 'document').replace(/["\\]/g, '_');
    const command = new GetObjectCommand({
      Bucket: this._bucket,
      Key: storageKey,
      ResponseContentDisposition: `attachment; filename="${safeDispositionName}"`,
      ResponseContentType: contentType || 'application/octet-stream'
    });

    const downloadUrl = await getSignedUrl(this.client, command, { expiresIn: ttlSeconds });

    return {
      downloadUrl,
      method: 'GET',
      expiresIn: ttlSeconds,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString()
    };
  }

  async headObject(storageKey) {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this._bucket,
          Key: storageKey
        })
      );
      return true;
    } catch (err) {
      if (err?.$metadata?.httpStatusCode === 404 || err?.name === 'NotFound') {
        return false;
      }
      throw err;
    }
  }

  async getObjectMetadata(storageKey) {
    try {
      const res = await this.client.send(
        new HeadObjectCommand({
          Bucket: this._bucket,
          Key: storageKey
        })
      );
      return {
        exists: true,
        contentLength: Number(res.ContentLength || 0),
        contentType: res.ContentType || 'application/octet-stream',
        lastModified: res.LastModified || null
      };
    } catch (err) {
      if (err?.$metadata?.httpStatusCode === 404 || err?.name === 'NotFound') {
        return {
          exists: false,
          contentLength: 0,
          contentType: null,
          lastModified: null
        };
      }
      throw err;
    }
  }

  async getObjectBuffer(storageKey) {
    try {
      const res = await this.client.send(
        new GetObjectCommand({
          Bucket: this._bucket,
          Key: storageKey
        })
      );
      const chunks = [];
      for await (const chunk of res.Body) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    } catch (err) {
      if (err?.$metadata?.httpStatusCode === 404 || err?.name === 'NoSuchKey') {
        throw ApiError.notFound('Stored file object not found', 'STORAGE_OBJECT_NOT_FOUND');
      }
      throw err;
    }
  }

  async delete(storageKey) {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this._bucket,
        Key: storageKey
      })
    );
    return true;
  }
}
