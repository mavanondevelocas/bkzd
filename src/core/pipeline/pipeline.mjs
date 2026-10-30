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
