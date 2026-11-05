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
