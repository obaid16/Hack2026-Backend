import mongoose from 'mongoose';
import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { connectDatabase, disconnectDatabase, getDatabaseStatus } from '../src/config/database.js';
import { env } from '../src/config/environment.js';
import { getAiServiceClient } from '../src/integrations/ai/aiService.client.js';
import { emailService } from '../src/integrations/email/email.service.js';
import { queueManager } from '../src/jobs/queueManager.js';
import { malwareScannerService } from '../src/services/security/malwareScanner.service.js';
import { getStorageProvider } from '../src/services/storage/storage.factory.js';
import { runInTransaction } from '../src/utils/transaction.js';

async function verifyStagingReadiness() {
  const report = {
    environment: env.NODE_ENV,
    database: { ok: false, transactionsSupported: false },
    storage: { provider: env.STORAGE_PROVIDER, ok: false },
    redis: { configured: Boolean(env.REDIS_URL), ok: false },
    aiService: { configured: env.integrations.aiService.configured, ok: false },
    email: emailService.getStatus(),
    malwareScanner: malwareScannerService.getStatus(),
    blockers: []
  };

  try {
    await connectDatabase(env.MONGODB_URI);
    const dbStatus = getDatabaseStatus();
    let txVerified = false;
    if (dbStatus.transactionsSupported) {
      await runInTransaction(async (session) => {
        if (!session) throw new Error('Expected Mongoose ClientSession on replica set');
        txVerified = true;
      });
    }
    report.database = {
      ok: dbStatus.readyState === 1,
      state: dbStatus.state,
      name: dbStatus.name,
      transactionsSupported: dbStatus.transactionsSupported,
      transactionSessionVerified: txVerified
    };
    if (!dbStatus.transactionsSupported) {
      report.blockers.push('MongoDB is not running as a replica set (transactions disabled)');
    }
  } catch (err) {
    report.database = { ok: false, error: err.message };
    report.blockers.push(`MongoDB connection failed: ${err.message}`);
  }

  try {
    const storage = getStorageProvider();
    if (env.STORAGE_PROVIDER === 's3') {
      await storage.client.send(new HeadBucketCommand({ Bucket: storage.bucket }));
      report.storage = { provider: 's3', bucket: storage.bucket, ok: true };
    } else {
      report.storage = { provider: 'local', ok: true };
      if (env.isProduction) {
        report.blockers.push('STORAGE_PROVIDER=local is unsafe for multi-instance Render/Vercel hosting; use s3');
      }
    }
  } catch (err) {
    report.storage = { provider: env.STORAGE_PROVIDER, ok: false, error: err.message };
    report.blockers.push(`Object storage check failed: ${err.message}`);
  }

  if (env.REDIS_URL) {
    try {
      const qStatus = await queueManager.checkHealth();
      report.redis = { configured: true, ok: qStatus.reachable, ...qStatus };
      if (!qStatus.reachable) {
        report.blockers.push('Redis is configured but unreachable');
      }
    } catch (err) {
      report.redis = { configured: true, ok: false, error: err.message };
      report.blockers.push(`Redis check failed: ${err.message}`);
    }
  } else {
    report.blockers.push('REDIS_URL is not configured (BullMQ persistent workers inactive)');
  }

  const aiHealth = await getAiServiceClient().checkHealth();
  report.aiService = {
    configured: env.integrations.aiService.configured,
    ok: Boolean(aiHealth.reachable),
    ...aiHealth
  };
  const llmConfigured = Boolean(
    aiHealth.details?.providers?.llm?.configured ?? aiHealth.details?.openaiConfigured
  );
  if (!aiHealth.reachable) {
    report.blockers.push('Python AI microservice is not reachable');
  } else if (!llmConfigured) {
    report.blockers.push('OPENAI_API_KEY is not configured in Python AI microservice');
  }

  if (!report.malwareScanner.configured) {
    report.blockers.push('MALWARE_SCANNER_PROVIDER is not configured');
  }
  if (!report.email.configured) {
    report.blockers.push('RESEND_API_KEY / EMAIL_FROM not configured');
  }

  console.log(JSON.stringify(report, null, 2));
  await queueManager.shutdown().catch(() => {});
  await disconnectDatabase().catch(() => {});
  process.exitCode = report.blockers.length === 0 ? 0 : 1;
}

verifyStagingReadiness().catch(async (err) => {
  console.error(JSON.stringify({ ok: false, error: err.message }));
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
