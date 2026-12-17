import rateLimit from 'express-rate-limit';
import { env } from '../config/environment.js';

function createRateLimitHandler(message) {
  return (req, res) => {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message
      },
      requestId: req.id || null
    });
  };
}

export const generalRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: createRateLimitHandler('Too many requests. Please slow down and try again later.')
});

export const authRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.AUTH_RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: createRateLimitHandler(
    'Too many authentication attempts. Please try again later.'
  )
});

export const aiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: Math.max(30, Math.min(120, env.RATE_LIMIT_MAX_REQUESTS)),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: createRateLimitHandler(
    'Too many AI assistant requests. Please wait a moment before trying again.'
  )
});
