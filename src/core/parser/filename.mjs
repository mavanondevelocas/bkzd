/**
 * Parser for archived document filenames following the convention:
 *   <year><channel>：<topic>-<source>.md
 *
 * The last `-` separates the source; earlier hyphens belong to the topic.
 * A leading 4-digit year is optional so legacy files without a year still parse.
 */
import { normalizeDigits, normalizeField, normalizeText } from '../normalize/text.mjs';

export const FILENAME_PATTERN = /^(\d{4})?(.+?)\s*[：:]\s*(.+?)\s*$/u;
export const MARKDOWN_EXTENSION = /\.md$/iu;
export const YEAR_RANGE = { min: 1900, max: 2100 };

/** @param {unknown} value */
function assertString(value, label) {
  if (typeof value !== 'string') {
    throw new TypeError(`${label} must be a string`);
  }
}
