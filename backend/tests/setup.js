import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';

// Ensure test environment variables are set before importing app/config modules
process.env.NODE_ENV = 'test';
process.env.PORT = '5001';
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/exportmate_phase1_test';
process.env.JWT_SECRET = 'test_jwt_access_secret_minimum_32_characters_long';
process.env.JWT_REFRESH_SECRET = 'test_jwt_refresh_secret_minimum_32_characters_long';
process.env.BCRYPT_SALT_ROUNDS = '8';
process.env.LOG_LEVEL = 'silent';
process.env.STORAGE_PROVIDER = 'local';
process.env.LOCAL_STORAGE_PATH = './storage/test-documents';
process.env.MAX_DOCUMENT_SIZE_MB = '5';

export async function connectTestDatabase() {
  const { connectDatabase } = await import('../src/config/database.js');
  await connectDatabase(process.env.MONGODB_URI);
}

export async function clearTestDatabase() {
  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}

export async function disconnectTestDatabase() {
  await clearTestDatabase();
  const { disconnectDatabase } = await import('../src/config/database.js');
  await disconnectDatabase();
  await fs.rm(path.resolve(process.env.LOCAL_STORAGE_PATH), { recursive: true, force: true });
}
