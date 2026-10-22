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
