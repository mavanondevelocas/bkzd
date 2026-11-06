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

export const DEFAULT_VALIDATION_RULES = Object.freeze({
  version: 1,
  limits: {
    maxDocuments: 10000,
    minFileBytes: 1,
    maxFileBytes: 1048576,
    maxFileNameBytes: 240,
    maxPathBytes: 512,
    maxLineLength: 20000,
  },
  fields: {
    channel: { minLength: 1, maxLength: 80 },
    topic: { minLength: 1, maxLength: 300 },
    source: { minLength: 1, maxLength: 80 },
    title: { minLength: 1, maxLength: 500 },
    normalizedTitle: { minLength: 1, maxLength: 500 },
    id: { minLength: 1, maxLength: 200 },
  },
  year: { min: 1900, max: 2100, requireFourDigits: true },
  paths: {
    rawPrefix: 'content/raw/',
    extension: '.md',
    forbidTraversal: true,
    requireSingleSegment: true,
  },
  encoding: { strictUtf8: true, allowed: ['UTF-8'], rejectBom: false },
  uniqueness: {
    rejectDuplicateManifestPaths: true,
    rejectDuplicateNormalizedKeys: true,
    normalizedKeyFields: ['year', 'channel', 'topic', 'source'],
  },
  failFast: { stopOnFatalError: true, preventIndexWriteOnFailure: true },
});

function positiveInt(value, field, fallback) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < 1) {
    throw new PipelineError(`Invalid validation rule ${field}: expected positive integer`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field },
    });
  }
  return value;
}
