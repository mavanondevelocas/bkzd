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
export function formatList(index, options = {}) {
  const format = options.format ?? 'table';
  const items = [...index.items];
  if (!['table', 'paths', 'json'].includes(format)) {
    throw new Error(`Unsupported list format: ${format}`);
  }
  if (format === 'json') return serializeJson(index, options.config);
  if (format === 'paths') return items.map((item) => item.path).join('\n');

  const rows = items.map((item) => ({
    id: item.id,
    year: item.year ?? 'unknown',
    channel: item.channel,
    source: item.source,
    path: item.path,
  }));
  const widths = {
    year: Math.max('YEAR'.length, ...rows.map((r) => String(r.year).length)),
    channel: Math.max('CHANNEL'.length, ...rows.map((r) => [...r.channel].length)),
    source: Math.max('SOURCE'.length, ...rows.map((r) => [...r.source].length)),
  };
  const header = [
    'YEAR'.padEnd(widths.year),
    'CHANNEL'.padEnd(widths.channel),
    'SOURCE'.padEnd(widths.source),
    'PATH',
  ].join('  ');
  const lines = rows.map((r) => [
    String(r.year).padEnd(widths.year),
    r.channel.padEnd(widths.channel),
    r.source.padEnd(widths.source),
    r.path,
  ].join('  '));
  return [header, ...lines].join('\n');
}
