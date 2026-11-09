#!/usr/bin/env node
/**
 * Run configurable content quality and risk rules over content/index.json.
 *
 * Usage:
 *   node scripts/quality-check.mjs [--rules=<path>] [--generated-at=<ISO>] [--dry-run]
 *   node scripts/quality-check.mjs review --path=<content/raw/...md> --status=<open|approved|rejected|escalated> [--reviewer=<name>] [--note=<text>]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  formatQualityResult,
  runQualityCheck,
  runQualityReview,
} from '../src/core/quality/pipeline.mjs';
import { assertReviewStatus } from '../src/core/quality/report.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT = path.resolve(__dirname, '..');

/** Parse quality CLI arguments. */
export function parseArgs(argv = []) {
  const options = { root: DEFAULT_ROOT };
  const unknown = [];
  for (const arg of argv) {
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg.startsWith('--rules=')) {
      options.rulesPath = arg.slice('--rules='.length);
    } else if (arg.startsWith('--config=')) {
      options.configPath = arg.slice('--config='.length);
    } else if (arg.startsWith('--generated-at=')) {
      const value = arg.slice('--generated-at='.length);
      if (Number.isNaN(Date.parse(value))) throw new Error(`Invalid --generated-at value: ${value}`);
      options.generatedAt = value;
    } else if (arg.startsWith('--path=')) {
      options.path = arg.slice('--path='.length);
    } else if (arg.startsWith('--status=')) {
      options.status = assertReviewStatus(arg.slice('--status='.length));
    } else if (arg.startsWith('--reviewer=')) {
      options.reviewer = arg.slice('--reviewer='.length);
    } else if (arg.startsWith('--note=')) {
      options.note = arg.slice('--note='.length);
    } else {
      unknown.push(arg);
    }
  }
  if (unknown.length) throw new Error(`Unknown argument(s): ${unknown.join(', ')}`);
  return options;
}

/** Programmatic entry point. */
export async function main(argv = process.argv.slice(2)) {
  if (argv[0] === 'review') {
    const options = parseArgs(argv.slice(1));
    if (!options.path || !options.status) {
      throw new Error('review requires --path=<content/raw/...md> and --status=<status>');
    }
    const result = await runQualityReview(options);
    return { ...result, command: 'review', text: formatQualityResult({ ...result, command: 'review' }) };
  }
  const options = parseArgs(argv);
  const result = await runQualityCheck(options);
  return { ...result, text: formatQualityResult(result) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
    .then((result) => {
      if (result.text) console.log(result.text);
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
