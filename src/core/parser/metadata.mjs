/**
 * Build schema-conformant metadata records for archived documents.
 */
import { slugify } from '../normalize/text.mjs';
import { composeTitle, parseFileName } from './filename.mjs';
import { resolveTitle } from './title.mjs';

export const SCHEMA_VERSION = 1;
export const ENCODING = 'UTF-8';
export const SOURCE_DOCUMENT = 'content/manifest.json';

/** @typedef {import('./filename.mjs').FileNameParts} FileNameParts */

/**
 * Build a metadata record from a manifest file entry and its decoded body.
 * @param {{ originalName: string, path: string, bytes: number, sha256: string, encoding?: string }} entry
 * @param {string} body
 */
export function buildMetadata(entry, body) {
  if (!entry || typeof entry.originalName !== 'string' || typeof entry.path !== 'string') {
    throw new TypeError('buildMetadata requires a manifest entry with originalName and path');
  }
  if (typeof body !== 'string') {
    throw new TypeError('buildMetadata requires the decoded document body as a string');
  }
  if (entry.encoding && entry.encoding !== ENCODING) {
    throw new Error(`Unsupported encoding ${entry.encoding} in ${entry.originalName}`);
  }
  if (typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/u.test(entry.sha256)) {
    throw new Error(`Invalid sha256 digest in ${entry.originalName}`);
  }
  if (!Number.isInteger(entry.bytes) || entry.bytes < 0) {
    throw new Error(`Invalid byte count in ${entry.originalName}`);
  }

  const parsed = parseFileName(entry.originalName);
  const filenameTitle = composeTitle(parsed);
  const titleInfo = resolveTitle(body, filenameTitle);
  const id = slugify([
    parsed.year ?? 'nd',
    parsed.channel,
    parsed.topic,
    parsed.source,
  ].join('-'));

  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    path: entry.path,
    fileName: entry.originalName,
    year: parsed.year,
    channel: parsed.channel,
    topic: parsed.topic,
    source: parsed.source,
    title: titleInfo.title,
    normalizedTitle: titleInfo.normalizedTitle,
    titleOrigin: titleInfo.titleOrigin,
    sourceDocument: SOURCE_DOCUMENT,
    bytes: entry.bytes,
    sha256: entry.sha256,
    encoding: ENCODING,
  };
}

/**
 * Minimal structural validator for a metadata record (no JSON Schema runtime
 * dependency). Used in tests and index generation for defensive checks.
 * @param {Record<string, unknown>} record
 */
export function assertMetadataShape(record) {
  const required = [
    'schemaVersion', 'id', 'path', 'fileName', 'year', 'channel',
    'topic', 'source', 'title', 'normalizedTitle', 'sourceDocument',
    'bytes', 'sha256', 'encoding',
  ];
  for (const key of required) {
    if (!(key in record)) throw new Error(`Missing metadata field: ${key}`);
  }
  if (record.schemaVersion !== SCHEMA_VERSION) throw new Error('Unsupported schemaVersion');
  if (record.encoding !== ENCODING) throw new Error('Unsupported encoding');
  if (record.sourceDocument !== SOURCE_DOCUMENT) throw new Error('Invalid sourceDocument');
  if (typeof record.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/u.test(record.id)) {
    throw new Error('Invalid metadata id');
  }
  if (typeof record.path !== 'string' || !/^content\/raw\/[^/]+\.md$/u.test(record.path)) {
    throw new Error('Invalid metadata path');
  }
  if (record.year !== null && (!Number.isInteger(record.year) || record.year < 1900 || record.year > 2100)) {
    throw new Error('Invalid metadata year');
  }
  for (const key of ['channel', 'topic', 'source', 'title', 'normalizedTitle']) {
    if (typeof record[key] !== 'string' || !record[key].trim()) {
      throw new Error(`Invalid metadata ${key}`);
    }
  }
  if (!Number.isInteger(record.bytes) || record.bytes < 0) throw new Error('Invalid metadata bytes');
  if (typeof record.sha256 !== 'string' || !/^[0-9a-f]{64}$/u.test(record.sha256)) {
    throw new Error('Invalid metadata sha256');
  }
  return true;
}
