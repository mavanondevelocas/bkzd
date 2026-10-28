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
