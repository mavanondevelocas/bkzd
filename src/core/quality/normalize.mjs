/**
 * Deterministic text normalization primitives shared by quality rules.
 * Only Unicode general categories are used so CJK and Latin text behave alike.
 */
import { normalizeText } from '../normalize/text.mjs';

const MARKDOWN_PATTERN = /!?\[([^\]]*)\]\([^)]*\)/gu;
const CODE_SPAN_PATTERN = /`+([^`]*)`+/gu;
const WHITESPACE_PATTERN = /\s+/gu;
const PUNCTUATION_PATTERN = /[\p{P}\p{Z}]+/gu;
const SYMBOL_PATTERN = /[\p{S}]+/gu;

/**
 * Normalize a title or metadata field into a stable comparison key.
 * @param {string} value
 * @param {object} [options]
 */
export function normalizeKey(value, options = {}) {
  if (typeof value !== 'string') return '';
  let text = normalizeText(value);
  if (options.stripMarkdown !== false) {
    text = text.replace(MARKDOWN_PATTERN, '$1').replace(CODE_SPAN_PATTERN, '$1');
  }
  if (options.caseFold !== false) text = text.toLowerCase();
  if (options.stripSymbols !== false) text = text.replace(SYMBOL_PATTERN, ' ');
  if (options.stripPunctuation !== false) text = text.replace(PUNCTUATION_PATTERN, ' ');
  if (options.stripWhitespace !== false) text = text.replace(WHITESPACE_PATTERN, '');
  return normalizeText(text).trim();
}

/**
 * Split a string into comparable lexical tokens (CJK bigrams + ASCII words).
 * @param {string} value
 */
export function tokenize(value) {
  if (typeof value !== 'string') return [];
  const lowered = value.toLowerCase();
  const tokens = [];
  for (const segment of lowered.match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (/^[\u3400-\u9fff\uf900-\ufaff]+$/u.test(segment)) {
      if (segment.length === 1) {
        tokens.push(segment);
      } else {
        for (let i = 0; i < segment.length - 1; i += 1) tokens.push(segment.slice(i, i + 2));
      }
    } else {
      tokens.push(segment);
    }
  }
  return tokens;
}

/**
 * Compute Jaccard similarity between two token sets, in [0, 1].
 * @param {Iterable<string>} left
 * @param {Iterable<string>} right
 */
export function jaccard(left, right) {
  const a = new Set(left);
  const b = new Set(right);
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / (a.size + b.size - shared);
}

/**
 * Count distinct shared tokens between two token sets.
 * @param {Iterable<string>} left
 * @param {Iterable<string>} right
 */
export function sharedTokenCount(left, right) {
  const a = new Set(left);
  const b = new Set(right);
  let count = 0;
  for (const token of a) if (b.has(token)) count += 1;
  return count;
}

/**
 * Extract the "platform/category" portion of a source label such as
 * "财经健身" -> "财经", "快手日报" -> "快手".
 * @param {string} source
 * @param {string[]} categories
 */
export function sourceCategory(source, categories) {
  if (typeof source !== 'string') return null;
  const sorted = [...categories].sort((a, b) => b.length - a.length);
  for (const category of sorted) {
    if (source.includes(category)) return category;
  }
  return null;
}

/** Extract the leading platform brand from a source label. */
export function sourcePlatform(source, categories) {
  if (typeof source !== 'string') return '';
  const category = sourceCategory(source, categories);
  if (!category) return source;
  const index = source.indexOf(category);
  return index > 0 ? source.slice(0, index) : source;
}
