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
