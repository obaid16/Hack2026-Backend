import dotenv from 'dotenv';
import { z } from 'zod';

if (process.env.NODE_ENV !== 'test') {
  dotenv.config();
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    APP_BASE_URL: z.string().url().default('http://localhost:5000'),
    FRONTEND_BASE_URL: z.string().optional().default(''),
    CORS_ORIGIN: z.string().default('http://localhost:3000'),

    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),

    JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
    JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(8).max(15).default(12),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900000),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(200),
    AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(30),
    AUTH_LOCKOUT_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(50).default(5),
    AUTH_LOCKOUT_DURATION_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    ENABLE_SWAGGER_DOCS: z
      .enum(['true', 'false', ''])
      .optional()
      .default('')
      .transform((v) => v === 'true'),

    MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(200).default(20),
    MONGODB_MIN_POOL_SIZE: z.coerce.number().int().min(0).max(50).default(2),
    MONGODB_SOCKET_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
    PDF_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(3),

    OPENAI_API_KEY: z.string().optional().default(''),
    OCR_PROVIDER: z.string().optional().default(''),
    OCR_CREDENTIALS_SECRET: z.string().optional().default(''),
    AI_SERVICE_URL: z.string().optional().default(''),
    AI_INTERNAL_SERVICE_TOKEN: z.string().optional().default(''),
    AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(90000),
    AI_PROCESSING_ENABLED: z
      .enum(['true', 'false', ''])
      .optional()
      .default('true')
      .transform((v) => v !== 'false'),
    AI_MAX_PROCESSING_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    AI_MAX_PAGES_PER_DOCUMENT: z.coerce.number().int().min(1).max(500).default(50),
    AI_DAILY_LIMIT_PER_COMPANY: z.coerce.number().int().min(1).max(100000).default(100),

    // Phase 5 PDF Rendering
    PDF_BROWSER_EXECUTABLE_PATH: z.string().optional().default(''),
    PDF_RENDER_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(30000),

    // Phase 6 Cross-Document Validation
    VALIDATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    VALIDATION_AI_ASSIST_ENABLED: z
      .enum(['true', 'false', ''])
      .optional()
      .default('false')
      .transform((v) => v === 'true'),

    // Phase 7 Export Intelligence & External Providers
    INTELLIGENCE_ALLOWED_DOMAINS: z
      .string()
      .optional()
      .default('api.frankfurter.app,comtradeapi.un.org,api.worldbank.org,hts.usitc.gov,www.trade-tariff.service.gov.uk'),
    INTELLIGENCE_HTTP_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
    INTELLIGENCE_MAX_RESPONSE_BYTES: z.coerce.number().int().min(1024).max(10485760).default(2097152),
    INTELLIGENCE_MAX_JOB_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    COUNTRY_CACHE_TTL_HOURS: z.coerce.number().int().min(1).max(8760).default(168),
    FX_CACHE_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(24),
    HS_TARIFF_API_URL: z.string().optional().default(''),
    COMPLIANCE_API_URL: z.string().optional().default(''),
    UN_COMTRADE_API_URL: z.string().optional().default(''),
    UN_COMTRADE_SUBSCRIPTION_KEY: z.string().optional().default(''),
    WORLD_BANK_API_URL: z.string().optional().default(''),
    FX_PROVIDER_URL: z.string().optional().default(''),
    FX_PROVIDER_API_KEY: z.string().optional().default(''),

    // Phase 8 Automation, Email OAuth, Logistics & Webhooks
    GOOGLE_CLIENT_ID: z.string().optional().default(''),
    GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
    GOOGLE_OAUTH_REDIRECT_URI: z.string().optional().default(''),
    MICROSOFT_CLIENT_ID: z.string().optional().default(''),
    MICROSOFT_CLIENT_SECRET: z.string().optional().default(''),
    MICROSOFT_TENANT_ID: z.string().optional().default('common'),
    MICROSOFT_OAUTH_REDIRECT_URI: z.string().optional().default(''),
    INTEGRATION_ENCRYPTION_KEY: z.string().optional().default(''),
    INTEGRATION_ENCRYPTION_KEY_PREVIOUS: z.string().optional().default(''),
    WEBHOOK_SIGNING_SECRET: z.string().optional().default(''),
    WEBHOOK_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(10000),
    WEBHOOK_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    AUTOMATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    LOGISTICS_PROVIDER: z.string().optional().default(''),
    LOGISTICS_PROVIDER_API_KEY: z.string().optional().default(''),
    LOGISTICS_PROVIDER_URL: z.string().optional().default(''),
    EMAIL_SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    EMAIL_MAX_ATTACHMENT_SIZE_MB: z.coerce.number().min(1).max(50).default(15),

    // Phase 3 Storage & Document Controls
    STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
    LOCAL_STORAGE_PATH: z.string().default('./storage/documents'),
    STORAGE_PRESIGNED_URL_TTL: z.coerce.number().int().min(30).max(3600).default(300),
    MAX_DOCUMENT_SIZE_MB: z.coerce.number().min(1).max(100).default(25),

    AWS_REGION: z.string().optional().default(''),
    AWS_S3_BUCKET: z.string().optional().default(''),
    AWS_ACCESS_KEY_ID: z.string().optional().default(''),
    AWS_SECRET_ACCESS_KEY: z.string().optional().default(''),
    AWS_S3_ENDPOINT: z.string().optional().default(''),
    AWS_S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false', ''])
      .optional()
      .default('false')
      .transform((v) => v === 'true'),

    // Legacy S3 aliases (supported as fallback)
    S3_BUCKET: z.string().optional().default(''),
    S3_REGION: z.string().optional().default(''),
    S3_ACCESS_KEY_ID: z.string().optional().default(''),
    S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
    S3_ENDPOINT: z.string().optional().default(''),

    MALWARE_SCANNER_PROVIDER: z.string().optional().default(''),
    MALWARE_SCANNER_API_KEY: z.string().optional().default(''),
    CLAMD_HOST: z.string().optional().default(''),
    CLAMD_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    MALWARE_SCANNER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
    QUARANTINE_UNSCANNED_FILES: z
      .enum(['true', 'false', ''])
      .optional()
      .default('false')
      .transform((v) => v === 'true'),

    REDIS_URL: z.string().optional().default(''),

    RESEND_API_KEY: z.string().optional().default(''),
    EMAIL_FROM: z.string().optional().default(''),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    SENTRY_DSN: z.string().optional().default('')
  })
  .superRefine((data, ctx) => {
    if (data.JWT_SECRET === data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must be different from JWT_SECRET'
      });
    }
    if (data.NODE_ENV === 'production') {
      if (data.JWT_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET must be at least 32 characters in production'
        });
      }
      if (data.JWT_REFRESH_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET must be at least 32 characters in production'
        });
      }
      if (!data.INTEGRATION_ENCRYPTION_KEY || data.INTEGRATION_ENCRYPTION_KEY.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['INTEGRATION_ENCRYPTION_KEY'],
          message: 'INTEGRATION_ENCRYPTION_KEY (>= 32 characters) is required in production'
        });
      }
      if (data.AI_SERVICE_URL && (!data.AI_INTERNAL_SERVICE_TOKEN || data.AI_INTERNAL_SERVICE_TOKEN.length < 32)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AI_INTERNAL_SERVICE_TOKEN'],
          message: 'AI_INTERNAL_SERVICE_TOKEN (>= 32 characters) is required in production when AI_SERVICE_URL is set'
        });
      }
      if (data.CORS_ORIGIN.trim() === '*') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGIN'],
          message: 'Wildcard CORS_ORIGIN=* is disallowed in production'
        });
      }
    }
    if (data.STORAGE_PROVIDER === 's3') {
      const bucket = data.AWS_S3_BUCKET || data.S3_BUCKET;
      const region = data.AWS_REGION || data.S3_REGION;
      const accessKey = data.AWS_ACCESS_KEY_ID || data.S3_ACCESS_KEY_ID;
      const secretKey = data.AWS_SECRET_ACCESS_KEY || data.S3_SECRET_ACCESS_KEY;
      if (!bucket || !region || !accessKey || !secretKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['STORAGE_PROVIDER'],
          message:
            'AWS_S3_BUCKET, AWS_REGION, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY are required when STORAGE_PROVIDER=s3'
        });
      }
    }
  });

