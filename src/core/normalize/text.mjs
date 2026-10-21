/**
 * Text normalization primitives shared by filename parsing and title cleanup.
 * All transformations are pure and deterministic across Node.js environments.
 */

/** Unicode normalization form used as the canonical representation. */
export const UNICODE_FORM = 'NFC';

/**
 * Map visually similar full-width / compatibility ASCII forms to plain ASCII.
 * Covers full-width ASCII (FF01-FF5E) and common CJK punctuation variants.
 */
const PUNCTUATION_MAP = new Map([
  ['：', ':'],
  ['﹕', ':'],
  ['∶', ':'],
  ['－', '-'],
  ['﹣', '-'],
  ['－', '-'],
  ['—', '-'],
  ['–', '-'],
  ['‐', '-'],
  ['‑', '-'],
  ['⁃', '-'],
  ['−', '-'],
  ['_', '-'],
  ['＿', '-'],
  ['、', '-'],
  ['／', '/'],
  ['＼', '/'],
  ['\\', '/'],
  ['｜', '|'],
  ['｜', '|'],
  ['（', '('],
  ['）', ')'],
  ['【', '['],
  ['】', ']'],
  ['《', '<'],
  ['》', '>'],
  ['「', '"'],
  ['」', '"'],
  ['『', '"'],
  ['』', '"'],
  ['“', '"'],
  ['”', '"'],
  ['‘', "'"],
  ['’', "'"],
  ['，', ','],
  ['。', '.'],
  ['！', '!'],
  ['？', '?'],
  ['；', ';'],
]);

/** Zero-width / format characters stripped before whitespace collapse. */
const INVISIBLE_PATTERN = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/gu;

/**
 * Collapse tabs, newlines, non-breaking spaces and other Unicode whitespace to
 * one ASCII space, trim both ends.
 * @param {string} text
 */
export function collapseWhitespace(text) {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * Normalize Unicode, drop invisible formatting characters, fold full-width
 * ASCII and punctuation aliases, and collapse whitespace.
 * @param {string} text
 */
export function normalizeText(text) {
  if (typeof text !== 'string') {
    throw new TypeError('normalizeText expects a string');
  }
  let out = text.normalize(UNICODE_FORM).replace(INVISIBLE_PATTERN, '');
  out = out.replace(/[\uFF01-\uFF5E]/gu, (ch) =>
    String.fromCharCode(ch.codePointAt(0) - 0xfee0),
  );
  out = [...out].map((ch) => PUNCTUATION_MAP.get(ch) ?? ch).join('');
  return collapseWhitespace(out);
}

/**
 * Normalize a field used for identifiers or faceted grouping: normalize text,
 * then collapse repeated separators and trim leading/trailing separators.
 * @param {string} text
 */
export function normalizeField(text) {
  return normalizeText(text)
    .replace(/[-/]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
}

/**
 * Convert arbitrary normalized text into an ASCII slug. CJK and other
 * non-Latin characters are encoded via UTF-8 hex bytes prefixed with `u-` so
 * that identifiers remain stable, collision-resistant and URL-safe.
 * @param {string} text
 */
export function slugify(text) {
  const normalized = normalizeField(text).toLowerCase();
  let out = '';
  for (const ch of normalized) {
    if (/[a-z0-9]/u.test(ch)) {
      out += ch;
    } else if (ch === '-' || ch === ' ') {
      if (!out.endsWith('-')) out += '-';
    } else {
      const hex = Buffer.from(ch, 'utf8').toString('hex');
      out += `u-${hex}-`;
    }
  }
  return out.replace(/-+/gu, '-').replace(/^-+|-+$/gu, '');
}

/**
 * Replace full-width digits (FF10-FF19) with ASCII digits.
 * @param {string} text
 */
export function normalizeDigits(text) {
  return text.replace(/[\uFF10-\uFF19]/gu, (ch) =>
    String.fromCharCode(ch.codePointAt(0) - 0xfee0),
  );
}
