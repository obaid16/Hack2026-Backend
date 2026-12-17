/**
 * Abstract Storage Provider contract.
 * Keeps business logic decoupled from concrete storage backends (Local, AWS S3, Cloudflare R2).
 */
export class StorageProvider {
  get name() {
    throw new Error('StorageProvider.name getter must be implemented');
  }

  get bucket() {
    return null;
  }

  async upload(_params) {
    throw new Error('StorageProvider.upload() must be implemented');
  }

  async generateUploadUrl(_params) {
    throw new Error('StorageProvider.generateUploadUrl() must be implemented');
  }

  async generateDownloadUrl(_params) {
    throw new Error('StorageProvider.generateDownloadUrl() must be implemented');
  }

  async delete(_storageKey) {
    throw new Error('StorageProvider.delete() must be implemented');
  }

  async headObject(_storageKey) {
    throw new Error('StorageProvider.headObject() must be implemented');
  }

  async getObjectMetadata(_storageKey) {
    throw new Error('StorageProvider.getObjectMetadata() must be implemented');
  }

  async getObjectBuffer(_storageKey) {
    throw new Error('StorageProvider.getObjectBuffer() must be implemented');
  }
}
