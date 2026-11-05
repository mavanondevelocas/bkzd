/**
 * Document boundary validation: size, UTF-8 encoding, filenames, years,
 * field lengths, missing titles and normalized-key uniqueness.
 */
import { ERROR_CODES } from '../errors/codes.mjs';
import { PipelineError } from '../errors/structured-error.mjs';
import { assertUtf8, sha256 } from '../hash.mjs';

const VALID_UTF8 = new TextDecoder('utf-8', { fatal: true });

/**
 * Validate raw document bytes against size, encoding and manifest digest rules.
 * @param {object} entry manifest entry
 * @param {Buffer} buffer
 * @param {object} rules validation rules
 * @param {object} config pipeline config
 */
export function validateDocumentBuffer(entry, buffer, rules, config = {}) {
  const limits = rules?.limits ?? {};
  const encodingRules = rules?.encoding ?? {};
  const validation = config?.validation ?? {};
  const context = { stage: 'validate', path: entry?.path, fileName: entry?.originalName };

  if (!Buffer.isBuffer(buffer)) {
    throw new PipelineError('Filesystem adapter must return a Buffer', {
      code: ERROR_CODES.FIELD_INVALID,
      context,
    });
  }
  if (buffer.length === 0 || (limits.minFileBytes ?? 1) > 0 && buffer.length < limits.minFileBytes) {
    throw new PipelineError(`Empty document (${buffer.length} bytes): ${entry.path}`, {
      code: ERROR_CODES.FILE_EMPTY,
      context: { ...context, expected: `>= ${limits.minFileBytes ?? 1} byte(s)`, actual: buffer.length },
    });
  }
  if (limits.maxFileBytes && buffer.length > limits.maxFileBytes) {
    throw new PipelineError(`Document exceeds ${limits.maxFileBytes} bytes (${buffer.length}): ${entry.path}`, {
      code: ERROR_CODES.FILE_TOO_LARGE,
      context: { ...context, expected: `<= ${limits.maxFileBytes} bytes`, actual: buffer.length },
    });
  }
  if (encodingRules.strictUtf8 !== false && validation.strictUtf8 !== false) {
    try {
      VALID_UTF8.decode(buffer);
    } catch (error) {
      throw new PipelineError(`Invalid UTF-8 content in ${entry.path}`, {
        code: ERROR_CODES.ENCODING_INVALID,
        context: { ...context, hint: 'Re-encode the raw document as valid UTF-8' },
        cause: error,
      });
    }
  }
  if (entry.encoding && encodingRules.allowed && !encodingRules.allowed.includes(entry.encoding)) {
    throw new PipelineError(`Unsupported encoding ${entry.encoding} in ${entry.path}`, {
      code: ERROR_CODES.ENCODING_UNSUPPORTED,
      context: { ...context, field: 'encoding', expected: encodingRules.allowed.join(', ') },
    });
  }
  if (validation.verifyHash !== false) {
    if (buffer.length !== entry.bytes || sha256(buffer) !== entry.sha256) {
      throw new PipelineError(`Manifest hash/size mismatch for ${entry.path}`, {
        code: ERROR_CODES.HASH_MISMATCH,
        context: {
          ...context,
          field: 'sha256',
          expected: `${entry.bytes} bytes / ${entry.sha256}`,
          actual: `${buffer.length} bytes / ${sha256(buffer)}`,
        },
      });
    }
  }
  return assertUtf8(buffer, entry.path);
}

/**
 * Validate a numeric year against the configured range.
 * @param {unknown} year
 * @param {object} rules
 * @param {object} [loc]
 */
export function validateYear(year, rules, loc = {}) {
  const yearRules = rules?.year ?? { min: 1900, max: 2100 };
  const context = { stage: 'parse', field: 'year', ...loc };
  if (year === null) return null;
  if (!Number.isInteger(year) || year < yearRules.min || year > yearRules.max) {
    throw new PipelineError(`Filename year ${year} is outside ${yearRules.min}-${yearRules.max}`, {
      code: ERROR_CODES.FILENAME_DATE_INVALID,
      context: { ...context, expected: `${yearRules.min}-${yearRules.max}`, actual: year },
    });
  }
  return year;
}

/**
 * Validate a metadata field's length against configured bounds.
 * @param {string} value
 * @param {string} field
 * @param {object} rules
 * @param {object} [loc]
 */
export function validateFieldLength(value, field, rules, loc = {}) {
  const bound = rules?.fields?.[field] ?? { minLength: 1, maxLength: 500 };
  const context = { stage: 'parse', field, ...loc };
  if (typeof value !== 'string') {
    throw new PipelineError(`Invalid metadata ${field}: expected string`, {
      code: ERROR_CODES.FIELD_INVALID,
      context,
    });
  }
  const length = [...value].length;
  if (length < (bound.minLength ?? 1)) {
    throw new PipelineError(`Missing or empty ${field}`, {
      code: field === 'title' || field === 'normalizedTitle'
        ? ERROR_CODES.TITLE_MISSING
        : ERROR_CODES.FIELD_EMPTY,
      context: { ...context, expected: `>= ${bound.minLength ?? 1} character(s)`, actual: length },
    });
  }
  if (bound.maxLength && length > bound.maxLength) {
    throw new PipelineError(`Field ${field} exceeds ${bound.maxLength} characters (${length})`, {
      code: ERROR_CODES.FIELD_TOO_LONG,
      context: { ...context, expected: `<= ${bound.maxLength} characters`, actual: length },
    });
  }
  return value;
}

/**
 * Ensure a resolved title is present and within configured bounds.
 * @param {string} title
 * @param {object} rules
 * @param {object} [loc]
 */
export function validateTitle(title, rules, loc = {}) {
  return validateFieldLength(title, 'title', rules, loc);
}

/**
 * Assert that a normalized key has not been seen before.
 * @param {string} key
 * @param {Map<string, object>} seen maps key -> first entry
 * @param {object} entry
 * @param {object} [loc]
 */
export function assertUniqueNormalizedKey(key, seen, entry, loc = {}) {
  const prior = seen.get(key);
  if (prior) {
    throw new PipelineError(`Duplicate normalized key for "${entry.path}" (first seen at "${prior.path}")`, {
      code: ERROR_CODES.DUPLICATE_NORMALIZED_KEY,
      context: {
        stage: 'validate',
        path: entry.path,
        fileName: entry.originalName,
        field: 'normalizedKey',
        expected: 'unique (year, channel, topic, source)',
        actual: prior.path,
        ...loc,
      },
    });
  }
  seen.set(key, entry);
  return key;
}

/**
 * Validate a single line length in a document body to reject pathological input.
 * @param {string} text
 * @param {object} rules
 * @param {object} [loc]
 */
export function validateLineLengths(text, rules, loc = {}) {
  const max = rules?.limits?.maxLineLength;
  if (!max) return text;
  const lines = text.split(/\r\n|\r|\n/u);
  for (const [index, line] of lines.entries()) {
    const length = [...line].length;
    if (length > max) {
      throw new PipelineError(`Line ${index + 1} exceeds ${max} characters (${length})`, {
        code: ERROR_CODES.FIELD_TOO_LONG,
        context: { stage: 'validate', field: 'line', ...loc, expected: `<= ${max} characters`, actual: length },
      });
    }
  }
  return text;
}
