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
