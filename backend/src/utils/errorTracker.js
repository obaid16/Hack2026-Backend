import { env } from '../config/environment.js';
import { logger } from '../config/logger.js';

/**
 * Optional error-tracking adapter (e.g., Sentry DSN compatible metadata reporter).
 * Never requires an external paid provider in local development or tests,
 * and never transmits passwords, tokens, or secrets.
 */
class ErrorTracker {
  isConfigured() {
    return Boolean(env.SENTRY_DSN);
  }

  getStatus() {
    return {
      configured: this.isConfigured(),
      status: this.isConfigured() ? 'configured' : 'pending_configuration'
    };
  }

  async captureException(err, context = {}) {
    if (!this.isConfigured() || env.isTest) {
      return { captured: false, mode: 'local_logger_only' };
    }

    try {
      // Safe structured diagnostic hook ready for Sentry SDK or OTLP collector forwarding
      logger.error(
        {
          errorTracker: 'sentry-adapter',
          errorName: err?.name || 'Error',
          errorCode: context.code || 'INTERNAL_ERROR',
          requestId: context.requestId || null,
          method: context.method || null,
          url: context.url || null
        },
        'Exception flagged for configured error tracker'
      );
      return { captured: true, mode: 'sentry_dsn_configured' };
    } catch {
      return { captured: false, mode: 'tracker_error' };
    }
  }
}

export const errorTracker = new ErrorTracker();
