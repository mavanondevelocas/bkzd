/**
 * Deterministic text primitives shared by the migration script and pipeline
 * validation. Kept dependency-free so it can be reused by any adapter.
 */
import { createHash } from 'node:crypto';

/** Compute the lowercase hex SHA-256 digest of a Buffer or UTF-8 string. */
export function sha256(input) {
  return createHash('sha256').update(input).digest('hex');
}

/** Compare strings using Unicode code-point order (locale independent). */
export function compareNames(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    throw new TypeError('compareNames expects two strings');
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Assert that a buffer decodes as strict UTF-8. */
export function assertUtf8(buffer, label = 'content') {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError(`assertUtf8 expects a Buffer for ${label}`);
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new Error(`Invalid UTF-8 content in ${label}`);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
}
