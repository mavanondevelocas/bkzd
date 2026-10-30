/**
 * Stage 4 (index): assemble deterministic index data from validated metadata
 * records and diagnostics, including sorted facets and unique identifiers.
 */
import { compareNames } from '../hash.mjs';
import { ENCODING, SCHEMA_VERSION, SOURCE_DOCUMENT } from '../parser/metadata.mjs';
import { assignUniqueId } from './validator.mjs';

export const INDEX_VERSION = 1;
export const SCHEMA_REFERENCE = 'config/metadata-schema.json';

/** Sort count maps by descending count, then ascending key name. */
export function sortCounts(counts) {
  return Object.fromEntries(
    Object.entries(counts).sort(([a, ca], [b, cb]) => (cb - ca) || compareNames(a, b)),
  );
}

/**
 * Sort metadata records by a configurable key with a deterministic tiebreaker.
 * @param {Array<object>} items
 * @param {'path' | 'id' | 'fileName'} order
 */
export function sortItems(items, order = 'path') {
  const key = ['path', 'id', 'fileName'].includes(order) ? order : 'path';
  return [...items].sort((a, b) => compareNames(a[key], b[key]) || compareNames(a.path, b.path));
}

/**
 * Assemble the complete index payload.
 * @param {{ records: Array<object>, diagnostics: Array<object> }} parsed
 * @param {object} config
 */
export function buildIndexPayload(parsed, config) {
  const output = config?.output ?? {};
  const seenIds = new Map();
  const records = [];

  for (const record of parsed.records) {
    const resolved = assignUniqueId(record.id, seenIds);
    if (resolved.duplicateOf) {
      parsed.diagnostics.push({
        path: record.path,
        fileName: record.fileName,
        reason: `Duplicate id base "${resolved.duplicateOf}", assigned "${resolved.id}"`,
      });
    }
    records.push({ ...record, id: resolved.id });
  }

  const byYear = {};
  const byChannel = {};
  const bySource = {};
  for (const item of records) {
    const yearKey = item.year === null ? 'unknown' : String(item.year);
    byYear[yearKey] = (byYear[yearKey] ?? 0) + 1;
    byChannel[item.channel] = (byChannel[item.channel] ?? 0) + 1;
    bySource[item.source] = (bySource[item.source] ?? 0) + 1;
  }

  const diagnostics = [...parsed.diagnostics].sort(
    (a, b) => compareNames(a.path, b.path) || compareNames(a.reason, b.reason),
  );

  return {
    version: INDEX_VERSION,
    schemaVersion: SCHEMA_VERSION,
    generatedAt: undefined,
    encoding: ENCODING,
    sourceManifest: SOURCE_DOCUMENT,
    schema: SCHEMA_REFERENCE,
    count: records.length,
    skipped: diagnostics.length,
    facets: {
      years: sortCounts(byYear),
      channels: sortCounts(byChannel),
      sources: sortCounts(bySource),
    },
    items: sortItems(records, output.itemOrder),
    diagnostics,
  };
}

/**
 * Compare two index payloads ignoring their `generatedAt` timestamps.
 * @param {object} expected
 * @param {object} actual
 */
export function indexesEqual(expected, actual) {
  if (!expected || !actual) return false;
  const { generatedAt: _a, ...lhs } = expected;
  const { generatedAt: _b, ...rhs } = actual;
  return JSON.stringify(lhs) === JSON.stringify(rhs);
}
