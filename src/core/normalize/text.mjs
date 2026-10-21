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
