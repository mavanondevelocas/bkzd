/**
 * Extract a title candidate from the body of an archived Markdown document and
 * normalize it for consistent display and deduplication.
 */
import { normalizeField, normalizeText } from '../normalize/text.mjs';

const MAX_TITLE_LENGTH = 500;
const HEADING_PATTERN = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/u;
const MARKDOWN_IMAGE_PATTERN = /!\[[^\]]*\]\([^)]*\)/gu;
const MARKDOWN_LINK_PATTERN = /\[([^\]]+)\]\([^)]*\)/gu;
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s]+/giu;
const PROMO_TAG_PATTERN = /[【\[](?:网|稳台购彩|新客专属)[^\]】]*[】\]]/gu;
const OBFUSCATED_PROMO_PATTERN = /(?:[0-9A-Za-z\u2460-\u24FF\uD835\uDC00-\uD835\uDCFF]\s*[·.:：]?\s*){4,}/gu;
const EVASIVE_SLASH_PATTERN = /(?<=[0-9A-Za-z\u4e00-\u9fff])[|\/](?=[0-9A-Za-z\u4e00-\u9fff])/gu;

/**
 * Strip Markdown decoration, tracking URLs and promotional badge fragments
 * that are not part of a meaningful title.
 * @param {string} line
 */
export function cleanTitleLine(line) {
  let text = normalizeText(line);
  text = text.replace(MARKDOWN_IMAGE_PATTERN, ' ');
  text = text.replace(MARKDOWN_LINK_PATTERN, '$1');
  text = text.replace(URL_PATTERN, ' ');
  text = text.replace(PROMO_TAG_PATTERN, ' ');
  text = text.replace(OBFUSCATED_PROMO_PATTERN, ' ');
  text = text.replace(EVASIVE_SLASH_PATTERN, '');
  return normalizeText(text).replace(/\s*[-|]\s*$/u, '').trim();
}
