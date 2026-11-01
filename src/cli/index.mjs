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

/** Format CLI usage text. */
export function usage() {
  return [
    'Usage: node src/cli/index.mjs <build|check|list> [options]',
    '',
    'Commands:',
    '  build   Regenerate content/index.json from content/manifest.json and raw files',
    '  check   Verify content/index.json is up to date (read-only)',
    '  list    Print deterministically ordered document records',
    '',
    'Options:',
    '  --dry-run                 Do not write index.json (build only)',
    '  --format=table|paths|json Output format for list (default: table)',
    '  --generated-at=<ISO>      Pin the generatedAt timestamp',
    '  --config=<path>           Path to config/pipeline.json',
  ].join('\n');
}

/** Programmatic CLI entry point. */
export async function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') {
    return { ok: command === 'build' || command === 'check' || command === 'list', text: usage() };
  }
  const options = parseArgs(rest);
  const result = await executeCommand(command, options);
  result.text = result.text ?? '';
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
    .then((result) => {
      if (result.text) console.log(result.text);
      if (result.ok === false) process.exitCode = 1;
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      console.error(usage());
      process.exitCode = 1;
    });
}
