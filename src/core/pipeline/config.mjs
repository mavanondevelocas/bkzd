/**
 * Load and validate `config/pipeline.json` with safe defaults for missing keys.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assertLogLevel } from '../../adapters/logger.mjs';
import { ERROR_CODES } from '../errors/codes.mjs';
import { PipelineError } from '../errors/structured-error.mjs';
import { validateConfigPath } from '../validation/paths.mjs';
import { loadValidationRules, validateValidationRules } from '../validation/rules.mjs';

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

/** Validate a pipeline config object and return a normalized copy. */
export function validatePipelineConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new PipelineError('Pipeline config must be an object', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'config' },
    });
  }
  if (config.version !== 1) {
    throw new PipelineError(`Unsupported pipeline config version: ${config.version}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'version', expected: 1, actual: config.version },
    });
  }
  const merged = {
    version: 1,
    paths: { ...DEFAULT_PIPELINE_CONFIG.paths, ...(config.paths ?? {}) },
    output: { ...DEFAULT_PIPELINE_CONFIG.output, ...(config.output ?? {}) },
    validation: { ...DEFAULT_PIPELINE_CONFIG.validation, ...(config.validation ?? {}) },
    logging: { ...DEFAULT_PIPELINE_CONFIG.logging, ...(config.logging ?? {}) },
    encoding: config.encoding ?? DEFAULT_PIPELINE_CONFIG.encoding,
  };

  if (merged.encoding !== 'UTF-8') {
    throw new PipelineError(`Unsupported encoding in pipeline config: ${merged.encoding}`, {
      code: ERROR_CODES.ENCODING_UNSUPPORTED,
      context: { stage: 'config', field: 'encoding', expected: 'UTF-8' },
    });
  }
  for (const key of ['manifest', 'index', 'rawDir']) {
    validateConfigPath(merged.paths[key], `paths.${key}`);
  }
  if (!Number.isInteger(merged.output.indent) || merged.output.indent < 0 || merged.output.indent > 8) {
    throw new PipelineError('Invalid output.indent (expected integer 0..8)', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'output.indent' },
    });
  }
  if (!['path', 'id', 'fileName'].includes(merged.output.itemOrder)) {
    throw new PipelineError(`Invalid output.itemOrder: ${merged.output.itemOrder}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'output.itemOrder' },
    });
  }
  if (merged.output.facetOrder !== 'count-desc-name-asc') {
    throw new PipelineError(`Invalid output.facetOrder: ${merged.output.facetOrder}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'output.facetOrder' },
    });
  }
  if (!Number.isInteger(merged.validation.maxDocuments) || merged.validation.maxDocuments < 1) {
    throw new PipelineError('Invalid validation.maxDocuments', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'validation.maxDocuments' },
    });
  }
  try {
    assertLogLevel(merged.logging.level);
  } catch (error) {
    throw new PipelineError(error.message, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'config', field: 'logging.level' },
      cause: error,
    });
  }
  return merged;
}

/** Load config from disk, or use defaults when the file does not exist. */
export async function loadPipelineConfig(configPath = DEFAULT_CONFIG_PATH) {
  let raw;
  try {
    raw = await readFile(configPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return structuredClone(DEFAULT_PIPELINE_CONFIG);
    throw new PipelineError(`Cannot read pipeline config: ${error.message}`, {
      code: ERROR_CODES.CONFIG_UNREADABLE,
      context: { stage: 'config', field: 'config' },
      cause: error,
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new PipelineError(`Invalid JSON in pipeline config: ${error.message}`, {
      code: ERROR_CODES.CONFIG_JSON,
      context: { stage: 'config', field: 'config' },
      cause: error,
    });
  }
  return validatePipelineConfig(parsed);
}

/** Load pipeline config together with boundary validation rules. */
export async function loadPipelineSettings(configPath = DEFAULT_CONFIG_PATH, rulesPath) {
  const config = await loadPipelineConfig(configPath);
  const rules = await loadValidationRules(rulesPath);
  const effectiveRules = validateValidationRules({
    ...rules,
    limits: { ...rules.limits, maxDocuments: config.validation.maxDocuments },
    encoding: { ...rules.encoding, strictUtf8: config.validation.strictUtf8 },
    uniqueness: {
      ...rules.uniqueness,
      rejectDuplicateManifestPaths: config.validation.rejectDuplicateManifestPaths,
    },
  });
  return { config, rules: effectiveRules };
}
