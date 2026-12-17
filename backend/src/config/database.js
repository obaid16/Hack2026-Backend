import mongoose from 'mongoose';
import { env } from './environment.js';
import { logger } from './logger.js';

let replicaSetSupported = null;

/**
 * Establishes MongoDB connection via Mongoose and checks replica set transaction capability.
 */
export async function connectDatabase(uri = env.MONGODB_URI) {
  mongoose.set('strictQuery', true);

  mongoose.connection.on('connected', () => {
    logger.info({ dbName: mongoose.connection.name }, 'MongoDB connected');
  });

  mongoose.connection.on('error', (err) => {
    logger.error({ err }, 'MongoDB connection error');
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });

  await mongoose.connect(uri, {
    autoIndex: !env.isProduction,
    maxPoolSize: env.MONGODB_MAX_POOL_SIZE,
    minPoolSize: env.MONGODB_MIN_POOL_SIZE,
    socketTimeoutMS: env.MONGODB_SOCKET_TIMEOUT_MS,
    heartbeatFrequencyMS: 10000,
    serverSelectionTimeoutMS: 10000
  });

  if (env.isProduction && mongoose.connection.name === 'test') {
    logger.warn(
      { dbName: mongoose.connection.name },
      'MongoDB connected to default "test" database in production; specify "/exportmate" in MONGODB_URI'
    );
  }

  replicaSetSupported = await detectReplicaSetSupport();
  logger.info({ replicaSetSupported }, 'MongoDB topology inspected');

  return mongoose.connection;
}

/**
 * Detects whether the connected MongoDB deployment supports multi-document transactions.
 */
async function detectReplicaSetSupport() {
  try {
    const admin = mongoose.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    return Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch (err) {
    logger.warn({ err }, 'Unable to detect MongoDB replica set status');
    return false;
  }
}

export function isTransactionSupported() {
  return Boolean(replicaSetSupported);
}

export function getDatabaseStatus() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };
  const readyState = mongoose.connection.readyState;
  return {
    state: states[readyState] || 'unknown',
    readyState,
    name: mongoose.connection.name || null,
    transactionsSupported: Boolean(replicaSetSupported)
  };
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    replicaSetSupported = null;
  }
}
