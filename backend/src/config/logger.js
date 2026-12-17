import pino from 'pino';
import { env } from './environment.js';

const redactPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  "req.headers['x-internal-service-token']",
  '*.password',
  '*.passwordHash',
  '*.currentPassword',
  '*.newPassword',
  '*.refreshToken',
  '*.accessToken',
  '*.token',
  '*.apiKey',
  '*.clientSecret',
  '*.secret',
  '*.signingSecret',
  '*.signingSecretOnce',
  '*.encryptedCredentials',
  '*.encryptedAccessToken',
  '*.encryptedRefreshToken',
  '*.credentials',
  '*.authorizationCode',
  '*.JWT_SECRET',
  '*.JWT_REFRESH_SECRET',
  '*.INTEGRATION_ENCRYPTION_KEY',
  '*.AI_INTERNAL_SERVICE_TOKEN',
  '*.INTERNAL_SERVICE_TOKEN',
  '*.OPENAI_API_KEY',
  '*.MONGODB_URI',
  '*.REDIS_URL',
  '*.AWS_SECRET_ACCESS_KEY'
];

const transport =
  env.NODE_ENV === 'development'
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname'
        }
      }
    : undefined;

export const logger = pino({
  level: env.isTest ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: redactPaths,
    censor: '[REDACTED]'
  },
  base: {
    service: 'exportmate-backend',
    env: env.NODE_ENV
  },
  transport
});
