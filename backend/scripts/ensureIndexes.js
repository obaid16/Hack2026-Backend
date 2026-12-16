import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { env } from '../src/config/environment.js';
import { logger } from '../src/config/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const modelsDir = path.resolve(__dirname, '../src/models');

async function ensureAllIndexes() {
  await connectDatabase(env.MONGODB_URI);

  const files = (await fs.readdir(modelsDir)).filter((f) => f.endsWith('.js')).sort();
  for (const file of files) {
    await import(pathToFileURL(path.join(modelsDir, file)).href);
  }

  const results = [];
  for (const [name, model] of Object.entries(mongoose.models)) {
    const synced = await model.syncIndexes();
    results.push({ model: name, droppedOrSynced: synced });
  }

  logger.info({ modelCount: results.length }, 'MongoDB indexes verified and synced across all models');
  console.log(JSON.stringify({ ok: true, modelsSynced: results.length }, null, 2));
  await disconnectDatabase();
}

ensureAllIndexes().catch(async (err) => {
  logger.error({ err }, 'Failed syncing MongoDB indexes');
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
