/**
 * Load, validate and normalize `config/quality-rules.json`.
 * Invalid configuration fails fast instead of silently skipping checks.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ERROR_CODES } from '../errors/codes.mjs';
import { PipelineError } from '../errors/structured-error.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_QUALITY_RULES_PATH = path.resolve(
  __dirname, '..', '..', '..', 'config', 'quality-rules.json',
);

export const DEFAULT_QUALITY_RULES = Object.freeze({
  version: 1,
  paths: {
    index: 'content/index.json',
    report: 'content/quality-report.json',
    quarantineDir: 'content/quarantine',
    reviewQueue: 'content/quarantine/review-queue.json',
  },
  output: { indent: 2, trailingNewline: true },
  normalization: {
    caseFold: true,
    stripWhitespace: true,
    stripPunctuation: true,
    stripSymbols: true,
    stripMarkdown: true,
  },
  scoring: {
    severityWeights: { info: 1, warning: 3, critical: 5 },
    quarantineMinScore: 8,
    reviewMinScore: 3,
  },
  duplicateTitles: {
    enabled: true,
    severity: 'warning',
    weight: 3,
    minGroupSize: 2,
    requireSameYear: false,
    compareFields: ['normalizedTitle'],
    titleKeys: ['normalizedTitle', 'topic'],
    intraGroupSourcePairing: {
      enabled: true,
      severity: 'warning',
      weight: 2,
      maxSharedTokens: 1,
      requireSharedToken: true,
    },
  },
  sourcePairings: {
    enabled: true,
    severity: 'warning',
    weight: 4,
    anomalousCategories: [],
    anomalousLabel: 'finance-source-lottery-content',
    groups: [],
    tokenOverlap: { enabled: false, severity: 'info', weight: 2, maxJaccard: 0.34, minChannelTokens: 2 },
  },
  riskPhrases: { enabled: true, scope: ['title', 'normalizedTitle', 'topic'], categories: [] },
  limits: { maxFindingsPerDocument: 100, maxQuarantineFiles: 5000 },
});

export const SEVERITIES = Object.freeze(['info', 'warning', 'critical']);
const SAFE_RELATIVE_PATH = /^(?:[\p{L}\p{N}_.\-+]+\/)*[\p{L}\p{N}_.\-+]+\.json$/u;
const SAFE_DIR_PATH = /^(?:[\p{L}\p{N}_.\-+]+\/)*[\p{L}\p{N}_.\-+]+$/u;

function assertRelativePath(value, field, allowDirectory = false) {
  if (typeof value !== 'string' || !(allowDirectory ? SAFE_DIR_PATH : SAFE_RELATIVE_PATH).test(value)
    || value.includes('..')) {
    throw new PipelineError(`Invalid quality rules path for ${field}: ${String(value)}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field },
    });
  }
}

function assertSeverity(value, field) {
  if (!SEVERITIES.includes(value)) {
    throw new PipelineError(`Invalid severity for ${field}: ${String(value)}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field },
    });
  }
}

function assertWeight(value, field) {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new PipelineError(`Invalid weight for ${field}: ${String(value)}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field },
    });
  }
}

function assertStringArray(value, field, { nonEmpty = false } = {}) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || !item.trim())) {
    throw new PipelineError(`Invalid string array for ${field}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field },
    });
  }
  if (nonEmpty && value.length === 0) {
    throw new PipelineError(`At least one entry is required for ${field}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field },
    });
  }
}

function assertPositiveInteger(value, field) {
  if (!Number.isInteger(value) || value < 1) {
    throw new PipelineError(`Invalid positive integer for ${field}: ${String(value)}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field },
    });
  }
}

/**
 * Validate a quality rules object and return a normalized, safe copy.
 * @param {object} config
 */
