/**
 * Extracts normalized client & correlation metadata from an Express request.
 */
export function extractRequestMeta(req) {
  return {
    requestId: req.id || null,
    ipAddress: req.ip || req.socket?.remoteAddress || 'unknown',
    userAgent: req.get('user-agent') || 'unknown'
  };
}
