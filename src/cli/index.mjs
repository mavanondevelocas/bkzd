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
