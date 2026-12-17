import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { env } from '../config/environment.js';
import { ApiError } from './ApiError.js';

function deriveKeyBuffer(rawSecret) {
  if (!rawSecret) return null;
  return crypto.createHash('sha256').update(String(rawSecret)).digest();
}

function getPrimaryEncryptionKeyBuffer() {
  const raw = process.env.INTEGRATION_ENCRYPTION_KEY || env.INTEGRATION_ENCRYPTION_KEY;
  if (!raw) {
    if (env.isProduction) {
      throw ApiError.internal(
        'INTEGRATION_ENCRYPTION_KEY is required in production to protect stored credentials',
        'ENCRYPTION_KEY_MISSING'
      );
    }
    return crypto.createHash('sha256').update(`dev-vault:${env.JWT_SECRET}`).digest();
  }
  return deriveKeyBuffer(raw);
}

function getCandidateDecryptionKeys() {
  const keys = [getPrimaryEncryptionKeyBuffer()];
  const prevRaw =
    process.env.INTEGRATION_ENCRYPTION_KEY_PREVIOUS || env.INTEGRATION_ENCRYPTION_KEY_PREVIOUS;
  if (prevRaw) {
    keys.push(deriveKeyBuffer(prevRaw));
  }
  return keys.filter(Boolean);
}

export function encryptSecret(plainText) {
  if (plainText === null || plainText === undefined || plainText === '') return '';
  const key = getPrimaryEncryptionKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v2:${iv.toString('hex')}.${authTag.toString('hex')}.${encrypted.toString('hex')}`;
}

function decryptWithKey(parts, key) {
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const plain = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return plain.toString('utf8');
}

export function decryptSecret(cipherText) {
  if (!cipherText) return '';
  const raw = String(cipherText);
  const normalized = raw.startsWith('v2:') ? raw.slice(3) : raw;
  const parts = normalized.split('.');
  if (parts.length !== 3) {
    throw ApiError.internal('Corrupted encrypted credential payload', 'INVALID_ENCRYPTED_SECRET');
  }

  for (const key of getCandidateDecryptionKeys()) {
    try {
      return decryptWithKey(parts, key);
    } catch {
      // Try rotated fallback key if primary key fails
    }
  }
  throw ApiError.internal('Failed decrypting credential payload with active or previous keys', 'INVALID_ENCRYPTED_SECRET');
}

export function signWebhookPayload({ secret, timestamp, payloadJson }) {
  const signingKey = secret || env.WEBHOOK_SIGNING_SECRET || 'default-webhook-key';
  const signedString = `${timestamp}.${payloadJson}`;
  const hmac = crypto.createHmac('sha256', signingKey).update(signedString).digest('hex');
  return `t=${timestamp},v1=${hmac}`;
}

export function verifyWebhookSignature({ secret, signatureHeader, payloadJson, toleranceSeconds = 300 }) {
  if (!signatureHeader) return false;
  const parts = Object.fromEntries(
    String(signatureHeader)
      .split(',')
      .map((kv) => kv.split('='))
      .filter((p) => p.length === 2)
  );
  const ts = Number(parts.t);
  if (!Number.isFinite(ts)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - ts) > toleranceSeconds) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${ts}.${payloadJson}`)
    .digest('hex');
  if (!parts.v1 || parts.v1.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(parts.v1, 'utf8'), Buffer.from(expected, 'utf8'));
}

export function isPrivateOrLocalIp(host) {
  const lower = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '169.254.169.254'
  ) {
    return true;
  }
  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const p = lower.split('.').map(Number);
    if (p[0] === 10 || p[0] === 127 || p[0] === 0) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true; // CGNAT 100.64.0.0/10
  } else if (ipType === 6) {
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:169.254.') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    ) {
      return true;
    }
  }
  return false;
}

export function validateWebhookUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw ApiError.unprocessable('Invalid webhook URL format', 'INVALID_WEBHOOK_URL');
  }

  if (parsed.protocol !== 'https:') {
    throw ApiError.unprocessable('Webhook endpoints must use HTTPS', 'WEBHOOK_HTTPS_REQUIRED');
  }

  if (isPrivateOrLocalIp(parsed.hostname)) {
    throw ApiError.forbidden(
      'Webhook destination cannot target private, loopback, or link-local IP addresses (SSRF blocked)',
      'WEBHOOK_SSRF_BLOCKED'
    );
  }

  return parsed.toString();
}

/**
 * Resolves hostname via DNS and verifies no A/AAAA record points to private/loopback/metadata IPs
 * (prevents DNS-rebinding SSRF attacks on outbound webhook or external API calls).
 */
export async function assertSafeExternalUrlDns(rawUrl) {
  const safeUrl = validateWebhookUrl(rawUrl);
  const parsed = new URL(safeUrl);

  if (net.isIP(parsed.hostname)) {
    return safeUrl;
  }

  let resolved;
  try {
    resolved = await dns.lookup(parsed.hostname, { all: true });
  } catch {
    throw ApiError.unprocessable(`Unable to resolve webhook hostname "${parsed.hostname}"`, 'WEBHOOK_DNS_FAILED');
  }

  for (const record of resolved || []) {
    if (isPrivateOrLocalIp(record.address)) {
      throw ApiError.forbidden(
        'Webhook hostname resolves to private/internal IP space (DNS-rebinding SSRF blocked)',
        'WEBHOOK_SSRF_BLOCKED'
      );
    }
  }

  return safeUrl;
}
