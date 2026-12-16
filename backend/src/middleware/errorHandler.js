import { env } from '../config/environment.js';
import { logger } from '../config/logger.js';
import { ApiError } from '../utils/ApiError.js';
import { errorTracker } from '../utils/errorTracker.js';

export function notFoundHandler(req, _res, next) {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`, 'ROUTE_NOT_FOUND'));
}

export function errorHandler(err, req, res, _next) {
  let normalizedError = err;

  // Mongoose duplicate key error
  if (err?.code === 11000) {
    const duplicateFields = err.keyPattern ? Object.keys(err.keyPattern) : [];
    normalizedError = ApiError.conflict(
      duplicateFields.length
        ? `Duplicate value for ${duplicateFields.join(', ')}`
        : 'Resource already exists',
      'DUPLICATE_KEY',
      duplicateFields
    );
  } else if (err?.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e) => ({
      path: e.path,
      message: e.message
    }));
    normalizedError = ApiError.unprocessable('Database validation failed', 'DB_VALIDATION_ERROR', details);
  } else if (err?.name === 'CastError') {
    normalizedError = ApiError.badRequest(`Invalid ${err.path || 'identifier'}`, 'INVALID_ID');
  } else if (err?.type === 'entity.parse.failed') {
    normalizedError = ApiError.badRequest('Malformed JSON request body', 'INVALID_JSON');
  } else if (!(err instanceof ApiError)) {
    normalizedError = ApiError.internal(
      env.isProduction ? 'An unexpected internal error occurred' : err.message || 'Internal error'
    );
  }

  const logPayload = {
    requestId: req.id || null,
    method: req.method,
    url: req.originalUrl,
    statusCode: normalizedError.statusCode,
    code: normalizedError.code
  };

  if (normalizedError.statusCode >= 500) {
    logger.error({ ...logPayload, err }, normalizedError.message);
    void errorTracker.captureException(err, logPayload);
  } else {
    logger.warn(logPayload, normalizedError.message);
  }

  const responseBody = {
    success: false,
    error: {
      code: normalizedError.code,
      message: normalizedError.message
    },
    requestId: req.id || null
  };

  if (normalizedError.details) {
    responseBody.error.details = normalizedError.details;
  }

  if (!env.isProduction && normalizedError.statusCode >= 500 && err?.stack) {
    responseBody.error.stack = err.stack;
  }

  return res.status(normalizedError.statusCode).json(responseBody);
}
