import mongoose from 'mongoose';
import { isTransactionSupported } from '../config/database.js';
import { logger } from '../config/logger.js';

let warnedStandalone = false;

/**
 * Executes an async callback inside a MongoDB transaction when supported (replica set / mongos).
 * Falls back cleanly on standalone local MongoDB instances while passing session = null.
 *
 * @template T
 * @param {(session: import('mongoose').ClientSession | null) => Promise<T>} work
 * @returns {Promise<T>}
 */
export async function runInTransaction(work) {
  if (!isTransactionSupported()) {
    if (!warnedStandalone) {
      warnedStandalone = true;
      logger.warn(
        'MongoDB is running in standalone mode without a replica set; multi-document transactions are disabled in this environment.'
      );
    }
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
