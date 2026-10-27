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
