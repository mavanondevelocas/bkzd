#!/usr/bin/env node
/**
 * Unified CLI for the content pipeline:
 *   node src/cli/index.mjs build [--dry-run] [--generated-at=<ISO>] [--config=<path>]
 *   node src/cli/index.mjs check [--generated-at=<ISO>] [--config=<path>]
 *   node src/cli/index.mjs list [--format=table|paths|json] [--generated-at=<ISO>] [--config=<path>]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { executeCommand } from '../core/pipeline/pipeline.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT = path.resolve(__dirname, '..', '..');

/** Parse CLI flags into pipeline options. */
export function parseArgs(argv = []) {
  const options = { root: DEFAULT_ROOT };
  const unknown = [];
  for (const arg of argv) {
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg.startsWith('--generated-at=')) {
      const value = arg.slice('--generated-at='.length);
      if (Number.isNaN(Date.parse(value))) {
        throw new Error(`Invalid --generated-at value: ${value}`);
      }
      options.generatedAt = value;
    } else if (arg.startsWith('--config=')) {
      options.configPath = arg.slice('--config='.length);
    } else if (arg.startsWith('--format=')) {
      options.format = arg.slice('--format='.length);
    } else {
      unknown.push(arg);
    }
  }
  if (unknown.length) {
    throw new Error(`Unknown argument(s): ${unknown.join(', ')}`);
  }
  return options;
}
