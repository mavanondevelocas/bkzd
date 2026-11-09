/**
 * Quality pipeline: load index/metadata, evaluate configured rules, serialize
 * content/quality-report.json, and refresh the quarantine + review artifacts.
 * Never deletes or rewrites any file in content/raw/.
 */
import { createNodeFileSystem } from '../../adapters/filesystem.mjs';
import { loadPipelineConfig } from '../pipeline/config.mjs';
import { ERROR_CODES } from '../errors/codes.mjs';
import { PipelineError } from '../errors/structured-error.mjs';
import { serializeJson } from '../pipeline/report.mjs';
import { DEFAULT_QUALITY_RULES_PATH, loadQualityRules } from './config.mjs';
import { applyReviewDecision, writeQuarantineArtifacts } from './quarantine.mjs';
import { buildQualityReport, formatQualitySummary } from './report.mjs';
import { evaluateAllRules } from './rules.mjs';

/**
 * Resolve quality pipeline dependencies.
 * @param {object} [options]
 */
export function resolveQualityDependencies(options = {}) {
  const root = options.root ?? process.cwd();
  return {
    root,
    fs: options.fs ?? createNodeFileSystem(root),
    generatedAt: options.generatedAt ?? new Date().toISOString(),
  };
}

/**
 * Load and minimally validate the index produced by the metadata pipeline.
 * @param {object} fs
 * @param {string} indexPath
 */
export async function loadIndexItems(fs, indexPath) {
  let parsed;
  try {
    parsed = JSON.parse((await fs.readFile(indexPath)).toString('utf8'));
  } catch (error) {
    throw new PipelineError(`Cannot read quality source index ${indexPath}: ${error.message}`, {
      code: ERROR_CODES.INDEX_UNREADABLE,
      context: { stage: 'quality-load', field: 'index' },
      cause: error,
    });
  }
  if (!parsed || !Array.isArray(parsed.items)) {
    throw new PipelineError(`Invalid quality source index: items array required in ${indexPath}`, {
      code: ERROR_CODES.MANIFEST_SHAPE,
      context: { stage: 'quality-load', field: 'items' },
    });
  }
  const seen = new Set();
  for (const item of parsed.items) {
    if (!item || typeof item.path !== 'string' || !/^content\/raw\/[^/]+\.md$/u.test(item.path)) {
      throw new PipelineError(`Invalid item path in ${indexPath}`, {
        code: ERROR_CODES.PATH_INVALID,
        context: { stage: 'quality-load', field: 'items.path' },
      });
    }
    if (seen.has(item.path)) {
      throw new PipelineError(`Duplicate index path: ${item.path}`, {
        code: ERROR_CODES.MANIFEST_DUPLICATE_PATH,
        context: { stage: 'quality-load', field: 'items.path' },
      });
    }
    seen.add(item.path);
  }
  return parsed;
}

/**
 * Execute quality checks and write report + quarantine artifacts.
 * @param {object} [options]
 */
export async function runQualityCheck(options = {}) {
  const deps = resolveQualityDependencies(options);
  const config = options.rules
    ? (await import('./config.mjs')).validateQualityRules(options.rules)
    : await loadQualityRules(options.rulesPath ?? DEFAULT_QUALITY_RULES_PATH);
  const pipelineConfig = options.pipelineConfig
    ? (await import('../pipeline/config.mjs')).validatePipelineConfig(options.pipelineConfig)
    : await loadPipelineConfig(options.configPath);
  const indexPath = config.paths.index !== 'content/index.json'
    ? config.paths.index
    : pipelineConfig.paths.index;

  const index = await loadIndexItems(deps.fs, indexPath);
  const findings = evaluateAllRules(index.items, config);
  const previousReport = deps.fs.exists(config.paths.report)
    ? JSON.parse((await deps.fs.readFile(config.paths.report)).toString('utf8'))
    : null;
  const report = buildQualityReport({
    items: index.items,
    findings,
    config,
    generatedAt: deps.generatedAt,
    indexGeneratedAt: index.generatedAt ?? null,
    previousReport,
    rulesPath: options.rulesPath ?? DEFAULT_QUALITY_RULES_PATH,
  });

  const written = [];
  const reportJson = serializeJson(report, config);
  if (options.dryRun !== true) {
    if (!deps.fs.exists(config.paths.report)
      || (await deps.fs.readFile(config.paths.report)).toString('utf8') !== reportJson) {
      await deps.fs.writeFile(config.paths.report, reportJson);
    }
    written.push(config.paths.report);

    const previousQueue = deps.fs.exists(config.paths.reviewQueue)
      ? JSON.parse((await deps.fs.readFile(config.paths.reviewQueue)).toString('utf8'))
      : null;
    const existingReviewState = {};
    for (const item of previousQueue?.items ?? []) {
      if (item.status && item.status !== 'open') existingReviewState[item.path] = item;
    }
    const artifacts = await writeQuarantineArtifacts({
      fs: deps.fs,
      config,
      report,
      readRawBody: async (rawPath) => (await deps.fs.readFile(rawPath)).toString('utf8'),
      existingReviewState,
    });
    written.push(...artifacts.written);
  }

  return { ok: true, command: 'quality', report, config, deps, written, dryRun: options.dryRun === true };
}

/** Apply a manual review decision using explicit rules path or defaults. */
export async function runQualityReview(options = {}) {
  const deps = resolveQualityDependencies(options);
  const config = options.rules
    ? (await import('./config.mjs')).validateQualityRules(options.rules)
    : await loadQualityRules(options.rulesPath ?? DEFAULT_QUALITY_RULES_PATH);
  return applyReviewDecision({
    fs: deps.fs,
    config,
    path: options.path,
    status: options.status,
    reviewer: options.reviewer,
    note: options.note,
    decidedAt: options.generatedAt,
  });
}

/** CLI text output for quality check / review. */
export function formatQualityResult(result) {
  if (result.command === 'review') {
    return `Review recorded for ${result.document.path}: ${result.document.review.status}`;
  }
  return formatQualitySummary(result.report, result.dryRun ? [] : result.written);
}
