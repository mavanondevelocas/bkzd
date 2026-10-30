/**
 * Stage 2 (parse): convert raw document bodies into metadata records without
 * touching the filesystem. Failures are converted into diagnostics so one bad
 * document never aborts the whole build.
 */
import { composeTitle, tryParseFileName } from '../parser/filename.mjs';
import { buildMetadata, assertMetadataShape } from '../parser/metadata.mjs';
import { resolveTitle } from '../parser/title.mjs';

/**
 * Parse one loaded document into a schema-conformant metadata record.
 * @param {object} entry manifest entry
 * @param {{ buffer: Buffer, text: string }} loaded
 */
export function parseDocument(entry, loaded) {
  const check = tryParseFileName(entry.originalName);
  if (!check.ok) {
    return {
      ok: false,
      diagnostic: { path: entry.path, fileName: entry.originalName, reason: check.error },
    };
  }
  try {
    const record = buildMetadata(entry, loaded.text);
    assertMetadataShape(record);
    return { ok: true, record };
  } catch (error) {
    return {
      ok: false,
      diagnostic: {
        path: entry.path,
        fileName: entry.originalName,
        reason: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

/**
 * Compose the canonical display title used as the filename fallback.
 * @param {object} parsed
 */
export { composeTitle, resolveTitle };
