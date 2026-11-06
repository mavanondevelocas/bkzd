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

/** Validate and merge a rules object with defaults. */
export function validateValidationRules(rules) {
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)) {
    throw new PipelineError('Validation rules must be an object', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'validationRules' },
    });
  }
  if (rules.version !== 1) {
    throw new PipelineError(`Unsupported validation rules version: ${rules.version}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'validationRules.version' },
    });
  }
  const d = DEFAULT_VALIDATION_RULES;
  const limits = { ...d.limits, ...(rules.limits ?? {}) };
  for (const key of Object.keys(d.limits)) {
    limits[key] = positiveInt(limits[key], `limits.${key}`, d.limits[key]);
  }
  if (limits.maxFileBytes < limits.minFileBytes) {
    throw new PipelineError('limits.maxFileBytes must be >= limits.minFileBytes', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'limits.maxFileBytes' },
    });
  }
  const fields = {};
  for (const [key, def] of Object.entries(d.fields)) {
    const custom = rules.fields?.[key] ?? {};
    const minLength = positiveInt(custom.minLength ?? def.minLength, `fields.${key}.minLength`, def.minLength);
    const maxLength = positiveInt(custom.maxLength ?? def.maxLength, `fields.${key}.maxLength`, def.maxLength);
    if (maxLength < minLength) {
      throw new PipelineError(`fields.${key}.maxLength must be >= minLength`, {
        code: ERROR_CODES.INVALID_CONFIG,
        context: { stage: 'config', field: `fields.${key}.maxLength` },
      });
    }
    fields[key] = { minLength, maxLength };
  }
  const year = { ...d.year, ...(rules.year ?? {}) };
  if (!Number.isInteger(year.min) || !Number.isInteger(year.max) || year.min > year.max) {
    throw new PipelineError('Invalid year bounds in validation rules', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'year' },
    });
  }
  return {
    version: 1,
    limits,
    fields,
    year,
    paths: { ...d.paths, ...(rules.paths ?? {}) },
    encoding: { ...d.encoding, ...(rules.encoding ?? {}) },
    uniqueness: { ...d.uniqueness, ...(rules.uniqueness ?? {}) },
    failFast: { ...d.failFast, ...(rules.failFast ?? {}) },
  };
}

/** Load validation rules from disk, falling back to defaults when absent. */
export async function loadValidationRules(rulesPath = DEFAULT_RULES_PATH) {
  let raw;
  try {
    raw = await readFile(rulesPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return structuredClone(DEFAULT_VALIDATION_RULES);
    throw new PipelineError(`Cannot read validation rules: ${error.message}`, {
      code: ERROR_CODES.CONFIG_UNREADABLE,
      context: { stage: 'config', field: 'validationRules' },
      cause: error,
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new PipelineError(`Invalid JSON in validation rules: ${error.message}`, {
      code: ERROR_CODES.CONFIG_JSON,
      context: { stage: 'config', field: 'validationRules' },
      cause: error,
    });
  }
  return validateValidationRules(parsed);
}
