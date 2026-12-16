import { describe, expect, it } from 'vitest';
import {
  extractErrorMessage,
  formatBytes,
  formatCurrency,
  toProxyUrl,
} from '@/lib/format';

describe('format & proxy utilities', () => {
  it('formats currency and byte sizes reliably', () => {
    expect(formatCurrency(1250.5, 'USD')).toContain('1,250.50');
    expect(formatCurrency(null, 'USD')).toBe('—');
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
  });

  it('converts internal backend signed storage URLs to same-origin BFF proxy URLs while keeping S3 presigned URLs intact', () => {
    expect(toProxyUrl('/api/v1/documents/storage/upload?token=abc')).toBe(
      '/api/proxy/documents/storage/upload?token=abc'
    );
    expect(toProxyUrl('http://127.0.0.1:5000/api/v1/documents/storage/download?token=xyz')).toBe(
      '/api/proxy/documents/storage/download?token=xyz'
    );
    expect(toProxyUrl('https://my-bucket.s3.amazonaws.com/file.pdf?X-Amz-Signature=123')).toBe(
      'https://my-bucket.s3.amazonaws.com/file.pdf?X-Amz-Signature=123'
    );
  });

  it('extracts structured Zod validation error details cleanly', () => {
    const err = {
      response: {
        data: {
          error: {
            message: 'Validation error',
            details: [{ path: 'buyerName', message: 'Required' }],
          },
        },
      },
    };
    expect(extractErrorMessage(err)).toBe('buyerName: Required');
  });
});
