/**
 * Path boundary validation: reject traversal, absolute paths, Windows drive
 * prefixes, backslashes, URL-encoded separators and nested raw paths.
 */
import { ERROR_CODES } from '../errors/codes.mjs';
import { PipelineError } from '../errors/structured-error.mjs';

const TRAVERSAL_PATTERN = /(?:^|\/)(?:\.\.|\.)(?:\/|$)/u;
const ENCODED_TRAVERSAL_PATTERN = /%(?:2e|\.){1,2}(?:%2f|\/|%5c|\\)/iu;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/u;

/**
 * Validate a repository-relative POSIX path under `content/raw/`.
 * @param {unknown} value
 * @param {object} rules validation rules
 * @param {object} [loc] extra context (index, field, stage)
 */
export function validateRawPath(value, rules, loc = {}) {
  const paths = rules?.paths ?? { rawPrefix: 'content/raw/', extension: '.md' };
  const limits = rules?.limits ?? {};
  const context = { stage: 'validate', field: 'path', ...loc };

  if (typeof value !== 'string' || !value.length) {
    throw new PipelineError('Invalid document path: expected a non-empty string', {
      code: ERROR_CODES.PATH_INVALID,
      context: { ...context, actual: value },
    });
  }
  if (CONTROL_CHAR_PATTERN.test(value) || value.includes('\0')) {
    throw new PipelineError(`Unsafe filesystem path: ${value}`, {
      code: ERROR_CODES.PATH_TRAVERSAL,
      context,
    });
  }
  if (value.includes('\\') || value.startsWith('/') || /^[A-Za-z]:/u.test(value)
    || TRAVERSAL_PATTERN.test(value) || ENCODED_TRAVERSAL_PATTERN.test(value)
    || value.includes('//')) {
    throw new PipelineError(`Unsafe filesystem path: ${value}`, {
      code: ERROR_CODES.PATH_TRAVERSAL,
      context: { ...context, hint: 'Use a repository-relative POSIX path without ".." or absolute prefixes' },
    });
  }
  if (limits.maxPathBytes && Buffer.byteLength(value, 'utf8') > limits.maxPathBytes) {
    throw new PipelineError(`Path exceeds ${limits.maxPathBytes} bytes: ${value}`, {
      code: ERROR_CODES.FIELD_TOO_LONG,
      context: { ...context, field: 'path', expected: `<= ${limits.maxPathBytes} bytes` },
    });
  }
  if (paths.rawPrefix && !value.startsWith(paths.rawPrefix)) {
    throw new PipelineError(`Document path must start with "${paths.rawPrefix}": ${value}`, {
      code: ERROR_CODES.PATH_INVALID,
      context,
    });
  }
  const rel = value.slice(paths.rawPrefix.length);
  if (!rel || (paths.requireSingleSegment !== false && rel.includes('/'))) {
    throw new PipelineError(`Document path must be a single file under ${paths.rawPrefix}: ${value}`, {
      code: ERROR_CODES.PATH_INVALID,
      context,
    });
  }
  if (paths.extension && !rel.toLowerCase().endsWith(paths.extension.toLowerCase())) {
    throw new PipelineError(`Document path must end with "${paths.extension}": ${value}`, {
      code: ERROR_CODES.PATH_INVALID,
      context,
    });
  }
  const fileName = rel.slice(0, rel.length - (paths.extension?.length ?? 0));
  if (!fileName || fileName === '.' || fileName === '..') {
    throw new PipelineError(`Invalid document filename in path: ${value}`, {
      code: ERROR_CODES.PATH_INVALID,
      context,
    });
  }
  return value;
}

/**
 * Validate a configured relative path (manifest, index, rawDir) for traversal.
 * @param {unknown} value
 * @param {string} field
 */
export function validateConfigPath(value, field) {
  const context = { stage: 'config', field };
  if (typeof value !== 'string' || !value.trim()) {
    throw new PipelineError(`Invalid path config: ${field}`, {
      code: ERROR_CODES.PATH_INVALID,
      context,
    });
  }
  if (value.includes('\\') || value.startsWith('/') || /^[A-Za-z]:/u.test(value)
    || TRAVERSAL_PATTERN.test(value) || value.includes('//') || CONTROL_CHAR_PATTERN.test(value)
    || ENCODED_TRAVERSAL_PATTERN.test(value)) {
    throw new PipelineError(`Unsafe filesystem path in config ${field}: ${value}`, {
      code: ERROR_CODES.PATH_TRAVERSAL,
      context: { ...context, hint: 'Use a repository-relative POSIX path without ".."' },
    });
  }
  return value;
}

/**
 * Validate a raw filename for length and safe characters.
 * @param {unknown} value
 * @param {object} rules
 * @param {object} [loc]
 */
export function validateFileName(value, rules, loc = {}) {
  const context = { stage: 'validate', field: 'originalName', ...loc };
  if (typeof value !== 'string' || !value.trim()) {
    throw new PipelineError('Invalid originalName: expected a non-empty string', {
      code: ERROR_CODES.FIELD_EMPTY,
      context,
    });
  }
  if (CONTROL_CHAR_PATTERN.test(value) || value.includes('/') || value.includes('\\')) {
    throw new PipelineError(`Unsafe originalName: ${value}`, {
      code: ERROR_CODES.PATH_TRAVERSAL,
      context,
    });
  }
  const max = rules?.limits?.maxFileNameBytes;
  if (max && Buffer.byteLength(value, 'utf8') > max) {
    throw new PipelineError(`originalName exceeds ${max} bytes: ${value}`, {
      code: ERROR_CODES.FIELD_TOO_LONG,
      context: { ...context, expected: `<= ${max} bytes` },
    });
  }
  return value;
}

/** Build the canonical normalized key used to detect duplicate documents. */
export function normalizedKey(parts) {
  const year = parts.year === null || parts.year === undefined ? 'nd' : String(parts.year);
  return [year, parts.channel, parts.topic, parts.source].join('\u001f');
}
