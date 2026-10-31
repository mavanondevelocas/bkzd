/**
 * Pipeline orchestrator: wires the load -> validate -> parse -> index -> report
 * stages together using injectable filesystem and logger adapters.
 */
import { loadDocument, loadManifest } from './loader.mjs';
import { parseDocument } from './parser.mjs';
import { buildIndexPayload, indexesEqual } from './indexer.mjs';
import {
  describeIndexDifferences,
  formatCheckReport,
  formatList,
  formatSummary,
  serializeJson,
} from './report.mjs';
import { validateDocumentBytes, validateManifest } from './validator.mjs';
import { loadPipelineConfig, validatePipelineConfig } from './config.mjs';
import { createNodeFileSystem } from '../../adapters/filesystem.mjs';
import { createConsoleLogger } from '../../adapters/logger.mjs';

export const COMMAND_NAMES = Object.freeze(['build', 'check', 'list']);

/**
 * Resolve pipeline dependencies from explicit options or workspace defaults.
 * @param {object} [options]
 */
export function resolveDependencies(options = {}) {
  const root = options.root ?? process.cwd();
  return {
    root,
    fs: options.fs ?? createNodeFileSystem(root),
    logger: options.logger ?? createConsoleLogger(options.config?.logging?.level ?? 'info'),
    config: options.config ?? null,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
  };
}

/**
 * Execute the full pipeline and return the generated index plus diagnostics.
 * @param {object} [options]
 */
export async function runPipeline(options = {}) {
  const deps = resolveDependencies(options);
  const config = deps.config
    ? validatePipelineConfig(deps.config)
    : await loadPipelineConfig(options.configPath);
  deps.logger.level = config.logging.level;

  const manifest = validateManifest(
    await loadManifest(deps.fs, config.paths.manifest),
    config,
  );
  deps.logger.info(`Loaded manifest with ${manifest.files.length} file(s)`);

  const records = [];
  const diagnostics = [];
  for (const entry of manifest.files) {
    let loaded;
    try {
      loaded = await loadDocument(deps.fs, entry);
      validateDocumentBytes(entry, loaded.buffer, config);
    } catch (error) {
      diagnostics.push({
        path: entry.path,
        fileName: entry.originalName,
        reason: error instanceof Error ? error.message : String(error),
      });
      deps.logger.warn(`Skipped ${entry.path}: ${diagnostics.at(-1).reason}`);
      continue;
    }
    const result = parseDocument(entry, loaded);
    if (result.ok) {
      records.push(result.record);
    } else {
      diagnostics.push(result.diagnostic);
      deps.logger.warn(`Skipped ${entry.path}: ${result.diagnostic.reason}`);
    }
  }

  const index = {
    ...buildIndexPayload({ records, diagnostics }, config),
    generatedAt: deps.generatedAt,
  };
  deps.logger.info(`Assembled index: ${index.count} item(s), ${index.skipped} diagnostic(s)`);
  return { index, config, deps };
}

/**
 * `build` command: regenerate `content/index.json` from the archive.
 * @param {object} [options]
 */
export async function buildCommand(options = {}) {
  const { index, config, deps } = await runPipeline(options);
  const output = serializeJson(index, config);
  if (options.dryRun !== true) {
    await deps.fs.writeFile(config.paths.index, output);
    deps.logger.info(`Wrote ${config.paths.index}`);
  }
  return {
    ok: true,
    command: 'build',
    index,
    output,
    text: formatSummary(index, 'build'),
    path: config.paths.index,
    written: options.dryRun !== true,
  };
}

/**
 * `check` command: verify `content/index.json` matches a fresh build.
 * @param {object} [options]
 */
export async function checkCommand(options = {}) {
  const { index, config, deps } = await runPipeline(options);
  let current = null;
  try {
    current = JSON.parse((await deps.fs.readFile(config.paths.index)).toString('utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      return {
        ok: false,
        command: 'check',
        index,
        differences: [`unreadable index: ${error.message}`],
        text: formatCheckReport(index, [`unreadable index: ${error.message}`]),
      };
    }
  }
  const differences = current
    ? describeIndexDifferences(index, current)
    : ['index file is missing'];
  if (differences.length) {
    deps.logger.error(`Check failed with ${differences.length} difference(s)`);
  } else {
    deps.logger.info('Index is up to date');
  }
  return {
    ok: differences.length === 0,
    command: 'check',
    index,
    differences,
    text: formatCheckReport(index, differences),
    path: config.paths.index,
  };
}

/**
 * `list` command: render the deterministic document listing.
 * @param {object} [options]
 */
export async function listCommand(options = {}) {
  const { index, config } = await runPipeline(options);
  const text = formatList(index, {
    format: options.format ?? 'table',
    config,
  });
  return {
    ok: true,
    command: 'list',
    index,
    text,
    format: options.format ?? 'table',
  };
}

/**
 * Dispatch a CLI command with argument validation.
 * @param {string} command
 * @param {object} [options]
 */
export async function executeCommand(command, options = {}) {
  if (!COMMAND_NAMES.includes(command)) {
    throw new Error(`Unknown command "${command}"; expected ${COMMAND_NAMES.join(', ')}`);
  }
  if (command === 'build') return buildCommand(options);
  if (command === 'check') return checkCommand(options);
  return listCommand(options);
}

export { indexesEqual };