export function validateQualityRules(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new PipelineError('Quality rules must be an object', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field: 'config' },
    });
  }
  if (config.version !== 1) {
    throw new PipelineError(`Unsupported quality rules version: ${String(config.version)}`, {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field: 'version', expected: 1 },
    });
  }

  const defaults = DEFAULT_QUALITY_RULES;
  const merged = {
    version: 1,
    description: typeof config.description === 'string' ? config.description : '',
    paths: { ...defaults.paths, ...(config.paths ?? {}) },
    output: { ...defaults.output, ...(config.output ?? {}) },
    normalization: { ...defaults.normalization, ...(config.normalization ?? {}) },
    scoring: {
      ...defaults.scoring,
      ...(config.scoring ?? {}),
      severityWeights: {
        ...defaults.scoring.severityWeights,
        ...(config.scoring?.severityWeights ?? {}),
      },
    },
    duplicateTitles: {
      ...defaults.duplicateTitles,
      ...(config.duplicateTitles ?? {}),
      intraGroupSourcePairing: {
        ...defaults.duplicateTitles.intraGroupSourcePairing,
        ...(config.duplicateTitles?.intraGroupSourcePairing ?? {}),
      },
    },
    sourcePairings: {
      ...defaults.sourcePairings,
      ...(config.sourcePairings ?? {}),
      tokenOverlap: {
        ...defaults.sourcePairings.tokenOverlap,
        ...(config.sourcePairings?.tokenOverlap ?? {}),
      },
    },
    riskPhrases: { ...defaults.riskPhrases, ...(config.riskPhrases ?? {}) },
    limits: { ...defaults.limits, ...(config.limits ?? {}) },
  };

  for (const key of ['index', 'report', 'reviewQueue']) {
    assertRelativePath(merged.paths[key], `paths.${key}`);
  }
  assertRelativePath(merged.paths.quarantineDir, 'paths.quarantineDir', true);
  if (!Number.isInteger(merged.output.indent) || merged.output.indent < 0 || merged.output.indent > 8) {
    throw new PipelineError('Invalid quality output.indent (expected integer 0..8)', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field: 'output.indent' },
    });
  }
  if (typeof merged.output.trailingNewline !== 'boolean') {
    throw new PipelineError('Invalid quality output.trailingNewline', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field: 'output.trailingNewline' },
    });
  }

  for (const severity of SEVERITIES) {
    assertWeight(merged.scoring.severityWeights[severity], `scoring.severityWeights.${severity}`);
  }
  assertWeight(merged.scoring.quarantineMinScore, 'scoring.quarantineMinScore');
  assertWeight(merged.scoring.reviewMinScore, 'scoring.reviewMinScore');
  if (merged.scoring.quarantineMinScore < merged.scoring.reviewMinScore) {
    throw new PipelineError('quarantineMinScore must be >= reviewMinScore', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field: 'scoring.quarantineMinScore' },
    });
  }

  const dup = merged.duplicateTitles;
  assertSeverity(dup.severity, 'duplicateTitles.severity');
  assertWeight(dup.weight, 'duplicateTitles.weight');
  assertPositiveInteger(dup.minGroupSize, 'duplicateTitles.minGroupSize');
  assertStringArray(dup.compareFields, 'duplicateTitles.compareFields', { nonEmpty: true });
  assertStringArray(dup.titleKeys, 'duplicateTitles.titleKeys', { nonEmpty: true });
  const intra = dup.intraGroupSourcePairing;
  assertSeverity(intra.severity, 'duplicateTitles.intraGroupSourcePairing.severity');
  assertWeight(intra.weight, 'duplicateTitles.intraGroupSourcePairing.weight');
  assertPositiveInteger(intra.maxSharedTokens, 'duplicateTitles.intraGroupSourcePairing.maxSharedTokens');

  const pairing = merged.sourcePairings;
  assertSeverity(pairing.severity, 'sourcePairings.severity');
  assertWeight(pairing.weight, 'sourcePairings.weight');
  assertStringArray(pairing.anomalousCategories, 'sourcePairings.anomalousCategories');
  if (!Array.isArray(pairing.groups)) {
    throw new PipelineError('sourcePairings.groups must be an array', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field: 'sourcePairings.groups' },
    });
  }
  const groupIds = new Set();
  for (const [index, group] of pairing.groups.entries()) {
    const field = `sourcePairings.groups[${index}]`;
    if (!group || typeof group !== 'object' || typeof group.id !== 'string' || !group.id.trim()) {
      throw new PipelineError(`Missing group id in ${field}`, {
        code: ERROR_CODES.INVALID_CONFIG,
        context: { stage: 'quality-config', field },
      });
    }
    if (groupIds.has(group.id)) {
      throw new PipelineError(`Duplicate group id "${group.id}" in ${field}`, {
        code: ERROR_CODES.INVALID_CONFIG,
        context: { stage: 'quality-config', field: `${field}.id` },
      });
    }
    groupIds.add(group.id);
    assertSeverity(group.severity, `${field}.severity`);
    assertWeight(group.weight, `${field}.weight`);
    assertStringArray(group.sources, `${field}.sources`, { nonEmpty: true });
  }
  const overlap = pairing.tokenOverlap;
  assertSeverity(overlap.severity, 'sourcePairings.tokenOverlap.severity');
  assertWeight(overlap.weight, 'sourcePairings.tokenOverlap.weight');
  if (!Number.isFinite(overlap.maxJaccard) || overlap.maxJaccard < 0 || overlap.maxJaccard > 1) {
    throw new PipelineError('Invalid sourcePairings.tokenOverlap.maxJaccard', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field: 'sourcePairings.tokenOverlap.maxJaccard' },
    });
  }
  assertPositiveInteger(overlap.minChannelTokens, 'sourcePairings.tokenOverlap.minChannelTokens');

  const risk = merged.riskPhrases;
  assertStringArray(risk.scope, 'riskPhrases.scope', { nonEmpty: true });
  const allowedScope = new Set(['title', 'normalizedTitle', 'topic', 'channel', 'source']);
  for (const field of risk.scope) {
    if (!allowedScope.has(field)) {
      throw new PipelineError(`Unsupported riskPhrases.scope field: ${field}`, {
        code: ERROR_CODES.INVALID_CONFIG,
        context: { stage: 'quality-config', field: 'riskPhrases.scope' },
      });
    }
  }
  if (!Array.isArray(risk.categories)) {
    throw new PipelineError('riskPhrases.categories must be an array', {
      code: ERROR_CODES.INVALID_CONFIG,
      context: { stage: 'quality-config', field: 'riskPhrases.categories' },
    });
  }
  const categoryIds = new Set();
  for (const [index, category] of risk.categories.entries()) {
    const field = `riskPhrases.categories[${index}]`;
    if (!category || typeof category !== 'object' || typeof category.id !== 'string'
      || typeof category.label !== 'string') {
      throw new PipelineError(`Invalid risk category in ${field}`, {
        code: ERROR_CODES.INVALID_CONFIG,
        context: { stage: 'quality-config', field },
      });
    }
    if (categoryIds.has(category.id)) {
      throw new PipelineError(`Duplicate risk category id "${category.id}"`, {
        code: ERROR_CODES.INVALID_CONFIG,
        context: { stage: 'quality-config', field: `${field}.id` },
      });
    }
    categoryIds.add(category.id);
    assertSeverity(category.severity, `${field}.severity`);
    assertWeight(category.weight, `${field}.weight`);
    assertStringArray(category.phrases ?? [], `${field}.phrases`);
    assertStringArray(category.patterns ?? [], `${field}.patterns`);
    if ((category.phrases?.length ?? 0) + (category.patterns?.length ?? 0) === 0) {
      throw new PipelineError(`Risk category "${category.id}" needs phrases or patterns`, {
        code: ERROR_CODES.INVALID_CONFIG,
        context: { stage: 'quality-config', field },
      });
    }
    for (const pattern of category.patterns ?? []) {
      try {
        new RegExp(pattern, 'iu');
      } catch (error) {
        throw new PipelineError(`Invalid regex in ${field}: ${error.message}`, {
          code: ERROR_CODES.INVALID_CONFIG,
          context: { stage: 'quality-config', field: `${field}.patterns` },
          cause: error,
        });
      }
    }
  }

  assertPositiveInteger(merged.limits.maxFindingsPerDocument, 'limits.maxFindingsPerDocument');
  assertPositiveInteger(merged.limits.maxQuarantineFiles, 'limits.maxQuarantineFiles');

  return merged;
}

/** Load quality rules from disk; missing file yields validated defaults. */
export async function loadQualityRules(rulesPath = DEFAULT_QUALITY_RULES_PATH) {
  let raw;
  try {
    raw = await readFile(rulesPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return structuredClone(DEFAULT_QUALITY_RULES);
    throw new PipelineError(`Cannot read quality rules: ${error.message}`, {
      code: ERROR_CODES.CONFIG_UNREADABLE,
      context: { stage: 'quality-config', field: 'config' },
      cause: error,
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new PipelineError(`Invalid JSON in quality rules: ${error.message}`, {
      code: ERROR_CODES.CONFIG_JSON,
      context: { stage: 'quality-config', field: 'config' },
      cause: error,
    });
  }
  return validateQualityRules(parsed);
}
