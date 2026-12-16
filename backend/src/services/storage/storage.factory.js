import { env } from '../../config/environment.js';
import { LocalStorageProvider } from './localStorage.provider.js';
import { S3StorageProvider } from './s3Storage.provider.js';

let activeProvider = null;

/**
 * Resolves the configured StorageProvider instance.
 * Allows overriding in automated tests without mutating business services.
 */
export function getStorageProvider() {
  if (activeProvider) {
    return activeProvider;
  }

  if (env.STORAGE_PROVIDER === 's3') {
    activeProvider = new S3StorageProvider();
  } else {
    activeProvider = new LocalStorageProvider();
  }

  return activeProvider;
}

export function setStorageProvider(provider) {
  activeProvider = provider;
}

export function resetStorageProvider() {
  activeProvider = null;
}
