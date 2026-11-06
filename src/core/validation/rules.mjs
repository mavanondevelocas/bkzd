/**
 * Load and normalize boundary validation rules from
 * `config/validation-rules.json`, with safe defaults for missing keys.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ERROR_CODES } from '../errors/codes.mjs';
import { PipelineError } from '../errors/structured-error.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_RULES_PATH = path.resolve(__dirname, '..', '..', '..', 'config', 'validation-rules.json');

