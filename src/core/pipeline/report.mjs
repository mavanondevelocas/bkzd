/**
 * Stage 5 (report): serialize index/check/list outputs deterministically and
 * format human-readable console summaries.
 */
import { compareNames } from '../hash.mjs';

/** Serialize a JSON payload with stable indentation and trailing newline. */
export function serializeJson(data, config = {}) {
  const indent = config.output?.indent ?? 2;
  const trailingNewline = config.output?.trailingNewline !== false;
  return `${JSON.stringify(data, null, indent)}${trailingNewline ? '\n' : ''}`;
}

/** Build the deterministic text output for the `list` command. */
