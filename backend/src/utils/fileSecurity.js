import crypto from 'node:crypto';
import path from 'node:path';
import { ApiError } from './ApiError.js';

export const ALLOWED_DOCUMENT_FORMATS = Object.freeze({
  pdf: ['application/pdf'],
  doc: ['application/msword'],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip'
  ],
  xls: ['application/vnd.ms-excel'],
  xlsx: [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip'
  ],
  csv: ['text/csv', 'application/csv', 'text/plain'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png: ['image/png'],
  webp: ['image/webp']
});

export const ALLOWED_EXTENSIONS = Object.freeze(Object.keys(ALLOWED_DOCUMENT_FORMATS));

/**
 * Validates and sanitizes a client-provided filename.
 * Rejects path traversal attempts, null bytes, and disallowed extensions.
 */
export function validateAndSanitizeFilename(rawFileName, declaredMimeType) {
  if (typeof rawFileName !== 'string' || !rawFileName.trim()) {
    throw ApiError.unprocessable('originalFileName is required', 'INVALID_FILENAME');
  }

  const trimmed = rawFileName.trim();

  if (
    trimmed.includes('\0') ||
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\')
  ) {
    throw ApiError.unprocessable(
      'Invalid filename: path traversal or directory separators are not allowed',
      'INVALID_FILENAME_PATH_TRAVERSAL'
    );
  }

  const ext = path.extname(trimmed).slice(1).toLowerCase();
  if (!ext || !ALLOWED_DOCUMENT_FORMATS[ext]) {
    throw ApiError.unprocessable(
      `File extension ".${ext || 'unknown'}" is not allowed. Supported formats: ${ALLOWED_EXTENSIONS.join(', ')}`,
      'UNSUPPORTED_FILE_EXTENSION'
    );
  }

  const normalizedMime = String(declaredMimeType || '')
    .trim()
    .toLowerCase()
    .split(';')[0];

  if (!ALLOWED_DOCUMENT_FORMATS[ext].includes(normalizedMime)) {
    throw ApiError.unprocessable(
      `MIME type "${normalizedMime}" is not allowed for .${ext} files`,
      'UNSUPPORTED_MIME_TYPE'
    );
  }

  const baseName = path
    .basename(trimmed, path.extname(trimmed))
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 80) || 'document';

  const sanitizedOriginal = `${baseName}.${ext}`;
  const storedFileName = `${crypto.randomUUID()}-${sanitizedOriginal}`;

  return {
    originalFileName: trimmed,
    sanitizedOriginal,
    storedFileName,
    fileExtension: ext,
    mimeType: normalizedMime
  };
}

/**
 * Generates backend-controlled private storage key.
 */
export function buildDocumentStorageKey({ companyId, documentId, versionNumber, storedFileName }) {
  return `companies/${companyId}/documents/${documentId}/versions/${versionNumber}/${storedFileName}`;
}

/**
 * Computes SHA-256 hex digest of a Buffer.
 */
export function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function startsWithBytes(buf, bytes) {
  if (buf.length < bytes.length) return false;
  return bytes.every((b, idx) => buf[idx] === b);
}

/**
 * Verifies uploaded file bytes against executable signatures and expected magic bytes.
 */
export function inspectFileBuffer(buffer, expectedExtension) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw ApiError.unprocessable('Uploaded file is empty', 'EMPTY_FILE');
  }

  // Reject PE/DOS (MZ), ELF, Mach-O, and shebang scripts
  if (
    startsWithBytes(buffer, [0x4d, 0x5a]) || // MZ
    startsWithBytes(buffer, [0x7f, 0x45, 0x4c, 0x46]) || // \x7FELF
    startsWithBytes(buffer, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(buffer, [0xcf, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(buffer, [0x23, 0x21]) // #!
  ) {
    throw ApiError.unprocessable(
      'Executable or script file signatures are strictly prohibited',
      'DANGEROUS_FILE_SIGNATURE'
    );
  }

  const ext = String(expectedExtension || '').toLowerCase();

  switch (ext) {
    case 'pdf': {
      const header = buffer.subarray(0, 5).toString('ascii');
      if (header !== '%PDF-') {
        throw ApiError.unprocessable(
          'Uploaded file content does not match PDF signature',
          'FILE_SIGNATURE_MISMATCH'
        );
      }
      return 'application/pdf';
    }
    case 'png': {
      if (!startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
        throw ApiError.unprocessable(
          'Uploaded file content does not match PNG signature',
          'FILE_SIGNATURE_MISMATCH'
        );
      }
      return 'image/png';
    }
    case 'jpg':
    case 'jpeg': {
      if (!startsWithBytes(buffer, [0xff, 0xd8, 0xff])) {
        throw ApiError.unprocessable(
          'Uploaded file content does not match JPEG signature',
          'FILE_SIGNATURE_MISMATCH'
        );
      }
      return 'image/jpeg';
    }
    case 'webp': {
      const riff = buffer.subarray(0, 4).toString('ascii');
      const webp = buffer.subarray(8, 12).toString('ascii');
      if (riff !== 'RIFF' || webp !== 'WEBP') {
        throw ApiError.unprocessable(
          'Uploaded file content does not match WEBP signature',
          'FILE_SIGNATURE_MISMATCH'
        );
      }
      return 'image/webp';
    }
    case 'docx':
    case 'xlsx': {
      if (!startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04])) {
        throw ApiError.unprocessable(
          `Uploaded file content does not match .${ext} archive signature`,
          'FILE_SIGNATURE_MISMATCH'
        );
      }
      return ext === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }
    case 'doc':
    case 'xls': {
      if (!startsWithBytes(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
        throw ApiError.unprocessable(
          `Uploaded file content does not match .${ext} compound document signature`,
          'FILE_SIGNATURE_MISMATCH'
        );
      }
      return ext === 'doc' ? 'application/msword' : 'application/vnd.ms-excel';
    }
    case 'csv': {
      if (buffer.includes(0x00)) {
        throw ApiError.unprocessable(
          'Binary null bytes detected in CSV file',
          'FILE_SIGNATURE_MISMATCH'
        );
      }
      return 'text/csv';
    }
    default:
      throw ApiError.unprocessable(`Unsupported extension .${ext}`, 'UNSUPPORTED_FILE_EXTENSION');
  }
}
