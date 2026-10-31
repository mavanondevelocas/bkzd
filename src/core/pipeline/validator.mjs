/**
 * Stage 3 (validate): enforce manifest integrity, UTF-8 decoding, hash/size
 * agreement and stable identifiers before records enter the index.
 */
import { assertUtf8, sha256 } from '../hash.mjs';

/** Validate manifest-level invariants up front (order, duplicates, limits). */
export function validateManifest(manifest, config) {
  if (!manifest || !Array.isArray(manifest.files)) {
    throw new Error('Invalid manifest: files array is required');
  }
  const limits = config?.validation ?? {};
  const maxDocuments = limits.maxDocuments ?? 10000;
  if (manifest.files.length > maxDocuments) {
    throw new Error(`Manifest exceeds maxDocuments limit (${maxDocuments})`);
  }

  const errors = [];
  const seen = new Set();
  for (const [index, entry] of manifest.files.entries()) {
    if (!entry || typeof entry !== 'object') {
      errors.push(`files[${index}]: invalid entry`);
      continue;
    }
    if (typeof entry.path !== 'string' || !entry.path.startsWith('content/raw/') || !entry.path.endsWith('.md')) {
      errors.push(`files[${index}]: invalid path "${entry.path}"`);
    }
    if (typeof entry.originalName !== 'string' || !entry.originalName.length) {
      errors.push(`files[${index}]: invalid originalName`);
    }
    if (limits.rejectDuplicateManifestPaths !== false && seen.has(entry.path)) {
      errors.push(`files[${index}]: duplicate path "${entry.path}"`);
    }
    seen.add(entry.path);
    if (!Number.isInteger(entry.bytes) || entry.bytes < 0) {
      errors.push(`files[${index}]: invalid bytes in ${entry.path}`);
    }
    if (typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/u.test(entry.sha256)) {
      errors.push(`files[${index}]: invalid sha256 in ${entry.path}`);
    }
    if (entry.encoding && entry.encoding !== 'UTF-8') {
      errors.push(`files[${index}]: unsupported encoding in ${entry.path}`);
    }
  }
  if (typeof manifest.count === 'number' && manifest.count !== manifest.files.length) {
    errors.push(`count mismatch: ${manifest.count} != ${manifest.files.length}`);
  }
  if (errors.length) {
    throw new Error(`Manifest validation failed:\n- ${errors.join('\n- ')}`);
  }
  return manifest;
}

/** Verify raw bytes match the manifest digest, byte length and strict UTF-8. */
export function validateDocumentBytes(entry, buffer, config) {
  const limits = config?.validation ?? {};
  if (limits.strictUtf8 !== false) {
    assertUtf8(buffer, entry.path);
  }
  if (limits.verifyHash !== false) {
    if (buffer.length !== entry.bytes || sha256(buffer) !== entry.sha256) {
      throw new Error(`Manifest hash/size mismatch for ${entry.path}`);
    }
  }
  return buffer;
}

/**
 * Resolve duplicate metadata identifiers deterministically based on the
 * already-seen order of documents.
 * @param {string} id
 * @param {Map<string, string>} seenIds maps assigned id -> original base id
 */
export function assignUniqueId(id, seenIds) {
  const isDuplicate = seenIds.has(id);
  let candidate = id;
  let suffix = 2;
  while (seenIds.has(candidate)) {
    candidate = `${id}-${suffix}`;
    suffix += 1;
  }
  seenIds.set(candidate, id);
  return { id: candidate, duplicateOf: isDuplicate ? id : null };
}
