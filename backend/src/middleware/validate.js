import { ApiError } from '../utils/ApiError.js';

/**
 * Validates req.body, req.params, and req.query against Zod schemas.
 * @param {{ body?: import('zod').ZodTypeAny, params?: import('zod').ZodTypeAny, query?: import('zod').ZodTypeAny }} schema
 */
export function validate(schema) {
  return (req, _res, next) => {
    const errors = [];

    for (const part of ['params', 'query', 'body']) {
      if (!schema[part]) continue;
      const result = schema[part].safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          errors.push({
            location: part,
            path: issue.path.join('.') || part,
            message: issue.message
          });
        }
      } else {
        req[part] = result.data;
      }
    }

    if (errors.length > 0) {
      return next(ApiError.unprocessable('Request validation failed', 'VALIDATION_ERROR', errors));
    }

    return next();
  };
}
