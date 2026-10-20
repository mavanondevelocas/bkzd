#!/usr/bin/env node
/**
 * Generate `content/index.json` from `content/manifest.json` and raw documents.
 * Files whose names cannot be parsed are reported in `diagnostics` without
 * aborting, so the index stays reproducible over the entire archive.
 *
 * Usage:
 *   node scripts/build-index.mjs                       # write content/index.json
 *   node scripts/build-index.mjs --check               # verify existing index
 *   node scripts/build-index.mjs --generated-at=<ISO>  # pin timestamp
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  assertMetadataShape,
  buildMetadata,
  ENCODING,
  SCHEMA_VERSION,
  SOURCE_DOCUMENT,
} from '../src/core/parser/metadata.mjs';
import { tryParseFileName } from '../src/core/parser/filename.mjs';
import { assertUtf8, sha256 } from '../scripts/migrate-content.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..');
const INDEX_VERSION = 1;

const manifestPathFor = (root) => path.join(root, 'content', 'manifest.json');
const indexPathFor = (root) => path.join(root, 'content', 'index.json');

/**
 * Compute the full metadata index from a manifest object and a body reader.
 * @param {{ files: Array<{ originalName: string, path: string, bytes: number, sha256: string, encoding: string }> }} manifest
 * @param {(entry: object) => Promise<string>} readBody
 */
export async function buildIndexData(manifest, readBody) {
  if (!manifest || !Array.isArray(manifest.files)) {
    throw new Error('Invalid manifest: files array is required');
  }

  const items = [];
  const diagnostics = [];
  const seenIds = new Map();

  for (const entry of manifest.files) {
    const check = tryParseFileName(entry.originalName);
    if (!check.ok) {
      diagnostics.push({ path: entry.path, fileName: entry.originalName, reason: check.error });
      continue;
    }
    const buffer = await readBody(entry);
    assertUtf8(buffer, entry.path);
    if (buffer.length !== entry.bytes || sha256(buffer) !== entry.sha256) {
      throw new Error(`Manifest hash/size mismatch for ${entry.path}`);
    }

    const record = buildMetadata(entry, new TextDecoder('utf-8', { fatal: true }).decode(buffer));
    assertMetadataShape(record);
    const prior = seenIds.get(record.id);
    if (prior) {
      record.id = `${record.id}-2`;
      let suffix = 3;
      while (seenIds.has(record.id)) {
        record.id = `${prior.base}-${suffix++}`;
      }
      diagnostics.push({
        path: entry.path,
        fileName: entry.originalName,
        reason: `Duplicate id base "${prior.base}", assigned "${record.id}"`,
      });
    }
    seenIds.set(record.id, { base: prior ? prior.base : record.id });
    items.push(record);
  }

  const byYear = {};
  const byChannel = {};
  const bySource = {};
  for (const item of items) {
    const yearKey = item.year === null ? 'unknown' : String(item.year);
    byYear[yearKey] = (byYear[yearKey] ?? 0) + 1;
    byChannel[item.channel] = (byChannel[item.channel] ?? 0) + 1;
    bySource[item.source] = (bySource[item.source] ?? 0) + 1;
  }

  return {
    version: INDEX_VERSION,
    schemaVersion: SCHEMA_VERSION,
    generatedAt: undefined,
    encoding: ENCODING,
    sourceManifest: SOURCE_DOCUMENT,
    schema: 'config/metadata-schema.json',
    count: items.length,
    skipped: diagnostics.length,
    facets: {
      years: sortCounts(byYear),
      channels: sortCounts(byChannel),
      sources: sortCounts(bySource),
    },
    items,
    diagnostics,
  };
}

/** @param {Record<string, number>} counts */
function sortCounts(counts) {
  return Object.fromEntries(
    Object.entries(counts).sort(([a, ca], [b, cb]) => (cb - ca) || (a < b ? -1 : a > b ? 1 : 0)),
  );
}

/**
 * Build the index for a workspace root, reading raw files from disk.
 * @param {string} root
 * @param {string} [generatedAt]
 */
export async function buildIndex(root = DEFAULT_ROOT, generatedAt) {
  const manifestPath = manifestPathFor(root);
  if (!existsSync(manifestPath)) {
    throw new Error(`Missing manifest: ${manifestPath}`);
  }
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const data = await buildIndexData(manifest, (entry) =>
    readFile(path.join(root, entry.path.split('/').join(path.sep))),
  );
  return { ...data, generatedAt: generatedAt ?? new Date().toISOString() };
}

/**
 * Compare a generated index against an existing index file (ignoring timestamp).
 * @param {object} expected
 * @param {object} actual
 */
export function indexesEqual(expected, actual) {
  if (!expected || !actual) return false;
  const { generatedAt: _a, ...lhs } = expected;
  const { generatedAt: _b, ...rhs } = actual;
  return JSON.stringify(lhs) === JSON.stringify(rhs);
}

/** CLI entry point. */
export async function main(argv = process.argv.slice(2)) {
  const check = argv.includes('--check');
  const timeArg = argv.find((arg) => arg.startsWith('--generated-at='));
  const generatedAt = timeArg ? timeArg.slice('--generated-at='.length) : undefined;
  const index = await buildIndex(DEFAULT_ROOT, generatedAt);
  const indexPath = indexPathFor(DEFAULT_ROOT);

  if (check) {
    if (!existsSync(indexPath)) {
      throw new Error(`Index not found: ${indexPath}`);
    }
    const current = JSON.parse(await readFile(indexPath, 'utf8'));
    if (!indexesEqual(index, current)) {
      throw new Error('content/index.json is out of date; run node scripts/build-index.mjs');
    }
    return { ok: true, index, mode: 'check' };
  }

  await mkdir(path.dirname(indexPath), { recursive: true });
  await writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  return { ok: true, index, mode: 'write' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
    .then(({ index }) => {
      console.log(
        `Indexed ${index.count} document(s), skipped ${index.skipped} unparseable name(s) -> content/index.json`,
      );
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
