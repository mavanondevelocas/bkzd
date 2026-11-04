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