/**
 * Parses and validates process environment variables.
 * Fails fast on invalid or missing mandatory configuration.
 */
export function loadEnvironment(rawEnv = process.env) {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  const rawData = parsed.data;
  let normalizedAiUrl = (rawData.AI_SERVICE_URL || '').trim().replace(/\/+$/, '');
  if (normalizedAiUrl) {
    if (!/^https?:\/\//i.test(normalizedAiUrl)) {
      const useHttps =
        normalizedAiUrl.includes('.onrender.com') ||
        (normalizedAiUrl.includes('.') && !normalizedAiUrl.includes(':') && !normalizedAiUrl.startsWith('localhost'));
      normalizedAiUrl = `${useHttps ? 'https' : 'http'}://${normalizedAiUrl}`;
    }
    normalizedAiUrl = normalizedAiUrl.replace(/\/internal(?:\/.*)?$/i, '').replace(/\/+$/, '');
  }
  let aiServiceOrigin = null;
  if (normalizedAiUrl) {
    try {
      aiServiceOrigin = new URL(normalizedAiUrl).origin;
    } catch {
      aiServiceOrigin = null;
    }
  }
  const data = { ...rawData, AI_SERVICE_URL: normalizedAiUrl };

  const s3Bucket = data.AWS_S3_BUCKET || data.S3_BUCKET;
  const s3Region = data.AWS_REGION || data.S3_REGION;
  const s3AccessKeyId = data.AWS_ACCESS_KEY_ID || data.S3_ACCESS_KEY_ID;
  const s3SecretAccessKey = data.AWS_SECRET_ACCESS_KEY || data.S3_SECRET_ACCESS_KEY;
  const s3Endpoint = data.AWS_S3_ENDPOINT || data.S3_ENDPOINT;
  const s3Configured = Boolean(s3Bucket && s3Region && s3AccessKeyId && s3SecretAccessKey);

  const integrations = {
    email: {
      provider: 'resend',
      configured: Boolean(data.RESEND_API_KEY && data.EMAIL_FROM),
      status: data.RESEND_API_KEY && data.EMAIL_FROM ? 'configured' : 'pending_configuration'
    },
    aiService: {
      enabled: data.AI_PROCESSING_ENABLED,
      configured: Boolean(data.AI_SERVICE_URL && data.AI_INTERNAL_SERVICE_TOKEN),
      tokenConfigured: Boolean(data.AI_INTERNAL_SERVICE_TOKEN),
      targetOrigin: aiServiceOrigin,
      timeoutMs: data.AI_SERVICE_TIMEOUT_MS,
      status: !data.AI_PROCESSING_ENABLED
        ? 'disabled'
        : data.AI_SERVICE_URL && data.AI_INTERNAL_SERVICE_TOKEN
          ? 'configured'
          : 'pending_configuration'
    },
    ocr: {
      provider: data.OCR_PROVIDER || null,
      configured: Boolean(data.OCR_PROVIDER && data.OCR_CREDENTIALS_SECRET),
      status:
        data.OCR_PROVIDER && data.OCR_CREDENTIALS_SECRET
          ? 'configured'
          : 'pending_configuration'
    },
    objectStorage: {
      provider: data.STORAGE_PROVIDER,
      durable: data.STORAGE_PROVIDER === 's3',
      configured: data.STORAGE_PROVIDER === 'local' ? true : s3Configured,
      status:
        data.STORAGE_PROVIDER === 'local'
          ? 'configured'
          : s3Configured
            ? 'configured'
            : 'pending_configuration',
      ...(data.STORAGE_PROVIDER === 'local' && data.NODE_ENV === 'production'
        ? {
            ephemeralWarning:
              'Local filesystem storage is ephemeral in cloud containers; configure S3/R2 for durable customer document storage.'
          }
        : {})
    },
    malwareScanner: {
      provider: data.MALWARE_SCANNER_PROVIDER || null,
      configured:
        data.MALWARE_SCANNER_PROVIDER === 'clamav'
          ? Boolean(data.CLAMD_HOST)
          : Boolean(data.MALWARE_SCANNER_PROVIDER && data.MALWARE_SCANNER_API_KEY),
      status:
        (data.MALWARE_SCANNER_PROVIDER === 'clamav' && Boolean(data.CLAMD_HOST)) ||
        (data.MALWARE_SCANNER_PROVIDER && data.MALWARE_SCANNER_API_KEY)
          ? 'configured'
          : 'pending_configuration',
      quarantineUnscannedFiles: Boolean(data.QUARANTINE_UNSCANNED_FILES)
    },
    redis: {
      configured: Boolean(data.REDIS_URL),
      status: data.REDIS_URL ? 'configured' : 'pending_configuration'
    },
    sentry: {
      configured: Boolean(data.SENTRY_DSN),
      status: data.SENTRY_DSN ? 'configured' : 'pending_configuration'
    }
  };

  const corsOrigins = data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const rawFrontendUrl = (data.FRONTEND_BASE_URL || '').trim();
  const frontendBaseUrl =
    rawFrontendUrl || corsOrigins.find((origin) => origin !== '*') || data.APP_BASE_URL;

  return Object.freeze({
    ...data,
    s3Config: {
      bucket: s3Bucket,
      region: s3Region,
      accessKeyId: s3AccessKeyId,
      secretAccessKey: s3SecretAccessKey,
      endpoint: s3Endpoint,
      forcePathStyle: data.AWS_S3_FORCE_PATH_STYLE
    },
    maxDocumentSizeBytes: Math.round(data.MAX_DOCUMENT_SIZE_MB * 1024 * 1024),
    corsOrigins,
    frontendBaseUrl: frontendBaseUrl.replace(/\/+$/, ''),
    isProduction: data.NODE_ENV === 'production',
    isTest: data.NODE_ENV === 'test',
    integrations
  });
}

export const env = loadEnvironment();
