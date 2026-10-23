/**
 * Load and validate `config/pipeline.json` with safe defaults for missing keys.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assertLogLevel } from '../../adapters/logger.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CONFIG_PATH = path.resolve(__dirname, '..', '..', '..', 'config', 'pipeline.json');

