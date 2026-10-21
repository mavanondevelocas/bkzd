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

/**
 * Split a filename into year, channel, topic and source, applying Unicode,
 * whitespace and punctuation normalization to each textual field.
 *
 * @param {string} fileName e.g. `2026百度经验：大小单双回血攻略-网易食品.md`
 * @returns {{ year: number | null, channel: string, topic: string, source: string, raw: { fileName: string, year: string | null, channel: string, topic: string, source: string } }}
 */
export function parseFileName(fileName) {
  assertString(fileName, 'fileName');
  if (!fileName.trim()) {
    throw new Error('Cannot parse empty filename');
  }

  const stem = fileName.replace(MARKDOWN_EXTENSION, '');
  // Normalize separator variants before matching so full-width colon/dash work.
  const readable = normalizeText(normalizeDigits(stem));
  const match = FILENAME_PATTERN.exec(readable);
  if (!match) {
    throw new Error(`Filename does not match <year><channel>：<topic>-<source>: ${fileName}`);
  }

  const [, rawYear, rawChannel, remainder] = match;
  const splitAt = remainder.lastIndexOf('-');
  if (splitAt <= 0) {
    throw new Error(`Filename is missing a topic-source separator: ${fileName}`);
  }

  const topic = normalizeField(remainder.slice(0, splitAt));
  const source = normalizeField(remainder.slice(splitAt + 1));
  const channel = normalizeField(rawChannel);
  if (!channel || !topic || !source) {
    throw new Error(`Filename has an empty channel, topic or source: ${fileName}`);
  }

  let year = null;
  if (rawYear) {
    const numeric = Number(rawYear);
    if (numeric < YEAR_RANGE.min || numeric > YEAR_RANGE.max) {
      throw new Error(`Filename year is outside ${YEAR_RANGE.min}-${YEAR_RANGE.max}: ${fileName}`);
    }
    year = numeric;
  }

  return {
    year,
    channel,
    topic,
    source,
    raw: {
      fileName,
      year: rawYear ?? null,
      channel: normalizeText(rawChannel),
      topic: normalizeText(remainder.slice(0, splitAt)),
      source: normalizeText(remainder.slice(splitAt + 1)),
    },
  };
}

/**
 * Non-throwing variant for batch processing / diagnostics.
 * @param {string} fileName
 */
export function tryParseFileName(fileName) {
  try {
    return { ok: true, data: parseFileName(fileName) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Compose a canonical display title from parsed fields.
 * @param {{ year: number | null, channel: string, topic: string, source: string }} parsed
 */
export function composeTitle(parsed) {
  const lead = parsed.year ? `${parsed.year} ${parsed.channel}` : parsed.channel;
  return `${lead}：${parsed.topic}-${parsed.source}`;
}
