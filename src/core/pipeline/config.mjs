/**
 * Load and validate `config/pipeline.json` with safe defaults for missing keys.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assertLogLevel } from '../../adapters/logger.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CONFIG_PATH = path.resolve(__dirname, '..', '..', '..', 'config', 'pipeline.json');

export const DEFAULT_PIPELINE_CONFIG = Object.freeze({
  version: 1,
  paths: {
    manifest: 'content/manifest.json',
    index: 'content/index.json',
    rawDir: 'content/raw',
  },
  encoding: 'UTF-8',
  output: {
    indent: 2,
    trailingNewline: true,
    itemOrder: 'path',
    facetOrder: 'count-desc-name-asc',
    diagnosticOrder: 'path',
  },
  validation: {
    strictUtf8: true,
    verifyHash: true,
    rejectDuplicateManifestPaths: true,
    maxDocuments: 10000,
  },
  logging: { level: 'info' },
});
