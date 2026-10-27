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

/**
 * Create a logger writing to an arbitrary sink, or collecting records.
 * @param {{ level?: string, sink?: { debug?: Function, info?: Function, warn?: Function, error?: Function }, records?: Array<{ level: string, message: string }> }} [options]
 */
export function createLogger(options = {}) {
  const level = assertLogLevel(options.level ?? 'info');
  const threshold = LOG_LEVELS[level];
  const sink = options.sink ?? console;
  const records = options.records ?? [];

  const emit = (name, message) => {
    if (LOG_LEVELS[name] > threshold) return;
    records.push({ level: name, message });
    const fn = sink[name];
    if (typeof fn === 'function') fn(`[${name}] ${message}`);
  };

  return {
    level,
    records,
    debug: (message) => emit('debug', message),
    info: (message) => emit('info', message),
    warn: (message) => emit('warn', message),
    error: (message) => emit('error', message),
  };
}

/** Console logger with level filtering. */
export function createConsoleLogger(level = 'info') {
  return createLogger({ level });
}

/** Silent logger that still records messages in memory. */
export function createMemoryLogger(level = 'debug') {
  return createLogger({ level, sink: {} });
}
