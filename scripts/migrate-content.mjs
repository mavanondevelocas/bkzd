#!/usr/bin/env node
/**
 * Migrates root-level Markdown documents into `content/raw/` losslessly and
 * generates `content/manifest.json` with encoding, byte size and SHA-256.
 * `README.md` and `CHANGELOG.md` are project files and are never migrated.
 *
 * Usage:
 *   node scripts/migrate-content.mjs                       # migrate + write manifest
 *   node scripts/migrate-content.mjs --check               # verify files & manifest
 *   node scripts/migrate-content.mjs --generated-at=<ISO>  # pin manifest timestamp
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  mkdir,
  readdir,
  readFile,
  rename,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..');
const SOURCE_PATTERN = /^.+\.md$/u;
const EXCLUDED_NAMES = new Set(['README.md', 'CHANGELOG.md']);
const MANIFEST_VERSION = 1;
const ENCODING = 'UTF-8';

const rawDirFor = (root) => path.join(root, 'content', 'raw');
const manifestPathFor = (root) => path.join(root, 'content', 'manifest.json');

/** @param {string} name */
export function isMigratable(name) {
  return SOURCE_PATTERN.test(name) && !EXCLUDED_NAMES.has(name);
}

/**
 * Compute hex SHA-256 of a Buffer (or UTF-8 string).
 * @param {Buffer | string} input
 * @returns {string}
 */
export function sha256(input) {
  return createHash('sha256').update(input).digest('hex');
}

/**
 * Sort filenames deterministically using Unicode code-point order.
 * @param {string} a
 * @param {string} b
 */
export function compareNames(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Build a manifest entry for a raw document without touching the filesystem.
 * @param {string} fileName
 * @param {Buffer} buffer
 */
export function buildEntry(fileName, buffer) {
  return {
    originalName: fileName,
    path: `content/raw/${fileName}`,
    encoding: ENCODING,
    bytes: buffer.length,
    sha256: sha256(buffer),
  };
}

/**
 * Assert that a buffer decodes as strict UTF-8.
 * @param {Buffer} buffer
 * @param {string} label
 */
export function assertUtf8(buffer, label) {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new Error(`Invalid UTF-8 content in ${label}`);
  }
}

/**
 * Read every migratable document in `content/raw/`, ordered by filename, and
 * build the manifest object.
 * @param {string} [root]
 * @param {string} [generatedAt]
 */
export async function buildManifest(root = DEFAULT_ROOT, generatedAt) {
  const rawDir = rawDirFor(root);
  if (!existsSync(rawDir)) {
    throw new Error(`Missing raw content directory: ${rawDir}`);
  }
  const entries = [];
  const names = (await readdir(rawDir, { withFileTypes: true }))
    .filter((dirent) => dirent.isFile() && isMigratable(dirent.name))
    .map((dirent) => dirent.name)
    .sort(compareNames);

  for (const name of names) {
    const buffer = await readFile(path.join(rawDir, name));
    assertUtf8(buffer, name);
    entries.push(buildEntry(name, buffer));
  }

  return {
    version: MANIFEST_VERSION,
    generatedAt: generatedAt ?? new Date().toISOString(),
    encoding: ENCODING,
    count: entries.length,
    totalBytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
    files: entries,
  };
}

/**
 * Move matching root documents into `content/raw/` and regenerate the manifest.
 * Idempotent: already-migrated files are left untouched and hashed in place.
 * @param {string} [root]
 * @param {string} [generatedAt]
 */
export async function migrate(root = DEFAULT_ROOT, generatedAt) {
  const rawDir = rawDirFor(root);
  const manifestPath = manifestPathFor(root);
  await mkdir(rawDir, { recursive: true });
  const rootNames = (await readdir(root, { withFileTypes: true }))
    .filter((dirent) => dirent.isFile() && isMigratable(dirent.name))
    .map((dirent) => dirent.name)
    .sort(compareNames);
  const moved = [];

  for (const name of rootNames) {
    const source = path.join(root, name);
    const target = path.join(rawDir, name);
    if (existsSync(target)) {
      throw new Error(`Migration conflict: target already exists: ${target}`);
    }
    await rename(source, target);
    moved.push(name);
  }

  const manifest = await buildManifest(root, generatedAt);
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, ENCODING);
  return { moved, manifest };
}

/**
 * Validate that all manifest entries match on-disk content byte-for-byte.
 * @param {unknown} manifest
 * @param {string} [root]
 * @returns {Promise<string[]>} list of human-readable errors (empty = valid)
 */
export async function verify(manifest, root = DEFAULT_ROOT) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.files)) {
    return ['manifest.files is not an array'];
  }
  if (manifest.count !== manifest.files.length) {
    errors.push(`count mismatch: ${manifest.count} != ${manifest.files.length}`);
  }
  if (manifest.encoding !== ENCODING) {
    errors.push(`encoding mismatch: ${manifest.encoding}`);
  }
  let totalBytes = 0;
  const seen = new Set();

  for (const entry of manifest.files) {
    if (!entry || typeof entry.path !== 'string') {
      errors.push('invalid manifest entry');
      continue;
    }
    if (seen.has(entry.path)) {
      errors.push(`duplicate entry: ${entry.path}`);
    }
    seen.add(entry.path);
    const file = path.join(root, entry.path);
    if (!existsSync(file)) {
      errors.push(`missing: ${entry.path}`);
      continue;
    }
    const buffer = await readFile(file);
    totalBytes += buffer.length;
    if (buffer.length !== entry.bytes) {
      errors.push(`size mismatch: ${entry.path}`);
    }
    if (sha256(buffer) !== entry.sha256) {
      errors.push(`hash mismatch: ${entry.path}`);
    }
    if (entry.encoding !== ENCODING || entry.originalName !== path.basename(file)) {
      errors.push(`metadata mismatch: ${entry.path}`);
    }
    try {
      assertUtf8(buffer, entry.path);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : `invalid UTF-8: ${entry.path}`);
    }
  }
  if (manifest.totalBytes !== totalBytes) {
    errors.push(`totalBytes mismatch: ${manifest.totalBytes} != ${totalBytes}`);
  }
  return errors;
}

/** Parse `--generated-at=<ISO>` from CLI arguments. */
function parseGeneratedAt(argv) {
  const flag = argv.find((arg) => arg.startsWith('--generated-at='));
  if (!flag) return undefined;
  const value = flag.slice('--generated-at='.length);
  if (!Number.isNaN(Date.parse(value))) return value;
  throw new Error(`Invalid --generated-at value: ${value}`);
}

async function main() {
  const checkOnly = process.argv.includes('--check');
  const generatedAt = parseGeneratedAt(process.argv.slice(2));
  const manifestPath = manifestPathFor(DEFAULT_ROOT);
  if (checkOnly) {
    if (!existsSync(manifestPath)) {
      throw new Error(`Manifest not found: ${manifestPath}`);
    }
    const manifest = JSON.parse(await readFile(manifestPath, ENCODING));
    const errors = await verify(manifest);
    if (errors.length > 0) {
      throw new Error(`Verification failed:\n${errors.join('\n')}`);
    }
    console.log(`Verified ${manifest.count} raw documents (${manifest.totalBytes} bytes).`);
    return;
  }

  const { moved, manifest } = await migrate(DEFAULT_ROOT, generatedAt);
  console.log(
    `Migrated ${moved.length} documents; manifest records ${manifest.count} files (${manifest.totalBytes} bytes).`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
