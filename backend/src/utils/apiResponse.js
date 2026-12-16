/**
 * Standardized API response helpers.
 */

export function sendSuccess(res, { statusCode = 200, message = 'OK', data = null, meta = null } = {}) {
  const payload = {
    success: true,
    message,
    data
  };

  if (meta) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}

export function sendCreated(res, { message = 'Created', data = null, meta = null } = {}) {
  return sendSuccess(res, { statusCode: 201, message, data, meta });
}
