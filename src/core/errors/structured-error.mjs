/**
 * Structured pipeline errors carrying a stable code, location context and
 * remediation hint. All errors thrown by validation stages use this class.
 */
import { ERROR_CODES, ERROR_SEVERITY, exitCodeFor, FATAL_CODES } from './codes.mjs';

/**
 * @typedef {object} ErrorContext
 * @property {string} [stage] pipeline stage name (config, load, validate, parse, index, report, cli)
 * @property {string} [path] repository-relative document path
 * @property {string} [fileName] original filename
 * @property {string} [field] manifest/config/record field name
 * @property {number} [index] zero-based array index
 * @property {string} [code] error code
 * @property {string} [expected] expected value or constraint
 * @property {unknown} [actual] observed value
 * @property {string} [hint] actionable remediation hint
 */

export class PipelineError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string, context?: ErrorContext, cause?: unknown, severity?: string }} [options]
   */
  constructor(message, options = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'PipelineError';
    this.code = options.code ?? ERROR_CODES.INTERNAL_ERROR;
    this.severity = options.severity ?? ERROR_SEVERITY.ERROR;
    this.context = { ...(options.context ?? {}) };
    if (!this.context.code) this.context.code = this.code;
    this.exitCode = exitCodeFor(this.code);
    this.fatal = FATAL_CODES.has(this.code);
  }

  /** Compact single-line rendering including locatable context. */
  format() {
    const parts = [`[${this.code}] ${this.message}`];
    const loc = [];
    if (this.context.stage) loc.push(`stage=${this.context.stage}`);
    if (this.context.path) loc.push(`path=${this.context.path}`);
    if (this.context.fileName) loc.push(`fileName=${this.context.fileName}`);
    if (this.context.field) loc.push(`field=${this.context.field}`);
    if (typeof this.context.index === 'number') loc.push(`index=${this.context.index}`);
    if (loc.length) parts.push(`(${loc.join(', ')})`);
    if (this.context.hint) parts.push(`Hint: ${this.context.hint}`);
    return parts.join(' ');
  }

  /** Plain JSON-serializable representation for reports and tests. */
  toJSON() {
    return {
      name: this.name,
      code: this.code,
      severity: this.severity,
      message: this.message,
      context: { ...this.context },
      exitCode: this.exitCode,
      fatal: this.fatal,
    };
  }

  /** Build a PipelineError from an arbitrary thrown value. */
  static from(error, fallbackCode = ERROR_CODES.INTERNAL_ERROR, context = {}) {
    if (error instanceof PipelineError) return error;
    const message = error instanceof Error ? error.message : String(error);
    return new PipelineError(message, { code: fallbackCode, context, cause: error });
  }
}

/**
 * Convert an arbitrary error into a diagnostic record with a code and context.
 * @param {unknown} error
 * @param {object} entry
 * @param {string} stage
 */
export function toDiagnostic(error, entry, stage = 'validate') {
  const normalized = PipelineError.from(error, ERROR_CODES.FIELD_INVALID, {
    stage,
    path: entry?.path,
    fileName: entry?.originalName,
  });
  return {
    code: normalized.code,
    stage: normalized.context.stage ?? stage,
    path: entry?.path ?? null,
    fileName: entry?.originalName ?? null,
    field: normalized.context.field ?? null,
    reason: normalized.message,
    hint: normalized.context.hint ?? null,
  };
}
