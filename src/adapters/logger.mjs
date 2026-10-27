/**
 * Logging adapters. The pipeline depends only on the small log contract
 * (`debug`, `info`, `warn`, `error`), never on `console` directly.
 */
export const LOG_LEVELS = Object.freeze({
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
});

/**
 * Validate a log level name.
 * @param {string} level
 */
export function assertLogLevel(level) {
  if (!(level in LOG_LEVELS)) {
    throw new Error(`Unknown log level "${level}"; expected one of ${Object.keys(LOG_LEVELS).join(', ')}`);
  }
  return level;
}
