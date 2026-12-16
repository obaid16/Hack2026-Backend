import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/environment.js';
import { logger } from '../config/logger.js';

class QueueManager {
  constructor() {
    this.connection = null;
    this.queues = new Map();
    this.workers = [];
  }

  isEnabled() {
    return Boolean(env.REDIS_URL);
  }

  getStatus() {
    return {
      enabled: this.isEnabled(),
      status: this.isEnabled() ? 'configured' : 'pending_configuration',
      activeQueues: [...this.queues.keys()]
    };
  }

  _getConnection() {
    if (!this.isEnabled()) {
      return null;
    }
    if (!this.connection) {
      this.connection = new IORedis(env.REDIS_URL, {
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
        connectTimeout: 10000
      });
      this.connection.on('error', (err) => {
        logger.error({ err }, 'Redis queue connection error');
      });
    }
    return this.connection;
  }

  getQueue(name) {
    if (!this.isEnabled()) {
      return null;
    }
    if (!this.queues.has(name)) {
      const queue = new Queue(name, {
        connection: this._getConnection(),
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 500,
          removeOnFail: 1000
        }
      });
      this.queues.set(name, queue);
    }
    return this.queues.get(name);
  }

  registerWorker(name, processor) {
    if (!this.isEnabled()) {
      return null;
    }
    const worker = new Worker(name, processor, {
      connection: this._getConnection(),
      concurrency: 5
    });
    worker.on('failed', (job, err) => {
      logger.error({ queue: name, jobId: job?.id, err }, 'Background job failed');
    });
    this.workers.push(worker);
    return worker;
  }

  async checkHealth() {
    if (!this.isEnabled()) {
      return { reachable: false, status: 'pending_configuration', activeQueues: [] };
    }
    try {
      const conn = this._getConnection();
      const pong = await conn.ping();
      return {
        reachable: pong === 'PONG',
        status: pong === 'PONG' ? 'connected' : 'unhealthy',
        activeQueues: [...this.queues.keys()]
      };
    } catch (err) {
      return {
        reachable: false,
        status: 'unreachable',
        error: err.message,
        activeQueues: [...this.queues.keys()]
      };
    }
  }

  async shutdown() {
    await Promise.all(this.workers.map((w) => w.close()));
    await Promise.all([...this.queues.values()].map((q) => q.close()));
    if (this.connection) {
      await this.connection.quit();
      this.connection = null;
    }
    this.workers = [];
    this.queues.clear();
  }
}

export const queueManager = new QueueManager();
