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
